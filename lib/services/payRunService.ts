import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type {
  PayComponentKind,
  PayRunStatus,
  PayslipStatus,
} from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import { allocateDocumentNumber } from "@/lib/services/documentSequenceService";
import {
  createAndPost,
  type JournalLineInput,
} from "@/lib/services/journalService";
import { ensureSystemPayComponents } from "@/lib/services/payComponentService";
import { resolvePayrollGlAccounts } from "@/lib/services/payrollAccounts";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type PayslipLineDto = {
  id: string;
  lineNumber: number;
  description: string;
  kind: PayComponentKind;
  amount: string;
  payComponentId: string | null;
};

export type PayslipDto = {
  id: string;
  payRunId: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  payslipNumber: string;
  status: PayslipStatus;
  grossPay: string;
  taxDeduction: string;
  pensionDeduction: string;
  employerPension: string;
  netPay: string;
  lines: PayslipLineDto[];
};

/** Totals-only view for ACCOUNTANT (`payroll:totals_only`) — no employee names/salaries. */
export type PayRunTotalsDto = {
  id: string;
  runNumber: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  status: PayRunStatus;
  description: string | null;
  currency: string;
  employeeCount: number;
  grossTotal: string;
  taxTotal: string;
  pensionTotal: string;
  employerPensionTotal: string;
  netTotal: string;
  journalEntryId: string | null;
  journalEntryNumber: string | null;
  postedAt: string | null;
};

export type PayRunDto = PayRunTotalsDto & {
  wageExpenseAccountId: string;
  taxPayableAccountId: string;
  pensionPayableAccountId: string;
  netPayableAccountId: string;
  payslips: PayslipDto[];
};

export type CreatePayRunInput = {
  periodStart: Date;
  periodEnd: Date;
  payDate: Date;
  description?: string | null;
  /** Empty / omitted = all ACTIVE employees. */
  employeeIds?: string[];
};

function toDateOnly(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function mapPayslip(row: {
  id: string;
  payRunId: string;
  employeeId: string;
  payslipNumber: string;
  status: PayslipStatus;
  grossPay: { toString(): string };
  taxDeduction: { toString(): string };
  pensionDeduction: { toString(): string };
  employerPension: { toString(): string };
  netPay: { toString(): string };
  employee: {
    employeeNumber: string;
    firstName: string;
    lastName: string;
  };
  lines: Array<{
    id: string;
    lineNumber: number;
    description: string;
    kind: PayComponentKind;
    amount: { toString(): string };
    payComponentId: string | null;
  }>;
}): PayslipDto {
  return {
    id: row.id,
    payRunId: row.payRunId,
    employeeId: row.employeeId,
    employeeNumber: row.employee.employeeNumber,
    employeeName: `${row.employee.firstName} ${row.employee.lastName}`,
    payslipNumber: row.payslipNumber,
    status: row.status,
    grossPay: formatMoney(row.grossPay.toString(), 4),
    taxDeduction: formatMoney(row.taxDeduction.toString(), 4),
    pensionDeduction: formatMoney(row.pensionDeduction.toString(), 4),
    employerPension: formatMoney(row.employerPension.toString(), 4),
    netPay: formatMoney(row.netPay.toString(), 4),
    lines: row.lines
      .slice()
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((line) => ({
        id: line.id,
        lineNumber: line.lineNumber,
        description: line.description,
        kind: line.kind,
        amount: formatMoney(line.amount.toString(), 4),
        payComponentId: line.payComponentId,
      })),
  };
}

function mapPayRun(row: {
  id: string;
  runNumber: string;
  periodStart: Date;
  periodEnd: Date;
  payDate: Date;
  status: PayRunStatus;
  description: string | null;
  currency: string;
  employeeCount: number;
  grossTotal: { toString(): string };
  taxTotal: { toString(): string };
  pensionTotal: { toString(): string };
  employerPensionTotal: { toString(): string };
  netTotal: { toString(): string };
  wageExpenseAccountId: string;
  taxPayableAccountId: string;
  pensionPayableAccountId: string;
  netPayableAccountId: string;
  journalEntryId: string | null;
  postedAt: Date | null;
  journalEntry: { entryNumber: string } | null;
  payslips: Array<Parameters<typeof mapPayslip>[0]>;
}): PayRunDto {
  return {
    id: row.id,
    runNumber: row.runNumber,
    periodStart: toDateOnlyIso(row.periodStart),
    periodEnd: toDateOnlyIso(row.periodEnd),
    payDate: toDateOnlyIso(row.payDate),
    status: row.status,
    description: row.description,
    currency: row.currency,
    employeeCount: row.employeeCount,
    grossTotal: formatMoney(row.grossTotal.toString(), 4),
    taxTotal: formatMoney(row.taxTotal.toString(), 4),
    pensionTotal: formatMoney(row.pensionTotal.toString(), 4),
    employerPensionTotal: formatMoney(row.employerPensionTotal.toString(), 4),
    netTotal: formatMoney(row.netTotal.toString(), 4),
    wageExpenseAccountId: row.wageExpenseAccountId,
    taxPayableAccountId: row.taxPayableAccountId,
    pensionPayableAccountId: row.pensionPayableAccountId,
    netPayableAccountId: row.netPayableAccountId,
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    postedAt: row.postedAt?.toISOString() ?? null,
    payslips: row.payslips.map(mapPayslip),
  };
}

const payRunInclude = {
  journalEntry: { select: { entryNumber: true } },
  payslips: {
    include: {
      employee: {
        select: { employeeNumber: true, firstName: true, lastName: true },
      },
      lines: true,
    },
    orderBy: { payslipNumber: "asc" as const },
  },
};

export async function listPayRuns(
  organizationId: string,
  opts?: { from?: Date; to?: Date },
): Promise<PayRunTotalsDto[]> {
  const rows = await prisma.payRun.findMany({
    where: {
      organizationId,
      ...(opts?.from || opts?.to
        ? {
            payDate: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: { journalEntry: { select: { entryNumber: true } } },
    orderBy: [{ payDate: "desc" }, { runNumber: "desc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    runNumber: row.runNumber,
    periodStart: toDateOnlyIso(row.periodStart),
    periodEnd: toDateOnlyIso(row.periodEnd),
    payDate: toDateOnlyIso(row.payDate),
    status: row.status,
    description: row.description,
    currency: row.currency,
    employeeCount: row.employeeCount,
    grossTotal: formatMoney(row.grossTotal.toString(), 4),
    taxTotal: formatMoney(row.taxTotal.toString(), 4),
    pensionTotal: formatMoney(row.pensionTotal.toString(), 4),
    employerPensionTotal: formatMoney(row.employerPensionTotal.toString(), 4),
    netTotal: formatMoney(row.netTotal.toString(), 4),
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    postedAt: row.postedAt?.toISOString() ?? null,
  }));
}

export async function getPayRun(
  organizationId: string,
  id: string,
  opts?: { includePayslips?: boolean },
): Promise<PayRunDto | PayRunTotalsDto | null> {
  const includePayslips = opts?.includePayslips !== false;
  const row = await prisma.payRun.findFirst({
    where: { id, organizationId },
    include: includePayslips
      ? payRunInclude
      : { journalEntry: { select: { entryNumber: true } } },
  });
  if (!row) return null;

  if (!includePayslips || !("payslips" in row)) {
    return {
      id: row.id,
      runNumber: row.runNumber,
      periodStart: toDateOnlyIso(row.periodStart),
      periodEnd: toDateOnlyIso(row.periodEnd),
      payDate: toDateOnlyIso(row.payDate),
      status: row.status,
      description: row.description,
      currency: row.currency,
      employeeCount: row.employeeCount,
      grossTotal: formatMoney(row.grossTotal.toString(), 4),
      taxTotal: formatMoney(row.taxTotal.toString(), 4),
      pensionTotal: formatMoney(row.pensionTotal.toString(), 4),
      employerPensionTotal: formatMoney(
        row.employerPensionTotal.toString(),
        4,
      ),
      netTotal: formatMoney(row.netTotal.toString(), 4),
      journalEntryId: row.journalEntryId,
      journalEntryNumber: row.journalEntry?.entryNumber ?? null,
      postedAt: row.postedAt?.toISOString() ?? null,
    };
  }

  return mapPayRun(row as Parameters<typeof mapPayRun>[0]);
}

export async function getPayslip(
  organizationId: string,
  id: string,
): Promise<PayslipDto | null> {
  const row = await prisma.payslip.findFirst({
    where: { id, organizationId },
    include: {
      employee: {
        select: { employeeNumber: true, firstName: true, lastName: true },
      },
      lines: true,
    },
  });
  return row ? mapPayslip(row) : null;
}

/**
 * Create a pay run and batch-calculate payslips for selected (or all ACTIVE) employees.
 * Status ends as CALCULATED — call postPayRun to write the summarised GL entry.
 */
export async function createAndCalculatePayRun(
  ctx: ServiceContext,
  input: CreatePayRunInput,
): Promise<PayRunDto> {
  const periodStart = toDateOnly(input.periodStart);
  const periodEnd = toDateOnly(input.periodEnd);
  const payDate = toDateOnly(input.payDate);

  if (periodEnd < periodStart) {
    throw new Error("INVALID_PERIOD_RANGE");
  }

  const components = await ensureSystemPayComponents(ctx.organizationId);
  const byCode = new Map(components.map((c) => [c.code, c]));
  const basicComp = byCode.get("BASIC");
  const taxComp = byCode.get("TAX");
  const pensionComp = byCode.get("PENSION");
  const erPensionComp = byCode.get("ER_PENSION");
  if (!basicComp || !taxComp || !pensionComp || !erPensionComp) {
    throw new Error("SYSTEM_COMPONENTS_MISSING");
  }

  const employees = await prisma.employee.findMany({
    where: {
      organizationId: ctx.organizationId,
      status: "ACTIVE",
      ...(input.employeeIds && input.employeeIds.length > 0
        ? { id: { in: input.employeeIds } }
        : {}),
    },
    orderBy: { employeeNumber: "asc" },
  });

  if (employees.length === 0) {
    throw new Error("NO_ACTIVE_EMPLOYEES");
  }

  const created = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

    const gl = await resolvePayrollGlAccounts(ctx.organizationId, tx);
    const runNumber = await allocateDocumentNumber(
      ctx.organizationId,
      payDate,
      "PAYRUN",
      tx,
    );

    let grossTotal = money(0);
    let taxTotal = money(0);
    let pensionTotal = money(0);
    let employerPensionTotal = money(0);
    let netTotal = money(0);

    const payRun = await tx.payRun.create({
      data: {
        organizationId: ctx.organizationId,
        runNumber,
        periodStart,
        periodEnd,
        payDate,
        status: "DRAFT",
        description: input.description?.trim() || null,
        currency: org.baseCurrency,
        wageExpenseAccountId: gl.wageExpenseAccountId,
        taxPayableAccountId: gl.taxPayableAccountId,
        pensionPayableAccountId: gl.pensionPayableAccountId,
        netPayableAccountId: gl.netPayableAccountId,
      },
    });

    for (const employee of employees) {
      const gross = money(employee.basicSalary.toString());
      const tax = gross
        .mul(money(employee.taxRatePercent.toString()))
        .div(100)
        .toDecimalPlaces(4);
      const pension = gross
        .mul(money(employee.pensionRatePercent.toString()))
        .div(100)
        .toDecimalPlaces(4);
      const erPension = gross
        .mul(money(employee.employerPensionPercent.toString()))
        .div(100)
        .toDecimalPlaces(4);
      const net = gross.minus(tax).minus(pension);

      if (net.isNeg()) {
        throw new Error("NEGATIVE_NET_PAY");
      }

      grossTotal = grossTotal.plus(gross);
      taxTotal = taxTotal.plus(tax);
      pensionTotal = pensionTotal.plus(pension);
      employerPensionTotal = employerPensionTotal.plus(erPension);
      netTotal = netTotal.plus(net);

      const payslipNumber = await allocateDocumentNumber(
        ctx.organizationId,
        payDate,
        "PAYSLIP",
        tx,
      );

      const lineDefs: Array<{
        description: string;
        kind: PayComponentKind;
        amount: string;
        payComponentId: string;
      }> = [
        {
          description: basicComp.name,
          kind: "EARNING",
          amount: gross.toFixed(4),
          payComponentId: basicComp.id,
        },
      ];
      if (!tax.isZero()) {
        lineDefs.push({
          description: taxComp.name,
          kind: "DEDUCTION",
          amount: tax.toFixed(4),
          payComponentId: taxComp.id,
        });
      }
      if (!pension.isZero()) {
        lineDefs.push({
          description: pensionComp.name,
          kind: "DEDUCTION",
          amount: pension.toFixed(4),
          payComponentId: pensionComp.id,
        });
      }
      if (!erPension.isZero()) {
        lineDefs.push({
          description: erPensionComp.name,
          kind: "EMPLOYER_CONTRIBUTION",
          amount: erPension.toFixed(4),
          payComponentId: erPensionComp.id,
        });
      }

      await tx.payslip.create({
        data: {
          organizationId: ctx.organizationId,
          payRunId: payRun.id,
          employeeId: employee.id,
          payslipNumber,
          status: "DRAFT",
          grossPay: gross.toFixed(4),
          taxDeduction: tax.toFixed(4),
          pensionDeduction: pension.toFixed(4),
          employerPension: erPension.toFixed(4),
          netPay: net.toFixed(4),
          lines: {
            create: lineDefs.map((line, index) => ({
              organizationId: ctx.organizationId,
              lineNumber: index + 1,
              description: line.description,
              kind: line.kind,
              amount: line.amount,
              payComponentId: line.payComponentId,
            })),
          },
        },
      });
    }

    const updated = await tx.payRun.update({
      where: { id: payRun.id },
      data: {
        status: "CALCULATED",
        employeeCount: employees.length,
        grossTotal: grossTotal.toFixed(4),
        taxTotal: taxTotal.toFixed(4),
        pensionTotal: pensionTotal.toFixed(4),
        employerPensionTotal: employerPensionTotal.toFixed(4),
        netTotal: netTotal.toFixed(4),
      },
      include: payRunInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "pay_run.calculate",
        entityType: "PayRun",
        entityId: updated.id,
        afterState: {
          runNumber: updated.runNumber,
          employeeCount: updated.employeeCount,
          grossTotal: updated.grossTotal.toString(),
          netTotal: updated.netTotal.toString(),
        },
      },
      tx,
    );

    return updated;
  });

  return mapPayRun(created);
}

/**
 * Post a single summarised balanced journal:
 * Dr Salaries & Wages (gross + employer pension)
 * Cr Tax Payable / Pension Payable / Net Salaries Payable
 *
 * Individual salary amounts stay on Payslip only — GL description is aggregated.
 */
export async function postPayRun(
  ctx: ServiceContext,
  payRunId: string,
): Promise<PayRunDto> {
  const existing = await prisma.payRun.findFirst({
    where: { id: payRunId, organizationId: ctx.organizationId },
  });
  if (!existing) {
    throw new Error("PAY_RUN_NOT_FOUND");
  }
  if (existing.status === "POSTED") {
    throw new Error("PAY_RUN_ALREADY_POSTED");
  }
  if (existing.status === "VOIDED") {
    throw new Error("PAY_RUN_VOIDED");
  }
  if (existing.status !== "CALCULATED") {
    throw new Error("PAY_RUN_NOT_CALCULATED");
  }

  const gross = money(existing.grossTotal.toString());
  const tax = money(existing.taxTotal.toString());
  const pension = money(existing.pensionTotal.toString());
  const erPension = money(existing.employerPensionTotal.toString());
  const net = money(existing.netTotal.toString());

  // Expense = employee gross + employer contributions
  const wageDebit = gross.plus(erPension);
  const pensionCredit = pension.plus(erPension);

  // Balance check: wageDebit = tax + pensionCredit + net
  const creditSum = sumMoney([tax, pensionCredit, net]);
  if (!wageDebit.equals(creditSum)) {
    throw new Error("PAYROLL_UNBALANCED");
  }

  const lines: JournalLineInput[] = [
    {
      accountId: existing.wageExpenseAccountId,
      description: `Payroll ${existing.runNumber} — salaries & wages`,
      baseDebit: wageDebit.toFixed(4),
      baseCredit: "0",
    },
  ];
  if (!tax.isZero()) {
    lines.push({
      accountId: existing.taxPayableAccountId,
      description: `Payroll ${existing.runNumber} — tax withholding`,
      baseDebit: "0",
      baseCredit: tax.toFixed(4),
    });
  }
  if (!pensionCredit.isZero()) {
    lines.push({
      accountId: existing.pensionPayableAccountId,
      description: `Payroll ${existing.runNumber} — pension`,
      baseDebit: "0",
      baseCredit: pensionCredit.toFixed(4),
    });
  }
  if (!net.isZero()) {
    lines.push({
      accountId: existing.netPayableAccountId,
      description: `Payroll ${existing.runNumber} — net salaries`,
      baseDebit: "0",
      baseCredit: net.toFixed(4),
    });
  }

  const posted = await prisma.$transaction(async (tx) => {
    const journal = await createAndPost(ctx, {
      entryDate: existing.payDate,
      description: `Payroll ${existing.runNumber} — ${existing.employeeCount} employee(s) (summarised)`,
      lines,
      idempotencyKey: `payroll-post:${existing.id}`,
      allowControlAccountIds: [existing.netPayableAccountId],
      tx,
    });

    const updated = await tx.payRun.update({
      where: { id: existing.id },
      data: {
        status: "POSTED",
        journalEntryId: journal.id,
        postedAt: new Date(),
        postedByUserId: ctx.userId,
      },
      include: payRunInclude,
    });

    await tx.payslip.updateMany({
      where: { payRunId: existing.id, organizationId: ctx.organizationId },
      data: { status: "FINALISED" },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "pay_run.post",
        entityType: "PayRun",
        entityId: updated.id,
        afterState: {
          runNumber: updated.runNumber,
          journalEntryId: journal.id,
          journalEntryNumber: journal.entryNumber,
          grossTotal: updated.grossTotal.toString(),
          netTotal: updated.netTotal.toString(),
          employeeCount: updated.employeeCount,
        },
      },
      tx,
    );

    return tx.payRun.findFirstOrThrow({
      where: { id: updated.id },
      include: payRunInclude,
    });
  });

  return mapPayRun(posted);
}

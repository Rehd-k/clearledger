import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import {
  fetchAccountBalances,
  statementOwnAmount,
} from "@/lib/db/account-balances";
import { prisma } from "@/lib/db/prisma";
import { auditService } from "@/lib/services/auditService";
import {
  createAndPost,
  type JournalLineInput,
} from "@/lib/services/journalService";
import { ensureFiscalCalendar } from "@/lib/services/periodService";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type ClosingPreviewLine = {
  accountId: string;
  code: string;
  name: string;
  category: "REVENUE" | "EXPENSE";
  balance: string;
};

export type ClosingPreviewDto = {
  fiscalYearId: string;
  fiscalYearName: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  currency: string;
  revenueLines: ClosingPreviewLine[];
  expenseLines: ClosingPreviewLine[];
  totalRevenue: string;
  totalExpenses: string;
  netIncome: string;
  retainedEarningsAccountId: string | null;
  retainedEarningsCode: string | null;
  periodCount: number;
  openPeriodCount: number;
};

export type CloseFiscalYearResult = {
  fiscalYearId: string;
  fiscalYearName: string;
  journalEntryId: string;
  journalEntryNumber: string;
  netIncome: string;
  lockedPeriods: number;
  nextFiscalYearName: string;
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function dayAfter(date: Date): Date {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

async function resolveRetainedEarnings(organizationId: string) {
  const account = await prisma.account.findFirst({
    where: {
      organizationId,
      OR: [
        { code: "3200" },
        { name: { equals: "Retained Earnings", mode: "insensitive" } },
      ],
    },
    orderBy: { code: "asc" },
  });
  return account;
}

export async function listFiscalYears(organizationId: string) {
  await ensureFiscalCalendar(organizationId);
  return prisma.fiscalYear.findMany({
    where: { organizationId },
    include: {
      periods: { orderBy: { periodNumber: "asc" } },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function previewYearEndClose(
  organizationId: string,
  fiscalYearId: string,
): Promise<ClosingPreviewDto> {
  const fy = await prisma.fiscalYear.findFirst({
    where: { id: fiscalYearId, organizationId },
    include: { periods: true },
  });
  if (!fy) {
    throw new Error("FISCAL_YEAR_NOT_FOUND");
  }

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const start = toUtcDate(fy.startDate);
  const end = toUtcDate(fy.endDate);

  // Operating P&L for the FY (exclude prior closing entries if any).
  const rows = await fetchAccountBalances(organizationId, {
    from: start,
    to: end,
    excludeClosingEntries: true,
  });

  const revenueLines: ClosingPreviewLine[] = [];
  const expenseLines: ClosingPreviewLine[] = [];
  let totalRevenue = money(0);
  let totalExpenses = money(0);

  for (const row of rows) {
    if (row.category !== "REVENUE" && row.category !== "EXPENSE") continue;
    const bal = statementOwnAmount(row);
    if (bal.isZero()) continue;
    const line: ClosingPreviewLine = {
      accountId: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      balance: formatMoney(bal, 4),
    };
    if (row.category === "REVENUE") {
      revenueLines.push(line);
      totalRevenue = totalRevenue.plus(bal);
    } else {
      expenseLines.push(line);
      totalExpenses = totalExpenses.plus(bal);
    }
  }

  const re = await resolveRetainedEarnings(organizationId);

  return {
    fiscalYearId: fy.id,
    fiscalYearName: fy.name,
    startDate: toDateOnlyIso(start),
    endDate: toDateOnlyIso(end),
    isClosed: fy.isClosed,
    currency: org.baseCurrency,
    revenueLines,
    expenseLines,
    totalRevenue: formatMoney(totalRevenue, 4),
    totalExpenses: formatMoney(totalExpenses, 4),
    netIncome: formatMoney(totalRevenue.minus(totalExpenses), 4),
    retainedEarningsAccountId: re?.id ?? null,
    retainedEarningsCode: re?.code ?? null,
    periodCount: fy.periods.length,
    openPeriodCount: fy.periods.filter((p) => p.status === "OPEN").length,
  };
}

/**
 * Close fiscal year N:
 * 1. Ensure last period OPEN long enough to post closing JE
 * 2. Post balanced closing JE → Retained Earnings (isClosingEntry)
 * 3. Lock all 12 periods + mark FY closed
 * 4. Ensure next FY calendar exists (BS balances carry forward)
 */
export async function closeFiscalYear(
  ctx: ServiceContext,
  fiscalYearId: string,
): Promise<CloseFiscalYearResult> {
  const preview = await previewYearEndClose(ctx.organizationId, fiscalYearId);
  if (preview.isClosed) {
    throw new Error("FISCAL_YEAR_ALREADY_CLOSED");
  }
  if (!preview.retainedEarningsAccountId) {
    throw new Error("RETAINED_EARNINGS_MISSING");
  }

  const fy = await prisma.fiscalYear.findFirstOrThrow({
    where: { id: fiscalYearId, organizationId: ctx.organizationId },
    include: { periods: { orderBy: { periodNumber: "asc" } } },
  });

  const end = toUtcDate(fy.endDate);
  const lastPeriod = fy.periods[fy.periods.length - 1];
  if (!lastPeriod) {
    throw new Error("FISCAL_YEAR_NO_PERIODS");
  }

  // Ensure last period can accept the closing post.
  if (lastPeriod.status === "LOCKED") {
    throw new Error("LAST_PERIOD_LOCKED");
  }
  if (lastPeriod.status !== "OPEN") {
    await prisma.accountingPeriod.update({
      where: { id: lastPeriod.id },
      data: { status: "OPEN" },
    });
  }

  const lines: JournalLineInput[] = [];
  let revenueTotal = money(0);
  let expenseTotal = money(0);

  for (const line of preview.revenueLines) {
    const bal = money(line.balance);
    revenueTotal = revenueTotal.plus(bal);
    if (bal.isZero()) continue;
    // Credit-balance revenue is closed by debit; debit-balance contras by credit.
    lines.push({
      accountId: line.accountId,
      description: `Close ${line.code} ${line.name}`,
      baseDebit: bal.isPos() ? bal.toFixed(4) : "0",
      baseCredit: bal.isNeg() ? bal.abs().toFixed(4) : "0",
    });
  }
  for (const line of preview.expenseLines) {
    const bal = money(line.balance);
    expenseTotal = expenseTotal.plus(bal);
    if (bal.isZero()) continue;
    // Debit-balance expense is closed by credit; credit-balance contras by debit.
    lines.push({
      accountId: line.accountId,
      description: `Close ${line.code} ${line.name}`,
      baseDebit: bal.isNeg() ? bal.abs().toFixed(4) : "0",
      baseCredit: bal.isPos() ? bal.toFixed(4) : "0",
    });
  }

  const netIncome = revenueTotal.minus(expenseTotal);
  if (lines.length === 0) {
    // Nothing to close — still lock FY and open next.
    const result = await finalizeClose(ctx, fy.id, fy.name, end, null, "0.0000");
    return result;
  }

  if (netIncome.isPos()) {
    lines.push({
      accountId: preview.retainedEarningsAccountId,
      description: `Close ${preview.fiscalYearName} net income to Retained Earnings`,
      baseDebit: "0",
      baseCredit: netIncome.toFixed(4),
    });
  } else if (netIncome.isNeg()) {
    lines.push({
      accountId: preview.retainedEarningsAccountId,
      description: `Close ${preview.fiscalYearName} net loss to Retained Earnings`,
      baseDebit: netIncome.abs().toFixed(4),
      baseCredit: "0",
    });
  } else if (!revenueTotal.equals(expenseTotal)) {
    // Should not happen — net zero with activity means revenue == expense
  }

  // Balance sanity: sum debits == sum credits
  const debits = sumMoney(lines.map((l) => l.baseDebit));
  const credits = sumMoney(lines.map((l) => l.baseCredit));
  if (!debits.equals(credits)) {
    throw new Error("CLOSING_UNBALANCED");
  }

  const journal = await createAndPost(ctx, {
    entryDate: end,
    description: `[YEAR-END CLOSE] ${preview.fiscalYearName} → Retained Earnings`,
    lines,
    idempotencyKey: `year-end-close:${fy.id}`,
    allowControlAccountIds: [preview.retainedEarningsAccountId],
    isClosingEntry: true,
  });

  return finalizeClose(
    ctx,
    fy.id,
    fy.name,
    end,
    journal,
    formatMoney(netIncome, 4),
  );
}

async function finalizeClose(
  ctx: ServiceContext,
  fiscalYearId: string,
  fiscalYearName: string,
  fyEnd: Date,
  journal: { id: string; entryNumber: string } | null,
  netIncome: string,
): Promise<CloseFiscalYearResult> {
  const locked = await prisma.$transaction(async (tx) => {
    const periods = await tx.accountingPeriod.updateMany({
      where: { organizationId: ctx.organizationId, fiscalYearId },
      data: { status: "LOCKED" },
    });

    await tx.fiscalYear.update({
      where: { id: fiscalYearId },
      data: { isClosed: true },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "fiscal_year.close",
        entityType: "FiscalYear",
        entityId: fiscalYearId,
        afterState: {
          name: fiscalYearName,
          netIncome,
          journalEntryId: journal?.id ?? null,
          journalEntryNumber: journal?.entryNumber ?? null,
          lockedPeriods: periods.count,
        },
      },
      tx,
    );

    return periods.count;
  });

  const nextStart = dayAfter(fyEnd);
  const nextFy = await ensureFiscalCalendar(
    ctx.organizationId,
    nextStart,
  );

  return {
    fiscalYearId,
    fiscalYearName,
    journalEntryId: journal?.id ?? "",
    journalEntryNumber: journal?.entryNumber ?? "",
    netIncome,
    lockedPeriods: locked,
    nextFiscalYearName: nextFy.name,
  };
}

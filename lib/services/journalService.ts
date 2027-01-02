import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { INTERACTIVE_TX } from "@/lib/db/tx";
import type { Prisma } from "@/lib/generated/prisma/client";
import { auditService } from "@/lib/services/auditService";
import { allocateDocumentNumber } from "@/lib/services/documentSequenceService";
import {
  ensureFiscalCalendar,
  findPeriodForDate,
} from "@/lib/services/periodService";
import { Decimal, formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type JournalLineInput = {
  accountId: string;
  description?: string | null;
  /** Base-currency debit (Decimal string or number-like). */
  baseDebit: Decimal.Value;
  baseCredit: Decimal.Value;
};

export type CreateAndPostInput = {
  entryDate: Date;
  description: string;
  lines: JournalLineInput[];
  idempotencyKey?: string | null;
  currency?: string;
  exchangeRate?: Decimal.Value;
  /**
   * Internal escape hatch for AR/AP control accounts (allowDirectPosting=false).
   * Only AR/AP services may pass these ids — never from client FormData.
   */
  allowControlAccountIds?: string[];
  /** Year-end closing transfer — excluded from P&L reports. */
  isClosingEntry?: boolean;
  /** Run inside an existing transaction (atomic document + journal). */
  tx?: Prisma.TransactionClient;
};

export type JournalLineDto = {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  lineNumber: number;
  description: string | null;
  baseDebit: string;
  baseCredit: string;
};

export type JournalEntryDto = {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  status: "DRAFT" | "POSTED" | "VOIDED";
  currency: string;
  periodId: string;
  periodName: string;
  periodStatus: string;
  reversedEntryId: string | null;
  reversesEntryId: string | null;
  postedAt: string | null;
  lines: JournalLineDto[];
  totalDebit: string;
  totalCredit: string;
};

export type LedgerLineDto = {
  id: string;
  entryId: string;
  entryNumber: string;
  entryDate: string;
  entryDescription: string;
  lineDescription: string | null;
  accountId: string;
  accountCode: string;
  accountName: string;
  baseDebit: string;
  baseCredit: string;
  status: string;
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function assertBalanced(lines: JournalLineInput[]) {
  if (lines.length < 2) {
    throw new Error("MIN_TWO_LINES");
  }

  const normalized = lines.map((line) => {
    const debit = money(line.baseDebit || 0);
    const credit = money(line.baseCredit || 0);
    if (debit.isNeg() || credit.isNeg()) {
      throw new Error("NEGATIVE_AMOUNT");
    }
    if (debit.isZero() && credit.isZero()) {
      throw new Error("EMPTY_LINE");
    }
    if (!debit.isZero() && !credit.isZero()) {
      throw new Error("LINE_BOTH_SIDES");
    }
    return { ...line, debit, credit };
  });

  const totalDebit = sumMoney(normalized.map((l) => l.debit));
  const totalCredit = sumMoney(normalized.map((l) => l.credit));

  if (!totalDebit.equals(totalCredit)) {
    throw new Error("UNBALANCED");
  }
  if (totalDebit.isZero()) {
    throw new Error("ZERO_ENTRY");
  }

  return { normalized, totalDebit, totalCredit };
}

function mapEntryDto(
  entry: {
    id: string;
    entryNumber: string;
    entryDate: Date;
    description: string;
    status: "DRAFT" | "POSTED" | "VOIDED";
    currency: string;
    periodId: string;
    reversedEntryId: string | null;
    reversesEntryId: string | null;
    postedAt: Date | null;
    period: { name: string; status: string };
    lines: Array<{
      id: string;
      accountId: string;
      lineNumber: number;
      description: string | null;
      baseDebit: Prisma.Decimal;
      baseCredit: Prisma.Decimal;
      account: { code: string; name: string };
    }>;
  },
): JournalEntryDto {
  const lines = entry.lines
    .slice()
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((line) => ({
      id: line.id,
      accountId: line.accountId,
      accountCode: line.account.code,
      accountName: line.account.name,
      lineNumber: line.lineNumber,
      description: line.description,
      baseDebit: formatMoney(line.baseDebit.toString(), 4),
      baseCredit: formatMoney(line.baseCredit.toString(), 4),
    }));

  const totalDebit = sumMoney(lines.map((l) => l.baseDebit));
  const totalCredit = sumMoney(lines.map((l) => l.baseCredit));

  return {
    id: entry.id,
    entryNumber: entry.entryNumber,
    entryDate: toDateOnlyIso(entry.entryDate),
    description: entry.description,
    status: entry.status,
    currency: entry.currency,
    periodId: entry.periodId,
    periodName: entry.period.name,
    periodStatus: entry.period.status,
    reversedEntryId: entry.reversedEntryId,
    reversesEntryId: entry.reversesEntryId,
    postedAt: entry.postedAt?.toISOString() ?? null,
    lines,
    totalDebit: formatMoney(totalDebit, 4),
    totalCredit: formatMoney(totalCredit, 4),
  };
}

const entryInclude = {
  period: { select: { name: true, status: true } },
  lines: {
    include: { account: { select: { code: true, name: true } } },
    orderBy: { lineNumber: "asc" as const },
  },
};

/**
 * Create and immediately post a balanced journal entry.
 * Rejects unbalanced lines and LOCKED / non-OPEN periods.
 */
export async function createAndPost(ctx: ServiceContext, input: CreateAndPostInput) {
  const { normalized } = assertBalanced(input.lines);
  const entryDate = new Date(
    Date.UTC(
      input.entryDate.getUTCFullYear(),
      input.entryDate.getUTCMonth(),
      input.entryDate.getUTCDate(),
    ),
  );

  const run = async (tx: Prisma.TransactionClient) => {
    if (input.idempotencyKey) {
      const existing = await tx.journalEntry.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: ctx.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: entryInclude,
      });
      if (existing) {
        return mapEntryDto(existing);
      }
    }

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

    const period = await findPeriodForDate(ctx.organizationId, entryDate, tx);
    if (!period) {
      throw new Error("PERIOD_NOT_FOUND");
    }
    if (period.status === "LOCKED") {
      throw new Error("PERIOD_LOCKED");
    }
    if (period.status !== "OPEN") {
      throw new Error("PERIOD_NOT_OPEN");
    }
    const currentFy = await ensureFiscalCalendar(ctx.organizationId, new Date(), tx);
    if (period.fiscalYear.isClosed) {
      throw new Error("FISCAL_YEAR_CLOSED");
    }
    if (
      period.fiscalYear.id !== currentFy.id &&
      period.fiscalYear.endDate.getTime() < currentFy.startDate.getTime()
    ) {
      throw new Error("FISCAL_YEAR_LOCKED");
    }

    const allowedControl = new Set(input.allowControlAccountIds ?? []);
    const accountIds = [...new Set(normalized.map((l) => l.accountId))];
    const accounts = await tx.account.findMany({
      where: { organizationId: ctx.organizationId, id: { in: accountIds } },
    });
    if (accounts.length !== accountIds.length) {
      throw new Error("ACCOUNT_NOT_FOUND");
    }
    for (const account of accounts) {
      if (!account.allowDirectPosting && !allowedControl.has(account.id)) {
        throw new Error("ACCOUNT_NO_POSTING");
      }
    }

    const currency = input.currency ?? org.baseCurrency;
    const exchangeRate = money(input.exchangeRate ?? 1);
    const entryNumber = await allocateDocumentNumber(
      ctx.organizationId,
      entryDate,
      "JOURNAL",
      tx,
    );

    const entry = await tx.journalEntry.create({
      data: {
        organizationId: ctx.organizationId,
        periodId: period.id,
        entryNumber,
        entryDate,
        description: input.description.trim(),
        status: "POSTED",
        isClosingEntry: Boolean(input.isClosingEntry),
        currency,
        exchangeRate,
        idempotencyKey: input.idempotencyKey || null,
        postedAt: new Date(),
        postedByUserId: ctx.userId,
        lines: {
          create: normalized.map((line, index) => ({
            organizationId: ctx.organizationId,
            accountId: line.accountId,
            lineNumber: index + 1,
            description: line.description?.trim() || null,
            entryDate,
            debit: line.debit,
            credit: line.credit,
            baseDebit: line.debit,
            baseCredit: line.credit,
            currency,
            exchangeRate,
          })),
        },
      },
      include: entryInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "journal.post",
        entityType: "JournalEntry",
        entityId: entry.id,
        afterState: {
          entryNumber: entry.entryNumber,
          entryDate: toDateOnlyIso(entry.entryDate),
          description: entry.description,
          periodId: entry.periodId,
          lineCount: normalized.length,
          totalDebit: formatMoney(
            sumMoney(normalized.map((l) => l.debit)),
            4,
          ),
          totalCredit: formatMoney(
            sumMoney(normalized.map((l) => l.credit)),
            4,
          ),
        },
      },
      tx,
    );

    return mapEntryDto(entry);
  };

  if (input.tx) {
    return run(input.tx);
  }
  return prisma.$transaction(async (tx) => run(tx), INTERACTIVE_TX);
}

/**
 * Void a posted entry by creating a linked reversing entry (immutable original).
 */
export async function voidJournalEntry(
  ctx: ServiceContext,
  input: { entryId: string; reason?: string },
) {
  return prisma.$transaction(async (tx) => {
    const original = await tx.journalEntry.findFirst({
      where: { id: input.entryId, organizationId: ctx.organizationId },
      include: {
        lines: { orderBy: { lineNumber: "asc" } },
        period: true,
      },
    });

    if (!original) {
      throw new Error("ENTRY_NOT_FOUND");
    }
    if (original.status !== "POSTED") {
      throw new Error("ENTRY_NOT_POSTED");
    }
    if (original.reversedEntryId) {
      throw new Error("ALREADY_VOIDED");
    }
    if (original.period.status === "LOCKED") {
      throw new Error("PERIOD_LOCKED");
    }

    const periodWithFy = await tx.accountingPeriod.findFirst({
      where: { id: original.periodId },
      include: { fiscalYear: true },
    });
    if (periodWithFy) {
      const currentFy = await ensureFiscalCalendar(
        ctx.organizationId,
        new Date(),
        tx,
      );
      if (periodWithFy.fiscalYear.isClosed) {
        throw new Error("FISCAL_YEAR_CLOSED");
      }
      if (
        periodWithFy.fiscalYear.id !== currentFy.id &&
        periodWithFy.fiscalYear.endDate.getTime() < currentFy.startDate.getTime()
      ) {
        throw new Error("FISCAL_YEAR_LOCKED");
      }
    }

    const lockedLine = original.lines.find((line) => line.reconciledAt);
    if (lockedLine) {
      throw new Error("JOURNAL_LINE_RECONCILED");
    }

    const reverseDate = original.entryDate;
    const entryNumber = await allocateDocumentNumber(
      ctx.organizationId,
      reverseDate,
      "JOURNAL",
      tx,
    );

    const reversing = await tx.journalEntry.create({
      data: {
        organizationId: ctx.organizationId,
        periodId: original.periodId,
        entryNumber,
        entryDate: reverseDate,
        description: `Reversal of ${original.entryNumber}${input.reason ? `: ${input.reason.trim()}` : ""}`,
        status: "POSTED",
        currency: original.currency,
        exchangeRate: original.exchangeRate,
        postedAt: new Date(),
        postedByUserId: ctx.userId,
        reversesEntryId: original.id,
        lines: {
          create: original.lines.map((line) => ({
            organizationId: ctx.organizationId,
            accountId: line.accountId,
            lineNumber: line.lineNumber,
            description: line.description,
            entryDate: reverseDate,
            // Swap debit/credit
            debit: line.credit,
            credit: line.debit,
            baseDebit: line.baseCredit,
            baseCredit: line.baseDebit,
            currency: line.currency,
            exchangeRate: line.exchangeRate,
          })),
        },
      },
      include: entryInclude,
    });

    const voided = await tx.journalEntry.update({
      where: { id: original.id },
      data: {
        status: "VOIDED",
        voidedAt: new Date(),
        voidedByUserId: ctx.userId,
        reversedEntryId: reversing.id,
      },
      include: entryInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "journal.void",
        entityType: "JournalEntry",
        entityId: original.id,
        beforeState: { status: "POSTED", entryNumber: original.entryNumber },
        afterState: {
          status: "VOIDED",
          reversedEntryId: reversing.id,
          reversingEntryNumber: reversing.entryNumber,
          reason: input.reason ?? null,
        },
      },
      tx,
    );

    return {
      original: mapEntryDto(voided),
      reversal: mapEntryDto(reversing),
    };
  }, INTERACTIVE_TX);
}

export async function listJournalEntries(
  organizationId: string,
  opts?: { take?: number; from?: Date; to?: Date },
): Promise<JournalEntryDto[]> {
  const entries = await prisma.journalEntry.findMany({
    where: {
      organizationId,
      ...(opts?.from || opts?.to
        ? {
            entryDate: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: entryInclude,
    orderBy: [{ entryDate: "desc" }, { entryNumber: "desc" }],
    take: opts?.take ?? 100,
  });
  return entries.map(mapEntryDto);
}

export async function getJournalEntry(
  organizationId: string,
  entryId: string,
): Promise<JournalEntryDto | null> {
  const entry = await prisma.journalEntry.findFirst({
    where: { id: entryId, organizationId },
    include: entryInclude,
  });
  return entry ? mapEntryDto(entry) : null;
}

/** Posted (non-voided) ledger lines for General Ledger view. */
export async function listGeneralLedger(
  organizationId: string,
  opts?: { accountId?: string; take?: number; from?: Date; to?: Date },
): Promise<LedgerLineDto[]> {
  const lines = await prisma.journalLine.findMany({
    where: {
      organizationId,
      ...(opts?.accountId ? { accountId: opts.accountId } : {}),
      journalEntry: {
        status: "POSTED",
        ...(opts?.from || opts?.to
          ? {
              entryDate: {
                ...(opts.from ? { gte: opts.from } : {}),
                ...(opts.to ? { lte: opts.to } : {}),
              },
            }
          : {}),
      },
    },
    include: {
      account: { select: { code: true, name: true } },
      journalEntry: {
        select: {
          id: true,
          entryNumber: true,
          entryDate: true,
          description: true,
          status: true,
        },
      },
    },
    orderBy: [
      { journalEntry: { entryDate: "asc" } },
      { journalEntry: { entryNumber: "asc" } },
      { lineNumber: "asc" },
    ],
    take: opts?.take ?? 10_000,
  });

  return lines.map((line) => ({
    id: line.id,
    entryId: line.journalEntry.id,
    entryNumber: line.journalEntry.entryNumber,
    entryDate: toDateOnlyIso(line.journalEntry.entryDate),
    entryDescription: line.journalEntry.description,
    lineDescription: line.description,
    accountId: line.accountId,
    accountCode: line.account.code,
    accountName: line.account.name,
    baseDebit: formatMoney(line.baseDebit.toString(), 4),
    baseCredit: formatMoney(line.baseCredit.toString(), 4),
    status: line.journalEntry.status,
  }));
}

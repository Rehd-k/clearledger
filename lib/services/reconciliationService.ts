import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import {
  parseCsvStatement,
  parseOfxStatement,
  type CsvColumnMapping,
  type ParsedStatementRow,
} from "@/lib/banking/statement-parse";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { auditService } from "@/lib/services/auditService";
import { getBankGlBalance } from "@/lib/services/bankAccountService";
import { createAndPost } from "@/lib/services/journalService";
import { Decimal, formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type BankStatementLineDto = {
  id: string;
  reconciliationId: string | null;
  transactionDate: string;
  description: string;
  amount: string;
  reference: string | null;
  status: "UNMATCHED" | "MATCHED" | "IGNORED";
  matchedJournalLineId: string | null;
  matchedEntryNumber: string | null;
};

export type UnreconciledJournalLineDto = {
  id: string;
  entryId: string;
  entryNumber: string;
  entryDate: string;
  description: string | null;
  entryDescription: string;
  /** Signed bank effect: debit positive, credit negative. */
  amount: string;
  isReconciled: boolean;
};

export type ReconciliationDto = {
  id: string;
  bankAccountId: string;
  bankAccountName: string;
  glAccountId: string;
  statementDate: string;
  startingBalance: string;
  endingBalance: string;
  status: "OPEN" | "COMPLETED";
  completedAt: string | null;
  statementLines: BankStatementLineDto[];
  /** starting + sum(matched amounts) − ending */
  variance: string;
  clearedBalance: string;
  glBalanceAsOf: string;
};

function calendarDateUtc(date: Date): Date {
  // node-pg DATE values often arrive as local midnight, which shifts the UTC day.
  const localMidnight =
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;
  if (localMidnight) {
    return new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
    );
  }
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function toDateOnlyIso(date: Date): string {
  return calendarDateUtc(date).toISOString().slice(0, 10);
}

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function journalSignedAmount(line: {
  baseDebit: Prisma.Decimal | string;
  baseCredit: Prisma.Decimal | string;
}): Decimal {
  return money(line.baseDebit.toString()).minus(line.baseCredit.toString());
}

function mapStatementLine(line: {
  id: string;
  reconciliationId: string | null;
  transactionDate: Date;
  description: string;
  amount: Prisma.Decimal;
  reference: string | null;
  status: "UNMATCHED" | "MATCHED" | "IGNORED";
  matchedJournalLineId: string | null;
  matchedJournalLine?: {
    journalEntry: { entryNumber: string };
  } | null;
}): BankStatementLineDto {
  return {
    id: line.id,
    reconciliationId: line.reconciliationId,
    transactionDate: toDateOnlyIso(line.transactionDate),
    description: line.description,
    amount: formatMoney(line.amount.toString(), 4),
    reference: line.reference,
    status: line.status,
    matchedJournalLineId: line.matchedJournalLineId,
    matchedEntryNumber:
      line.matchedJournalLine?.journalEntry.entryNumber ?? null,
  };
}

async function loadReconciliationDto(
  organizationId: string,
  reconciliationId: string,
): Promise<ReconciliationDto> {
  const recon = await prisma.bankReconciliation.findFirst({
    where: { id: reconciliationId, organizationId },
    include: {
      bankAccount: { select: { id: true, name: true, glAccountId: true } },
      statementLines: {
        include: {
          matchedJournalLine: {
            include: {
              journalEntry: { select: { entryNumber: true } },
            },
          },
        },
        orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!recon) throw new Error("RECON_NOT_FOUND");

  const matchedAmounts = recon.statementLines
    .filter((l) => l.status === "MATCHED")
    .map((l) => money(l.amount.toString()));
  const cleared = money(recon.startingBalance.toString()).plus(
    sumMoney(matchedAmounts),
  );
  const variance = cleared.minus(recon.endingBalance.toString());
  const glBalanceAsOf = await getBankGlBalance(
    organizationId,
    recon.bankAccount.glAccountId,
    recon.statementDate,
  );

  return {
    id: recon.id,
    bankAccountId: recon.bankAccountId,
    bankAccountName: recon.bankAccount.name,
    glAccountId: recon.bankAccount.glAccountId,
    statementDate: toDateOnlyIso(recon.statementDate),
    startingBalance: formatMoney(recon.startingBalance.toString(), 4),
    endingBalance: formatMoney(recon.endingBalance.toString(), 4),
    status: recon.status,
    completedAt: recon.completedAt?.toISOString() ?? null,
    statementLines: recon.statementLines.map(mapStatementLine),
    variance: formatMoney(variance, 4),
    clearedBalance: formatMoney(cleared, 4),
    glBalanceAsOf: formatMoney(glBalanceAsOf, 4),
  };
}

export async function listReconciliations(
  organizationId: string,
  bankAccountId?: string,
): Promise<
  Array<{
    id: string;
    bankAccountId: string;
    bankAccountName: string;
    statementDate: string;
    endingBalance: string;
    status: "OPEN" | "COMPLETED";
    variance: string;
  }>
> {
  const rows = await prisma.bankReconciliation.findMany({
    where: {
      organizationId,
      ...(bankAccountId ? { bankAccountId } : {}),
    },
    include: {
      bankAccount: { select: { name: true } },
      statementLines: { select: { amount: true, status: true } },
    },
    orderBy: [{ statementDate: "desc" }, { createdAt: "desc" }],
    take: 50,
  });

  return rows.map((row) => {
    const matched = row.statementLines
      .filter((l) => l.status === "MATCHED")
      .map((l) => money(l.amount.toString()));
    const cleared = money(row.startingBalance.toString()).plus(sumMoney(matched));
    const variance = cleared.minus(row.endingBalance.toString());
    return {
      id: row.id,
      bankAccountId: row.bankAccountId,
      bankAccountName: row.bankAccount.name,
      statementDate: toDateOnlyIso(row.statementDate),
      endingBalance: formatMoney(row.endingBalance.toString(), 4),
      status: row.status,
      variance: formatMoney(variance, 4),
    };
  });
}

export async function getReconciliation(
  organizationId: string,
  reconciliationId: string,
): Promise<ReconciliationDto> {
  return loadReconciliationDto(organizationId, reconciliationId);
}

export async function startReconciliation(
  ctx: ServiceContext,
  input: {
    bankAccountId: string;
    statementDate: string;
    startingBalance: string;
    endingBalance: string;
  },
): Promise<ReconciliationDto> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: input.bankAccountId, organizationId: ctx.organizationId },
  });
  if (!bank || !bank.isActive) throw new Error("BANK_ACCOUNT_NOT_FOUND");

  const open = await prisma.bankReconciliation.findFirst({
    where: {
      organizationId: ctx.organizationId,
      bankAccountId: bank.id,
      status: "OPEN",
    },
  });
  if (open) throw new Error("OPEN_RECON_EXISTS");

  const created = await prisma.$transaction(async (tx) => {
    const recon = await tx.bankReconciliation.create({
      data: {
        organizationId: ctx.organizationId,
        bankAccountId: bank.id,
        statementDate: parseDateOnly(input.statementDate),
        startingBalance: money(input.startingBalance),
        endingBalance: money(input.endingBalance),
        status: "OPEN",
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.recon.start",
        entityType: "BankReconciliation",
        entityId: recon.id,
        afterState: {
          bankAccountId: bank.id,
          statementDate: input.statementDate,
          startingBalance: formatMoney(input.startingBalance, 4),
          endingBalance: formatMoney(input.endingBalance, 4),
        },
      },
      tx,
    );

    return recon;
  });

  return loadReconciliationDto(ctx.organizationId, created.id);
}

async function resolveOpenReconciliationId(
  organizationId: string,
  bankAccountId: string,
  reconciliationId?: string | null,
): Promise<string | null> {
  if (reconciliationId) {
    const recon = await prisma.bankReconciliation.findFirst({
      where: {
        id: reconciliationId,
        organizationId,
        bankAccountId,
      },
    });
    if (!recon) throw new Error("RECON_NOT_FOUND");
    if (recon.status !== "OPEN") throw new Error("RECON_NOT_OPEN");
    return recon.id;
  }

  const open = await prisma.bankReconciliation.findFirst({
    where: { organizationId, bankAccountId, status: "OPEN" },
    select: { id: true },
  });
  return open?.id ?? null;
}

async function persistStatementRows(
  ctx: ServiceContext,
  input: {
    bankAccountId: string;
    reconciliationId: string | null;
    format: "CSV" | "OFX" | "PDF";
    rows: ParsedStatementRow[];
  },
): Promise<{
  imported: number;
  skipped: number;
  lineIds: string[];
}> {
  return prisma.$transaction(async (tx) => {
    let imported = 0;
    let skipped = 0;
    const lineIds: string[] = [];

    for (const row of input.rows) {
      if (row.externalId) {
        const dup = await tx.bankStatementLine.findFirst({
          where: {
            organizationId: ctx.organizationId,
            bankAccountId: input.bankAccountId,
            externalId: row.externalId,
          },
        });
        if (dup) {
          skipped += 1;
          if (dup.status === "UNMATCHED") {
            if (!dup.reconciliationId && input.reconciliationId) {
              await tx.bankStatementLine.update({
                where: { id: dup.id },
                data: { reconciliationId: input.reconciliationId },
              });
            }
            lineIds.push(dup.id);
          }
          continue;
        }
      }

      const created = await tx.bankStatementLine.create({
        data: {
          organizationId: ctx.organizationId,
          bankAccountId: input.bankAccountId,
          reconciliationId: input.reconciliationId,
          transactionDate: parseDateOnly(row.transactionDate),
          description: row.description.slice(0, 500),
          amount: money(row.amount),
          reference: row.reference,
          externalId: row.externalId,
          status: "UNMATCHED",
        },
      });
      imported += 1;
      lineIds.push(created.id);
    }

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.statement.import",
        entityType: "BankAccount",
        entityId: input.bankAccountId,
        afterState: {
          format: input.format,
          imported,
          skipped,
          reconciliationId: input.reconciliationId,
        },
      },
      tx,
    );

    return { imported, skipped, lineIds };
  });
}

export async function importStatementLines(
  ctx: ServiceContext,
  input: {
    bankAccountId: string;
    reconciliationId?: string | null;
    format: "CSV" | "OFX";
    fileText: string;
    mapping?: CsvColumnMapping | null;
  },
): Promise<{ imported: number; reconciliationId: string | null }> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: input.bankAccountId, organizationId: ctx.organizationId },
  });
  if (!bank) throw new Error("BANK_ACCOUNT_NOT_FOUND");

  const reconId = await resolveOpenReconciliationId(
    ctx.organizationId,
    bank.id,
    input.reconciliationId,
  );

  let rows: ParsedStatementRow[];
  if (input.format === "OFX") {
    rows = parseOfxStatement(input.fileText);
  } else {
    if (!input.mapping) throw new Error("CSV_MAPPING_REQUIRED");
    rows = parseCsvStatement(input.fileText, input.mapping);
  }
  if (rows.length === 0) throw new Error("NO_STATEMENT_ROWS");

  const persisted = await persistStatementRows(ctx, {
    bankAccountId: bank.id,
    reconciliationId: reconId,
    format: input.format,
    rows,
  });

  return { imported: persisted.imported, reconciliationId: reconId };
}

export type ReviewedStatementRow = ParsedStatementRow & {
  offsetAccountId?: string | null;
};

export async function importReviewedStatement(
  ctx: ServiceContext,
  input: {
    bankAccountId: string;
    reconciliationId?: string | null;
    statementDate?: string | null;
    startingBalance?: string | null;
    endingBalance?: string | null;
    rows: ReviewedStatementRow[];
    postToAccounts: boolean;
  },
): Promise<{
  imported: number;
  skipped: number;
  posted: number;
  reconciliationId: string | null;
}> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: input.bankAccountId, organizationId: ctx.organizationId },
  });
  if (!bank || !bank.isActive) throw new Error("BANK_ACCOUNT_NOT_FOUND");
  if (input.rows.length === 0) throw new Error("NO_STATEMENT_ROWS");

  let reconId = await resolveOpenReconciliationId(
    ctx.organizationId,
    bank.id,
    input.reconciliationId,
  );

  if (
    !reconId &&
    input.statementDate &&
    input.startingBalance &&
    input.endingBalance
  ) {
    const started = await startReconciliation(ctx, {
      bankAccountId: bank.id,
      statementDate: input.statementDate,
      startingBalance: input.startingBalance,
      endingBalance: input.endingBalance,
    });
    reconId = started.id;
  }

  const persisted = await persistStatementRows(ctx, {
    bankAccountId: bank.id,
    reconciliationId: reconId,
    format: "PDF",
    rows: input.rows,
  });

  let posted = 0;
  if (input.postToAccounts) {
    const offsetByExternalId = new Map(
      input.rows
        .filter((row) => row.externalId && row.offsetAccountId)
        .map((row) => [row.externalId as string, row.offsetAccountId as string]),
    );
    const offsetByFingerprint = new Map(
      input.rows
        .filter((row) => row.offsetAccountId)
        .map((row) => [
          `${row.transactionDate}|${row.amount}|${row.description}`,
          row.offsetAccountId as string,
        ]),
    );

    for (const lineId of persisted.lineIds) {
      const line = await prisma.bankStatementLine.findFirst({
        where: { id: lineId, organizationId: ctx.organizationId },
      });
      if (!line || line.status !== "UNMATCHED") continue;
      const offsetAccountId =
        (line.externalId
          ? offsetByExternalId.get(line.externalId)
          : undefined) ??
        offsetByFingerprint.get(
          `${toDateOnlyIso(line.transactionDate)}|${formatMoney(line.amount.toString(), 4)}|${line.description}`,
        );
      if (!offsetAccountId) continue;
      await bookStatementLineAndMatch(ctx, {
        statementLineId: line.id,
        offsetAccountId,
        description: line.description,
        idempotencyKey: `stmt-book:${line.id}`,
      });
      posted += 1;
    }
  }

  return {
    imported: persisted.imported,
    skipped: persisted.skipped,
    posted,
    reconciliationId: reconId,
  };
}

export async function listUnreconciledJournalLines(
  organizationId: string,
  glAccountId: string,
): Promise<UnreconciledJournalLineDto[]> {
  const lines = await prisma.journalLine.findMany({
    where: {
      organizationId,
      accountId: glAccountId,
      reconciledAt: null,
      journalEntry: { status: "POSTED" },
    },
    include: {
      journalEntry: {
        select: {
          id: true,
          entryNumber: true,
          entryDate: true,
          description: true,
        },
      },
    },
    orderBy: [
      { journalEntry: { entryDate: "asc" } },
      { journalEntry: { entryNumber: "asc" } },
      { lineNumber: "asc" },
    ],
    take: 500,
  });

  return lines.map((line) => ({
    id: line.id,
    entryId: line.journalEntry.id,
    entryNumber: line.journalEntry.entryNumber,
    entryDate: toDateOnlyIso(line.journalEntry.entryDate),
    description: line.description,
    entryDescription: line.journalEntry.description,
    amount: formatMoney(journalSignedAmount(line), 4),
    isReconciled: false,
  }));
}

export async function matchStatementLine(
  ctx: ServiceContext,
  input: { statementLineId: string; journalLineId: string },
): Promise<ReconciliationDto | { ok: true }> {
  const reconId = await prisma.$transaction(async (tx) => {
    const statement = await tx.bankStatementLine.findFirst({
      where: {
        id: input.statementLineId,
        organizationId: ctx.organizationId,
      },
      include: { bankAccount: true },
    });
    if (!statement) throw new Error("STATEMENT_LINE_NOT_FOUND");
    if (statement.status === "MATCHED") throw new Error("ALREADY_MATCHED");

    if (statement.reconciliationId) {
      const recon = await tx.bankReconciliation.findFirst({
        where: { id: statement.reconciliationId },
      });
      if (recon && recon.status !== "OPEN") throw new Error("RECON_NOT_OPEN");
    }

    const journalLine = await tx.journalLine.findFirst({
      where: {
        id: input.journalLineId,
        organizationId: ctx.organizationId,
      },
      include: { journalEntry: true },
    });
    if (!journalLine) throw new Error("JOURNAL_LINE_NOT_FOUND");
    if (journalLine.journalEntry.status !== "POSTED") {
      throw new Error("JOURNAL_NOT_POSTED");
    }
    if (journalLine.reconciledAt) throw new Error("JOURNAL_LINE_LOCKED");
    if (journalLine.accountId !== statement.bankAccount.glAccountId) {
      throw new Error("ACCOUNT_MISMATCH");
    }

    const stmtAmt = money(statement.amount.toString());
    const jlAmt = journalSignedAmount(journalLine);
    if (!stmtAmt.equals(jlAmt)) throw new Error("AMOUNT_MISMATCH");

    const already = await tx.bankStatementLine.findFirst({
      where: { matchedJournalLineId: journalLine.id },
    });
    if (already) throw new Error("JOURNAL_LINE_ALREADY_MATCHED");

    await tx.journalLine.update({
      where: { id: journalLine.id },
      data: { reconciledAt: new Date() },
    });

    await tx.bankStatementLine.update({
      where: { id: statement.id },
      data: {
        status: "MATCHED",
        matchedJournalLineId: journalLine.id,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.recon.match",
        entityType: "BankStatementLine",
        entityId: statement.id,
        afterState: {
          journalLineId: journalLine.id,
          amount: formatMoney(stmtAmt, 4),
        },
      },
      tx,
    );

    return statement.reconciliationId;
  });

  if (reconId) {
    return loadReconciliationDto(ctx.organizationId, reconId);
  }
  return { ok: true as const };
}

export async function unmatchStatementLine(
  ctx: ServiceContext,
  input: { statementLineId: string },
): Promise<ReconciliationDto | { ok: true }> {
  const reconId = await prisma.$transaction(async (tx) => {
    const statement = await tx.bankStatementLine.findFirst({
      where: {
        id: input.statementLineId,
        organizationId: ctx.organizationId,
      },
    });
    if (!statement) throw new Error("STATEMENT_LINE_NOT_FOUND");
    if (statement.status !== "MATCHED" || !statement.matchedJournalLineId) {
      throw new Error("NOT_MATCHED");
    }

    if (statement.reconciliationId) {
      const recon = await tx.bankReconciliation.findFirst({
        where: { id: statement.reconciliationId },
      });
      if (recon && recon.status === "COMPLETED") {
        throw new Error("RECON_COMPLETED");
      }
    }

    const journalLineId = statement.matchedJournalLineId;

    await tx.bankStatementLine.update({
      where: { id: statement.id },
      data: {
        status: "UNMATCHED",
        matchedJournalLineId: null,
      },
    });

    await tx.journalLine.update({
      where: { id: journalLineId },
      data: { reconciledAt: null },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.recon.unmatch",
        entityType: "BankStatementLine",
        entityId: statement.id,
        afterState: { journalLineId },
      },
      tx,
    );

    return statement.reconciliationId;
  });

  if (reconId) {
    return loadReconciliationDto(ctx.organizationId, reconId);
  }
  return { ok: true as const };
}

/**
 * Book a statement line to any postable offset account, then match it.
 * Withdrawal: Dr offset / Cr bank. Deposit: Dr bank / Cr offset.
 */
export async function bookStatementLineAndMatch(
  ctx: ServiceContext,
  input: {
    statementLineId: string;
    offsetAccountId: string;
    description?: string | null;
    idempotencyKey?: string | null;
  },
): Promise<ReconciliationDto | { ok: true; journalEntryId: string }> {
  const statement = await prisma.bankStatementLine.findFirst({
    where: {
      id: input.statementLineId,
      organizationId: ctx.organizationId,
    },
    include: { bankAccount: true },
  });
  if (!statement) throw new Error("STATEMENT_LINE_NOT_FOUND");
  if (statement.status === "MATCHED") throw new Error("ALREADY_MATCHED");

  const signed = money(statement.amount.toString());
  const amount = signed.abs();
  if (amount.isZero()) throw new Error("ZERO_AMOUNT");

  const offset = await prisma.account.findFirst({
    where: { id: input.offsetAccountId, organizationId: ctx.organizationId },
  });
  if (!offset || !offset.allowDirectPosting) {
    throw new Error("OFFSET_ACCOUNT_INVALID");
  }
  if (offset.id === statement.bankAccount.glAccountId) {
    throw new Error("OFFSET_IS_BANK_GL");
  }

  const bankGlId = statement.bankAccount.glAccountId;
  const desc =
    input.description?.trim() || statement.description || "Bank statement line";
  const withdrawal = signed.isNeg();

  const lines = withdrawal
    ? [
        {
          accountId: offset.id,
          description: desc,
          baseDebit: amount,
          baseCredit: money(0),
        },
        {
          accountId: bankGlId,
          description: desc,
          baseDebit: money(0),
          baseCredit: amount,
        },
      ]
    : [
        {
          accountId: bankGlId,
          description: desc,
          baseDebit: amount,
          baseCredit: money(0),
        },
        {
          accountId: offset.id,
          description: desc,
          baseDebit: money(0),
          baseCredit: amount,
        },
      ];

  const result = await prisma.$transaction(async (tx) => {
    const entry = await createAndPost(ctx, {
      entryDate: calendarDateUtc(statement.transactionDate),
      description: desc,
      lines,
      idempotencyKey: input.idempotencyKey ?? null,
      tx,
    });

    const bankLine = await tx.journalLine.findFirst({
      where: {
        journalEntryId: entry.id,
        accountId: bankGlId,
      },
    });
    if (!bankLine) throw new Error("BANK_LINE_MISSING");

    await tx.journalLine.update({
      where: { id: bankLine.id },
      data: { reconciledAt: new Date() },
    });

    await tx.bankStatementLine.update({
      where: { id: statement.id },
      data: {
        status: "MATCHED",
        matchedJournalLineId: bankLine.id,
        reconciliationId: statement.reconciliationId,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.statement.book",
        entityType: "BankStatementLine",
        entityId: statement.id,
        afterState: {
          journalEntryId: entry.id,
          journalLineId: bankLine.id,
          amount: formatMoney(amount, 4),
          offsetAccountId: offset.id,
        },
      },
      tx,
    );

    return { entryId: entry.id };
  });

  if (statement.reconciliationId) {
    return loadReconciliationDto(ctx.organizationId, statement.reconciliationId);
  }
  return { ok: true as const, journalEntryId: result.entryId };
}

/**
 * One-click bank fee (Dr Expense / Cr Bank) or interest (Dr Bank / Cr Income),
 * then auto-match the new bank journal line to the statement line.
 */
export async function createBankAdjustmentAndMatch(
  ctx: ServiceContext,
  input: {
    statementLineId: string;
    kind: "FEE" | "INTEREST";
    offsetAccountId: string;
    description?: string | null;
    idempotencyKey?: string | null;
  },
): Promise<ReconciliationDto | { ok: true; journalEntryId: string }> {
  const statement = await prisma.bankStatementLine.findFirst({
    where: {
      id: input.statementLineId,
      organizationId: ctx.organizationId,
    },
    include: { bankAccount: true },
  });
  if (!statement) throw new Error("STATEMENT_LINE_NOT_FOUND");
  if (statement.status === "MATCHED") throw new Error("ALREADY_MATCHED");

  const amount = money(statement.amount.toString()).abs();
  if (amount.isZero()) throw new Error("ZERO_AMOUNT");

  const offset = await prisma.account.findFirst({
    where: { id: input.offsetAccountId, organizationId: ctx.organizationId },
  });
  if (!offset || !offset.allowDirectPosting) {
    throw new Error("OFFSET_ACCOUNT_INVALID");
  }

  if (input.kind === "FEE") {
    // Withdrawal on statement (negative) → bank credit
    if (!money(statement.amount.toString()).isNeg()) {
      throw new Error("FEE_REQUIRES_WITHDRAWAL");
    }
    if (offset.category !== "EXPENSE") throw new Error("FEE_NEEDS_EXPENSE");
  } else {
    // Deposit on statement (positive) → bank debit
    if (!money(statement.amount.toString()).isPos()) {
      throw new Error("INTEREST_REQUIRES_DEPOSIT");
    }
    if (offset.category !== "REVENUE") throw new Error("INTEREST_NEEDS_REVENUE");
  }

  const bankGlId = statement.bankAccount.glAccountId;
  const desc =
    input.description?.trim() ||
    (input.kind === "FEE"
      ? `Bank fee — ${statement.description}`
      : `Bank interest — ${statement.description}`);

  const lines =
    input.kind === "FEE"
      ? [
          {
            accountId: offset.id,
            description: desc,
            baseDebit: amount,
            baseCredit: money(0),
          },
          {
            accountId: bankGlId,
            description: desc,
            baseDebit: money(0),
            baseCredit: amount,
          },
        ]
      : [
          {
            accountId: bankGlId,
            description: desc,
            baseDebit: amount,
            baseCredit: money(0),
          },
          {
            accountId: offset.id,
            description: desc,
            baseDebit: money(0),
            baseCredit: amount,
          },
        ];

  const result = await prisma.$transaction(async (tx) => {
    const entry = await createAndPost(ctx, {
      entryDate: calendarDateUtc(statement.transactionDate),
      description: desc,
      lines,
      idempotencyKey: input.idempotencyKey ?? null,
      tx,
    });

    const bankLine = await tx.journalLine.findFirst({
      where: {
        journalEntryId: entry.id,
        accountId: bankGlId,
      },
    });
    if (!bankLine) throw new Error("BANK_LINE_MISSING");

    await tx.journalLine.update({
      where: { id: bankLine.id },
      data: { reconciledAt: new Date() },
    });

    await tx.bankStatementLine.update({
      where: { id: statement.id },
      data: {
        status: "MATCHED",
        matchedJournalLineId: bankLine.id,
        reconciliationId: statement.reconciliationId,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action:
          input.kind === "FEE"
            ? "banking.adjustment.fee"
            : "banking.adjustment.interest",
        entityType: "BankStatementLine",
        entityId: statement.id,
        afterState: {
          journalEntryId: entry.id,
          journalLineId: bankLine.id,
          amount: formatMoney(amount, 4),
          offsetAccountId: offset.id,
        },
      },
      tx,
    );

    return { entryId: entry.id };
  });

  if (statement.reconciliationId) {
    return loadReconciliationDto(ctx.organizationId, statement.reconciliationId);
  }
  return { ok: true as const, journalEntryId: result.entryId };
}

export async function completeReconciliation(
  ctx: ServiceContext,
  input: { reconciliationId: string },
): Promise<ReconciliationDto> {
  const dto = await loadReconciliationDto(
    ctx.organizationId,
    input.reconciliationId,
  );
  if (dto.status !== "OPEN") throw new Error("RECON_NOT_OPEN");

  const unmatched = dto.statementLines.filter((l) => l.status === "UNMATCHED");
  if (unmatched.length > 0) throw new Error("UNMATCHED_LINES_REMAIN");

  if (!money(dto.variance).isZero()) throw new Error("VARIANCE_NOT_ZERO");

  // Cleared book balance should also equal statement ending (acceptance).
  if (!money(dto.clearedBalance).equals(dto.endingBalance)) {
    throw new Error("VARIANCE_NOT_ZERO");
  }

  await prisma.$transaction(async (tx) => {
    await tx.bankReconciliation.update({
      where: { id: input.reconciliationId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        completedByUserId: ctx.userId,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.recon.complete",
        entityType: "BankReconciliation",
        entityId: input.reconciliationId,
        afterState: {
          endingBalance: dto.endingBalance,
          clearedBalance: dto.clearedBalance,
          variance: dto.variance,
          matchedCount: dto.statementLines.filter((l) => l.status === "MATCHED")
            .length,
        },
      },
      tx,
    );
  });

  return loadReconciliationDto(ctx.organizationId, input.reconciliationId);
}

import "server-only";

import {
  fetchAccountBalances,
  signedRolledBalance,
  type AccountBalanceRow,
} from "@/lib/db/account-balances";
import { fetchDescendantIds } from "@/lib/db/account-tree";
import { prisma } from "@/lib/db/prisma";
import type {
  AccountCategory,
  NormalBalance,
} from "@/lib/generated/prisma/enums";
import { Decimal, formatMoney, money } from "@/lib/utils/decimal";

const LEDGER_TAKE = 10_000;

export type AccountDashboardRange = {
  from: Date;
  to: Date;
};

export type AccountRefDto = {
  id: string;
  code: string;
  name: string;
};

export type AccountChildDto = {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  rolledDebit: string;
  rolledCredit: string;
  signedBalance: string;
};

export type AccountBankLinkDto = {
  id: string;
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  currency: string;
  glAccountId: string;
  glAccountCode: string;
  glAccountName: string;
  glBalance: string;
};

export type AccountMonthlyPointDto = {
  label: string;
  month: string;
  debit: string;
  credit: string;
  moneyIn: string;
  moneyOut: string;
  balance: string;
};

export type AccountBalancePointDto = {
  date: string;
  balance: string;
};

export type AccountCounterpartDto = {
  accountId: string;
  code: string;
  name: string;
  amount: string;
  lastDate: string;
  lineCount: number;
};

export type AccountLedgerLineDto = {
  id: string;
  entryId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  baseDebit: string;
  baseCredit: string;
  runningBalance: string;
};

export type AccountDashboardDto = {
  account: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    category: AccountCategory;
    subCategory: string | null;
    normalBalance: NormalBalance;
    liquidityClass: string;
    cashFlowClass: string;
    incomeClass: string | null;
    parentId: string | null;
    depth: number;
    isSystemAccount: boolean;
    allowDirectPosting: boolean;
  };
  breadcrumbs: AccountRefDto[];
  children: AccountChildDto[];
  bankAccounts: AccountBankLinkDto[];
  from: string;
  to: string;
  currency: string;
  openingBalance: string;
  periodDebit: string;
  periodCredit: string;
  moneyIn: string;
  moneyOut: string;
  netMovement: string;
  closingBalance: string;
  lineCount: number;
  ledgerTruncated: boolean;
  monthly: AccountMonthlyPointDto[];
  balanceSeries: AccountBalancePointDto[];
  sources: AccountCounterpartDto[];
  destinations: AccountCounterpartDto[];
  ledger: AccountLedgerLineDto[];
};

type CounterpartAcc = {
  accountId: string;
  code: string;
  name: string;
  amount: Decimal;
  lastDate: string;
  lineCount: number;
};

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function toDateOnlyIso(date: Date): string {
  return toUtcDate(date).toISOString().slice(0, 10);
}

function dayBefore(date: Date): Date {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

function monthKey(date: Date): string {
  return toDateOnlyIso(date).slice(0, 7);
}

function monthLabel(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function listMonths(from: Date, to: Date): string[] {
  const months: string[] = [];
  const cursor = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1),
  );
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
  while (cursor.getTime() <= end.getTime()) {
    months.push(monthKey(cursor));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

function signedMovement(
  normalBalance: NormalBalance,
  debit: Decimal,
  credit: Decimal,
): Decimal {
  return normalBalance === "DEBIT" ? debit.minus(credit) : credit.minus(debit);
}

function findRow(
  rows: AccountBalanceRow[],
  accountId: string,
): AccountBalanceRow | undefined {
  return rows.find((row) => row.id === accountId);
}

function allocateProportionally(
  total: Decimal,
  weights: Decimal[],
): Decimal[] {
  const weightSum = weights.reduce(
    (acc, weight) => acc.plus(weight),
    money(0),
  );
  if (weightSum.isZero() || total.isZero()) {
    return weights.map(() => money(0));
  }

  const allocated: Decimal[] = [];
  let remaining = total;
  for (let i = 0; i < weights.length; i += 1) {
    if (i === weights.length - 1) {
      allocated.push(remaining);
      break;
    }
    const share = total.times(weights[i]).div(weightSum).toDecimalPlaces(4);
    allocated.push(share);
    remaining = remaining.minus(share);
  }
  return allocated;
}

function bumpCounterpart(
  map: Map<string, CounterpartAcc>,
  account: { id: string; code: string; name: string },
  amount: Decimal,
  date: string,
) {
  if (amount.isZero()) return;
  const existing = map.get(account.id);
  if (existing) {
    existing.amount = existing.amount.plus(amount);
    existing.lineCount += 1;
    if (date > existing.lastDate) existing.lastDate = date;
    return;
  }
  map.set(account.id, {
    accountId: account.id,
    code: account.code,
    name: account.name,
    amount,
    lastDate: date,
    lineCount: 1,
  });
}

function toCounterpartDtos(
  map: Map<string, CounterpartAcc>,
): AccountCounterpartDto[] {
  return [...map.values()]
    .sort((a, b) => b.amount.comparedTo(a.amount))
    .map((row) => ({
      accountId: row.accountId,
      code: row.code,
      name: row.name,
      amount: formatMoney(row.amount, 4),
      lastDate: row.lastDate,
      lineCount: row.lineCount,
    }));
}

/**
 * Full dashboard payload for one CoA account, rolled up through descendants.
 * Posted journals only. Tenant-scoped by organizationId + account id.
 */
export async function getAccountDashboard(
  organizationId: string,
  accountId: string,
  range: AccountDashboardRange,
): Promise<AccountDashboardDto | null> {
  const from = toUtcDate(range.from);
  const to = toUtcDate(range.to);
  if (from.getTime() > to.getTime()) {
    return getAccountDashboard(organizationId, accountId, { from: to, to: from });
  }

  const account = await prisma.account.findFirst({
    where: { id: accountId, organizationId },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      category: true,
      subCategory: true,
      normalBalance: true,
      liquidityClass: true,
      cashFlowClass: true,
      incomeClass: true,
      parentId: true,
      depth: true,
      isSystemAccount: true,
      allowDirectPosting: true,
    },
  });
  if (!account) return null;

  const descendantIds = await fetchDescendantIds(organizationId, account.id);
  const subtreeIds = [account.id, ...descendantIds];
  const subtreeSet = new Set(subtreeIds);
  const openingAsOf = dayBefore(from);

  const [
    organization,
    openingRows,
    closingRows,
    periodRows,
    childAccounts,
    banks,
    ledgerLines,
  ] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { baseCurrency: true },
    }),
    fetchAccountBalances(organizationId, { asOf: openingAsOf }),
    fetchAccountBalances(organizationId, { asOf: to }),
    fetchAccountBalances(organizationId, { from, to }),
    prisma.account.findMany({
      where: { organizationId, parentId: account.id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, category: true },
    }),
    prisma.bankAccount.findMany({
      where: { organizationId, glAccountId: { in: subtreeIds } },
      include: {
        glAccount: { select: { id: true, code: true, name: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.journalLine.findMany({
      where: {
        organizationId,
        accountId: { in: subtreeIds },
        journalEntry: { status: "POSTED" },
        entryDate: { gte: from, lte: to },
      },
      include: {
        account: { select: { id: true, code: true, name: true } },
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
        { entryDate: "asc" },
        { journalEntry: { entryNumber: "asc" } },
        { lineNumber: "asc" },
      ],
      take: LEDGER_TAKE + 1,
    }),
  ]);

  const openingRow = findRow(openingRows, account.id);
  const closingRow = findRow(closingRows, account.id);
  const periodRow = findRow(periodRows, account.id);

  const openingBalance = openingRow
    ? signedRolledBalance(openingRow)
    : money(0);
  const closingBalance = closingRow
    ? signedRolledBalance(closingRow)
    : money(0);
  const periodDebit = periodRow?.rolledDebit ?? money(0);
  const periodCredit = periodRow?.rolledCredit ?? money(0);
  const moneyIn =
    account.normalBalance === "DEBIT" ? periodDebit : periodCredit;
  const moneyOut =
    account.normalBalance === "DEBIT" ? periodCredit : periodDebit;
  const netMovement = signedMovement(
    account.normalBalance,
    periodDebit,
    periodCredit,
  );

  const breadcrumbs: AccountRefDto[] = [];
  const pathIds = closingRow?.path ?? openingRow?.path ?? [account.id];
  const pathRows = new Map(
    closingRows.map((row) => [row.id, row] as const),
  );
  for (const id of pathIds) {
    const row = pathRows.get(id);
    if (row) {
      breadcrumbs.push({ id: row.id, code: row.code, name: row.name });
    }
  }

  const children: AccountChildDto[] = childAccounts.map((child) => {
    const row = findRow(closingRows, child.id);
    return {
      id: child.id,
      code: child.code,
      name: child.name,
      category: child.category,
      rolledDebit: formatMoney(row?.rolledDebit ?? 0, 4),
      rolledCredit: formatMoney(row?.rolledCredit ?? 0, 4),
      signedBalance: formatMoney(
        row ? signedRolledBalance(row) : 0,
        4,
      ),
    };
  });

  const bankAccounts: AccountBankLinkDto[] = banks.map((bank) => {
    const glRow = findRow(closingRows, bank.glAccountId);
    return {
      id: bank.id,
      name: bank.name,
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      currency: bank.currency,
      glAccountId: bank.glAccount.id,
      glAccountCode: bank.glAccount.code,
      glAccountName: bank.glAccount.name,
      glBalance: formatMoney(glRow ? signedRolledBalance(glRow) : 0, 4),
    };
  });

  const ledgerTruncated = ledgerLines.length > LEDGER_TAKE;
  const postedLines = ledgerTruncated
    ? ledgerLines.slice(0, LEDGER_TAKE)
    : ledgerLines;

  let running = openingBalance;
  const ledger: AccountLedgerLineDto[] = [];
  const balanceSeries: AccountBalancePointDto[] = [
    { date: toDateOnlyIso(from), balance: formatMoney(openingBalance, 4) },
  ];
  const monthlyMap = new Map<
    string,
    { debit: Decimal; credit: Decimal }
  >();

  for (const line of postedLines) {
    const debit = money(line.baseDebit.toString());
    const credit = money(line.baseCredit.toString());
    running = running.plus(
      signedMovement(account.normalBalance, debit, credit),
    );
    const date = toDateOnlyIso(line.journalEntry.entryDate);
    ledger.push({
      id: line.id,
      entryId: line.journalEntry.id,
      entryNumber: line.journalEntry.entryNumber,
      entryDate: date,
      description: line.description || line.journalEntry.description,
      accountId: line.account.id,
      accountCode: line.account.code,
      accountName: line.account.name,
      baseDebit: formatMoney(debit, 4),
      baseCredit: formatMoney(credit, 4),
      runningBalance: formatMoney(running, 4),
    });

    const lastPoint = balanceSeries[balanceSeries.length - 1];
    if (lastPoint?.date === date) {
      lastPoint.balance = formatMoney(running, 4);
    } else {
      balanceSeries.push({
        date,
        balance: formatMoney(running, 4),
      });
    }

    const key = date.slice(0, 7);
    const bucket = monthlyMap.get(key) ?? { debit: money(0), credit: money(0) };
    bucket.debit = bucket.debit.plus(debit);
    bucket.credit = bucket.credit.plus(credit);
    monthlyMap.set(key, bucket);
  }

  const lastSeriesDate = balanceSeries[balanceSeries.length - 1]?.date;
  const toIso = toDateOnlyIso(to);
  if (lastSeriesDate !== toIso) {
    balanceSeries.push({
      date: toIso,
      balance: formatMoney(running, 4),
    });
  }

  let monthRunning = openingBalance;
  const monthly: AccountMonthlyPointDto[] = listMonths(from, to).map((month) => {
    const bucket = monthlyMap.get(month) ?? { debit: money(0), credit: money(0) };
    monthRunning = monthRunning.plus(
      signedMovement(account.normalBalance, bucket.debit, bucket.credit),
    );
    return {
      label: monthLabel(month),
      month,
      debit: formatMoney(bucket.debit, 4),
      credit: formatMoney(bucket.credit, 4),
      moneyIn: formatMoney(
        account.normalBalance === "DEBIT" ? bucket.debit : bucket.credit,
        4,
      ),
      moneyOut: formatMoney(
        account.normalBalance === "DEBIT" ? bucket.credit : bucket.debit,
        4,
      ),
      balance: formatMoney(monthRunning, 4),
    };
  });

  const entryIds = [...new Set(postedLines.map((line) => line.journalEntryId))];
  const journalLines =
    entryIds.length === 0
      ? []
      : await prisma.journalLine.findMany({
          where: {
            organizationId,
            journalEntryId: { in: entryIds },
            journalEntry: { status: "POSTED" },
          },
          include: {
            account: { select: { id: true, code: true, name: true } },
            journalEntry: { select: { entryDate: true } },
          },
        });

  const linesByEntry = new Map<string, typeof journalLines>();
  for (const line of journalLines) {
    const list = linesByEntry.get(line.journalEntryId) ?? [];
    list.push(line);
    linesByEntry.set(line.journalEntryId, list);
  }

  const sources = new Map<string, CounterpartAcc>();
  const destinations = new Map<string, CounterpartAcc>();

  for (const lines of linesByEntry.values()) {
    const subtreeLines = lines.filter((line) => subtreeSet.has(line.accountId));
    const externalLines = lines.filter((line) => !subtreeSet.has(line.accountId));
    if (subtreeLines.length === 0 || externalLines.length === 0) continue;

    let net = money(0);
    for (const line of subtreeLines) {
      net = net.plus(
        signedMovement(
          account.normalBalance,
          money(line.baseDebit.toString()),
          money(line.baseCredit.toString()),
        ),
      );
    }
    if (net.isZero()) continue;

    const increasing = net.isPos();
    const creditSide =
      account.normalBalance === "DEBIT" ? increasing : !increasing;
    let pool = externalLines.filter((line) =>
      creditSide
        ? money(line.baseCredit.toString()).gt(0)
        : money(line.baseDebit.toString()).gt(0),
    );
    if (pool.length === 0) pool = externalLines;

    const weights = pool.map((line) => {
      const debit = money(line.baseDebit.toString());
      const credit = money(line.baseCredit.toString());
      if (creditSide && credit.gt(0)) return credit;
      if (!creditSide && debit.gt(0)) return debit;
      return debit.plus(credit);
    });
    const shares = allocateProportionally(net.abs(), weights);
    const date = toDateOnlyIso(
      lines[0]?.journalEntry.entryDate ?? postedLines[0].journalEntry.entryDate,
    );
    const target = increasing ? sources : destinations;

    pool.forEach((line, index) => {
      bumpCounterpart(target, line.account, shares[index] ?? money(0), date);
    });
  }

  return {
    account,
    breadcrumbs,
    children,
    bankAccounts,
    from: toDateOnlyIso(from),
    to: toIso,
    currency: organization.baseCurrency,
    openingBalance: formatMoney(openingBalance, 4),
    periodDebit: formatMoney(periodDebit, 4),
    periodCredit: formatMoney(periodCredit, 4),
    moneyIn: formatMoney(moneyIn, 4),
    moneyOut: formatMoney(moneyOut, 4),
    netMovement: formatMoney(netMovement, 4),
    closingBalance: formatMoney(closingBalance, 4),
    lineCount: postedLines.length,
    ledgerTruncated,
    monthly,
    balanceSeries,
    sources: toCounterpartDtos(sources),
    destinations: toCounterpartDtos(destinations),
    ledger,
  };
}

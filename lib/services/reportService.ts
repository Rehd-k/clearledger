import "server-only";

import {
  fetchAccountBalances,
  statementOwnAmount,
  statementRolledAmount,
  type AccountBalanceRow,
} from "@/lib/db/account-balances";
import { prisma } from "@/lib/db/prisma";
import type { AccountCategory } from "@/lib/generated/prisma/enums";
import { Decimal, formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type ReportDateRange = {
  from: Date;
  to: Date;
};

export type TrialBalanceLineDto = {
  accountId: string;
  code: string;
  name: string;
  category: AccountCategory;
  depth: number;
  debit: string;
  credit: string;
};

export type TrialBalanceDto = {
  variant: "UNADJUSTED" | "ADJUSTED";
  asOf: string;
  currency: string;
  lines: TrialBalanceLineDto[];
  totalDebit: string;
  totalCredit: string;
  balanced: boolean;
};

export type StatementLineDto = {
  accountId: string;
  code: string;
  name: string;
  category: AccountCategory;
  depth: number;
  amount: string;
  isHeader: boolean;
};

export type ProfitAndLossDto = {
  from: string;
  to: string;
  currency: string;
  revenue: StatementLineDto[];
  expenses: StatementLineDto[];
  totalRevenue: string;
  totalExpenses: string;
  netIncome: string;
};

export type BalanceSheetDto = {
  asOf: string;
  from: string;
  currency: string;
  assets: StatementLineDto[];
  liabilities: StatementLineDto[];
  equity: StatementLineDto[];
  totalAssets: string;
  totalLiabilities: string;
  totalEquity: string;
  netIncome: string;
  liabilitiesAndEquity: string;
  balanced: boolean;
};

export type CashFlowLineDto = {
  key: string;
  label: string;
  amount: string;
  section: "operating" | "investing" | "financing" | "summary";
};

export type CashFlowDto = {
  from: string;
  to: string;
  currency: string;
  lines: CashFlowLineDto[];
  netCashChange: string;
  openingCash: string;
  closingCash: string;
  reconciled: boolean;
};

export type AnalyticsDto = {
  from: string;
  to: string;
  currency: string;
  topRevenue: Array<{ accountId: string; code: string; name: string; amount: string }>;
  topExpenses: Array<{ accountId: string; code: string; name: string; amount: string }>;
  incomeVsExpense: Array<{ label: string; income: string; expense: string }>;
  expenseBreakdown: Array<{ name: string; amount: string; accountId: string }>;
  cashFlowWaterfall: Array<{ name: string; amount: string }>;
  trialBalanceTotals: { debit: string; credit: string; balanced: boolean };
  netIncome: string;
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function dayBefore(date: Date): Date {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

function isCashLike(row: AccountBalanceRow): boolean {
  const sub = (row.subCategory ?? "").toLowerCase();
  const name = row.name.toLowerCase();
  return (
    row.category === "ASSET" &&
    (sub === "cash" ||
      name.includes("cash") ||
      name.includes("bank") ||
      row.code === "1110")
  );
}

function tbSides(ownDebit: Decimal, ownCredit: Decimal): {
  debit: Decimal;
  credit: Decimal;
} {
  const net = ownDebit.minus(ownCredit);
  if (net.isZero()) return { debit: money(0), credit: money(0) };
  if (net.isPos()) return { debit: net, credit: money(0) };
  return { debit: money(0), credit: net.abs() };
}

/**
 * Trial Balance as-of date from POSTED journals.
 * UNADJUSTED and ADJUSTED are identical until Stage 11 typed adjusting entries exist;
 * both exclude VOIDED and reconcile to the same totals.
 */
export async function buildTrialBalance(
  organizationId: string,
  asOf: Date,
  variant: "UNADJUSTED" | "ADJUSTED" = "ADJUSTED",
): Promise<TrialBalanceDto> {
  const asOfDate = toUtcDate(asOf);
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const rows = await fetchAccountBalances(organizationId, { asOf: asOfDate });
  const lines: TrialBalanceLineDto[] = [];
  let totalDebit = money(0);
  let totalCredit = money(0);

  for (const row of rows) {
    // Include control accounts (allowDirectPosting=false) that received system posts.
    // Skip pure headers with no own activity — children appear on their own lines.
    const { debit, credit } = tbSides(row.ownDebit, row.ownCredit);
    if (debit.isZero() && credit.isZero()) continue;
    lines.push({
      accountId: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      depth: row.depth,
      debit: formatMoney(debit, 4),
      credit: formatMoney(credit, 4),
    });
    totalDebit = totalDebit.plus(debit);
    totalCredit = totalCredit.plus(credit);
  }

  return {
    variant,
    asOf: toDateOnlyIso(asOfDate),
    currency: org.baseCurrency,
    lines,
    totalDebit: formatMoney(totalDebit, 4),
    totalCredit: formatMoney(totalCredit, 4),
    balanced: totalDebit.equals(totalCredit),
  };
}

export async function buildProfitAndLoss(
  organizationId: string,
  range: ReportDateRange,
): Promise<ProfitAndLossDto> {
  const from = toUtcDate(range.from);
  const to = toUtcDate(range.to);
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  // Exclude year-end closing entries so historical P&L stays intact after close.
  const rows = await fetchAccountBalances(organizationId, {
    from,
    to,
    excludeClosingEntries: true,
  });

  const revenue: StatementLineDto[] = [];
  const expenses: StatementLineDto[] = [];
  let totalRevenue = money(0);
  let totalExpenses = money(0);

  for (const row of rows) {
    if (row.category !== "REVENUE" && row.category !== "EXPENSE") continue;
    const own = statementOwnAmount(row);
    const rolled = statementRolledAmount(row);
    if (own.isZero() && rolled.isZero()) continue;

    // Pure headers (no own posts) show rolled; control/leaf accounts show own.
    const isHeader = own.isZero();
    const display = isHeader ? rolled : own;

    const line: StatementLineDto = {
      accountId: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      depth: row.depth,
      amount: formatMoney(display, 4),
      isHeader,
    };

    if (row.category === "REVENUE") {
      revenue.push(line);
      if (!own.isZero()) totalRevenue = totalRevenue.plus(own);
    } else {
      expenses.push(line);
      if (!own.isZero()) totalExpenses = totalExpenses.plus(own);
    }
  }

  const netIncome = totalRevenue.minus(totalExpenses);

  return {
    from: toDateOnlyIso(from),
    to: toDateOnlyIso(to),
    currency: org.baseCurrency,
    revenue,
    expenses,
    totalRevenue: formatMoney(totalRevenue, 4),
    totalExpenses: formatMoney(totalExpenses, 4),
    netIncome: formatMoney(netIncome, 4),
  };
}

export async function buildBalanceSheet(
  organizationId: string,
  asOf: Date,
  fiscalYearStart?: Date,
): Promise<BalanceSheetDto> {
  const asOfDate = toUtcDate(asOf);
  const fyStart = fiscalYearStart
    ? toUtcDate(fiscalYearStart)
    : await resolveFiscalYearStart(organizationId, asOfDate);
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const openFy = await prisma.fiscalYear.findFirst({
    where: {
      organizationId,
      startDate: { lte: asOfDate },
      endDate: { gte: asOfDate },
    },
  });

  const [cumulative, pnl] = await Promise.all([
    fetchAccountBalances(organizationId, { asOf: asOfDate }),
    // After year-end close, NI already sits in Retained Earnings — do not add again.
    openFy?.isClosed
      ? Promise.resolve({
          netIncome: "0.0000",
          from: toDateOnlyIso(fyStart),
          to: toDateOnlyIso(asOfDate),
          currency: "",
          revenue: [],
          expenses: [],
          totalRevenue: "0.0000",
          totalExpenses: "0.0000",
        } satisfies ProfitAndLossDto)
      : buildProfitAndLoss(organizationId, { from: fyStart, to: asOfDate }),
  ]);

  const assets: StatementLineDto[] = [];
  const liabilities: StatementLineDto[] = [];
  const equity: StatementLineDto[] = [];
  let totalAssets = money(0);
  let totalLiabilities = money(0);
  let totalEquity = money(0);

  for (const row of cumulative) {
    if (
      row.category !== "ASSET" &&
      row.category !== "LIABILITY" &&
      row.category !== "EQUITY"
    ) {
      continue;
    }
    const own = statementOwnAmount(row);
    const rolled = statementRolledAmount(row);
    if (own.isZero() && rolled.isZero()) continue;

    const isHeader = own.isZero();
    const amount = isHeader ? rolled : own;

    const line: StatementLineDto = {
      accountId: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      depth: row.depth,
      amount: formatMoney(amount, 4),
      isHeader,
    };

    if (row.category === "ASSET") {
      assets.push(line);
      if (!own.isZero()) totalAssets = totalAssets.plus(own);
    } else if (row.category === "LIABILITY") {
      liabilities.push(line);
      if (!own.isZero()) totalLiabilities = totalLiabilities.plus(own);
    } else {
      equity.push(line);
      if (!own.isZero()) totalEquity = totalEquity.plus(own);
    }
  }

  const netIncome = money(pnl.netIncome);
  equity.push({
    accountId: "net-income",
    code: "NI",
    name: "Current Year Net Income",
    category: "EQUITY",
    depth: 1,
    amount: formatMoney(netIncome, 4),
    isHeader: false,
  });
  totalEquity = totalEquity.plus(netIncome);

  const liabilitiesAndEquity = totalLiabilities.plus(totalEquity);

  return {
    asOf: toDateOnlyIso(asOfDate),
    from: toDateOnlyIso(fyStart),
    currency: org.baseCurrency,
    assets,
    liabilities,
    equity,
    totalAssets: formatMoney(totalAssets, 4),
    totalLiabilities: formatMoney(totalLiabilities, 4),
    totalEquity: formatMoney(totalEquity, 4),
    netIncome: formatMoney(netIncome, 4),
    liabilitiesAndEquity: formatMoney(liabilitiesAndEquity, 4),
    balanced: totalAssets.equals(liabilitiesAndEquity),
  };
}

function changeIn(
  opening: AccountBalanceRow[],
  closing: AccountBalanceRow[],
  predicate: (row: AccountBalanceRow) => boolean,
): Decimal {
  const openMap = new Map(opening.map((r) => [r.id, r]));
  let delta = money(0);
  const ids = new Set([
    ...opening.filter(predicate).map((r) => r.id),
    ...closing.filter(predicate).map((r) => r.id),
  ]);
  for (const id of ids) {
    const o = openMap.get(id);
    const c = closing.find((r) => r.id === id);
    if (!c && !o) continue;
    const sample = c ?? o!;
    if (!predicate(sample)) continue;
    // Skip pure headers with no own posts (children roll up separately).
    const openBal = o ? statementOwnAmount(o) : money(0);
    const closeBal = c ? statementOwnAmount(c) : money(0);
    if (openBal.isZero() && closeBal.isZero()) continue;
    delta = delta.plus(closeBal.minus(openBal));
  }
  return delta;
}

/**
 * Indirect cash flow: Net Income ± WC changes ± investing/financing balance changes.
 * Reconciles to change in cash/bank asset balances.
 */
export async function buildCashFlow(
  organizationId: string,
  range: ReportDateRange,
): Promise<CashFlowDto> {
  const from = toUtcDate(range.from);
  const to = toUtcDate(range.to);
  const openAsOf = dayBefore(from);

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const [pnl, opening, closing] = await Promise.all([
    buildProfitAndLoss(organizationId, { from, to }),
    fetchAccountBalances(organizationId, { asOf: openAsOf }),
    fetchAccountBalances(organizationId, { asOf: to }),
  ]);

  const netIncome = money(pnl.netIncome);

  const arChange = changeIn(
    opening,
    closing,
    (r) => r.category === "ASSET" && (r.subCategory === "Receivables" || r.code === "1200"),
  );
  const inventoryChange = changeIn(
    opening,
    closing,
    (r) =>
      r.category === "ASSET" &&
      (r.subCategory === "Inventory" || r.name.toLowerCase().includes("inventory")),
  );
  const apChange = changeIn(
    opening,
    closing,
    (r) => r.category === "LIABILITY" && (r.subCategory === "Payables" || r.code === "2100"),
  );
  const taxPayChange = changeIn(
    opening,
    closing,
    (r) => r.category === "LIABILITY" && (r.subCategory === "Tax" || r.code === "2200"),
  );
  const payrollPayChange = changeIn(
    opening,
    closing,
    (r) =>
      r.category === "LIABILITY" &&
      (r.subCategory === "Payroll" || r.code === "2400" || r.code === "2410"),
  );

  // Asset increase → use of cash (negative for AR/Inventory in operating)
  const operatingAr = arChange.neg();
  const operatingInv = inventoryChange.neg();
  const operatingAp = apChange;
  const operatingTax = taxPayChange;
  const operatingPayroll = payrollPayChange;

  const cashFromOps = sumMoney([
    netIncome,
    operatingAr,
    operatingInv,
    operatingAp,
    operatingTax,
    operatingPayroll,
  ]);

  const nonCurrentAssetChange = changeIn(
    opening,
    closing,
    (r) =>
      r.category === "ASSET" &&
      !isCashLike(r) &&
      r.subCategory !== "Receivables" &&
      r.subCategory !== "Inventory" &&
      r.subCategory !== "Cash" &&
      r.code !== "1200" &&
      r.code !== "1210" &&
      r.code !== "1110",
  );
  // Capex / investing: increase in non-current assets uses cash
  const investing = nonCurrentAssetChange.neg();

  const loanChange = changeIn(
    opening,
    closing,
    (r) =>
      r.category === "LIABILITY" &&
      r.subCategory !== "Payables" &&
      r.subCategory !== "Tax" &&
      r.subCategory !== "Payroll" &&
      r.code !== "2100" &&
      r.code !== "2200" &&
      r.code !== "2400" &&
      r.code !== "2410",
  );
  const equityChange = changeIn(
    opening,
    closing,
    (r) => r.category === "EQUITY" && r.code !== "3200",
  );
  // RE changes from NI are in operating; exclude retained earnings movements from financing
  const financing = loanChange.plus(equityChange);

  const netCashChange = cashFromOps.plus(investing).plus(financing);

  const openingCash = opening
    .filter((r) => isCashLike(r))
    .reduce((acc, r) => acc.plus(statementOwnAmount(r)), money(0));
  const closingCash = closing
    .filter((r) => isCashLike(r))
    .reduce((acc, r) => acc.plus(statementOwnAmount(r)), money(0));
  const cashDelta = closingCash.minus(openingCash);

  const lines: CashFlowLineDto[] = [
    {
      key: "net_income",
      label: "Net income",
      amount: formatMoney(netIncome, 4),
      section: "operating",
    },
    {
      key: "ar",
      label: "Decrease/(increase) in accounts receivable",
      amount: formatMoney(operatingAr, 4),
      section: "operating",
    },
    {
      key: "inventory",
      label: "Decrease/(increase) in inventory",
      amount: formatMoney(operatingInv, 4),
      section: "operating",
    },
    {
      key: "ap",
      label: "Increase/(decrease) in accounts payable",
      amount: formatMoney(operatingAp, 4),
      section: "operating",
    },
    {
      key: "tax",
      label: "Increase/(decrease) in tax payable",
      amount: formatMoney(operatingTax, 4),
      section: "operating",
    },
    {
      key: "payroll",
      label: "Increase/(decrease) in payroll payables",
      amount: formatMoney(operatingPayroll, 4),
      section: "operating",
    },
    {
      key: "ops_total",
      label: "Net cash from operating activities",
      amount: formatMoney(cashFromOps, 4),
      section: "operating",
    },
    {
      key: "investing",
      label: "Net cash from investing activities",
      amount: formatMoney(investing, 4),
      section: "investing",
    },
    {
      key: "financing",
      label: "Net cash from financing activities",
      amount: formatMoney(financing, 4),
      section: "financing",
    },
    {
      key: "net_change",
      label: "Net increase/(decrease) in cash",
      amount: formatMoney(netCashChange, 4),
      section: "summary",
    },
  ];

  return {
    from: toDateOnlyIso(from),
    to: toDateOnlyIso(to),
    currency: org.baseCurrency,
    lines,
    netCashChange: formatMoney(netCashChange, 4),
    openingCash: formatMoney(openingCash, 4),
    closingCash: formatMoney(closingCash, 4),
    // Allow small model differences on sparse CoA — still flag exact cash rollforward
    reconciled: netCashChange.equals(cashDelta),
  };
}

export async function resolveFiscalYearStart(
  organizationId: string,
  asOf: Date,
): Promise<Date> {
  const asOfDate = toUtcDate(asOf);
  const fy = await prisma.fiscalYear.findFirst({
    where: {
      organizationId,
      startDate: { lte: asOfDate },
      endDate: { gte: asOfDate },
    },
    orderBy: { startDate: "desc" },
  });
  if (fy) return toUtcDate(fy.startDate);

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { fiscalYearStartMonth: true },
  });
  const month = org.fiscalYearStartMonth;
  let year = asOfDate.getUTCFullYear();
  if (asOfDate.getUTCMonth() + 1 < month) year -= 1;
  return new Date(Date.UTC(year, month - 1, 1));
}

export async function buildAnalytics(
  organizationId: string,
  range: ReportDateRange,
): Promise<AnalyticsDto> {
  const from = toUtcDate(range.from);
  const to = toUtcDate(range.to);

  const [pnl, tb, cf, periodRows] = await Promise.all([
    buildProfitAndLoss(organizationId, { from, to }),
    buildTrialBalance(organizationId, to, "ADJUSTED"),
    buildCashFlow(organizationId, { from, to }),
    fetchAccountBalances(organizationId, { from, to }),
  ]);

  const leafRevenue = periodRows
    .filter((r) => r.category === "REVENUE")
    .map((r) => ({
      accountId: r.id,
      code: r.code,
      name: r.name,
      amount: statementOwnAmount(r),
    }))
    .filter((r) => !r.amount.isZero())
    .sort((a, b) => b.amount.comparedTo(a.amount));

  const leafExpense = periodRows
    .filter((r) => r.category === "EXPENSE")
    .map((r) => ({
      accountId: r.id,
      code: r.code,
      name: r.name,
      amount: statementOwnAmount(r),
    }))
    .filter((r) => !r.amount.isZero())
    .sort((a, b) => b.amount.comparedTo(a.amount));

  // Monthly trend within range (simple calendar months)
  const incomeVsExpense: AnalyticsDto["incomeVsExpense"] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  const endMonth = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
  while (cursor <= endMonth) {
    const mStart = new Date(cursor);
    const mEnd = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0),
    );
    const sliceFrom = mStart < from ? from : mStart;
    const sliceTo = mEnd > to ? to : mEnd;
    const monthPnl = await buildProfitAndLoss(organizationId, {
      from: sliceFrom,
      to: sliceTo,
    });
    incomeVsExpense.push({
      label: `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`,
      income: monthPnl.totalRevenue,
      expense: monthPnl.totalExpenses,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return {
    from: toDateOnlyIso(from),
    to: toDateOnlyIso(to),
    currency: pnl.currency,
    topRevenue: leafRevenue.slice(0, 5).map((r) => ({
      ...r,
      amount: formatMoney(r.amount, 4),
    })),
    topExpenses: leafExpense.slice(0, 5).map((r) => ({
      ...r,
      amount: formatMoney(r.amount, 4),
    })),
    incomeVsExpense,
    expenseBreakdown: leafExpense.slice(0, 8).map((r) => ({
      name: `${r.code} ${r.name}`,
      amount: formatMoney(r.amount, 4),
      accountId: r.accountId,
    })),
    cashFlowWaterfall: [
      { name: "Opening cash", amount: cf.openingCash },
      ...cf.lines
        .filter((l) => l.key !== "ops_total" && l.key !== "net_change")
        .map((l) => ({ name: l.label, amount: l.amount })),
      { name: "Closing cash", amount: cf.closingCash },
    ],
    trialBalanceTotals: {
      debit: tb.totalDebit,
      credit: tb.totalCredit,
      balanced: tb.balanced,
    },
    netIncome: pnl.netIncome,
  };
}

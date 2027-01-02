import "server-only";

import {
  DEFAULT_ACCOUNTING_POLICIES,
  DEFAULT_GOING_CONCERN,
} from "@/lib/accounting/default-policies";
import {
  fetchAccountBalances,
  statementOwnAmount,
  type AccountBalanceRow,
} from "@/lib/db/account-balances";
import { prisma } from "@/lib/db/prisma";
import type { IncomeClass } from "@/lib/generated/prisma/enums";
import { ensureStatutoryAccounts } from "@/lib/services/statutoryAccounts";
import { resolveFiscalYearStart } from "@/lib/services/reportService";
import { Decimal, formatMoney, money } from "@/lib/utils/decimal";

const STATUTORY_DP = 2;

export type ComparativeLineDto = {
  key: string;
  code: string;
  name: string;
  current: string;
  prior: string;
  isHeader: boolean;
  depth: number;
};

export type StatementIdentityDto = {
  legalName: string;
  tradingName: string;
  taxRegistrationNo: string | null;
  address: string | null;
  countryOfIncorporation: string;
  entityScope: "Individual entity";
  presentationCurrency: string;
  rounding: string;
  framework: string;
};

export type StatementOfFinancialPositionDto = {
  asOf: string;
  priorAsOf: string;
  identity: StatementIdentityDto;
  currentAssets: ComparativeLineDto[];
  nonCurrentAssets: ComparativeLineDto[];
  currentLiabilities: ComparativeLineDto[];
  nonCurrentLiabilities: ComparativeLineDto[];
  equity: ComparativeLineDto[];
  totalCurrentAssets: ComparativeAmount;
  totalNonCurrentAssets: ComparativeAmount;
  totalAssets: ComparativeAmount;
  totalCurrentLiabilities: ComparativeAmount;
  totalNonCurrentLiabilities: ComparativeAmount;
  totalLiabilities: ComparativeAmount;
  totalEquity: ComparativeAmount;
  totalLiabilitiesAndEquity: ComparativeAmount;
  balanced: boolean;
};

export type ComparativeAmount = { current: string; prior: string };

export type IncomeStatementDto = {
  from: string;
  to: string;
  priorFrom: string;
  priorTo: string;
  identity: StatementIdentityDto;
  revenue: ComparativeLineDto[];
  costOfSales: ComparativeLineDto[];
  operatingExpenses: ComparativeLineDto[];
  otherIncome: ComparativeLineDto[];
  financeCosts: ComparativeLineDto[];
  taxExpense: ComparativeLineDto[];
  totalRevenue: ComparativeAmount;
  totalCostOfSales: ComparativeAmount;
  grossProfit: ComparativeAmount;
  totalOperatingExpenses: ComparativeAmount;
  totalOtherIncome: ComparativeAmount;
  totalFinanceCosts: ComparativeAmount;
  profitBeforeTax: ComparativeAmount;
  totalTaxExpense: ComparativeAmount;
  profitForPeriod: ComparativeAmount;
};

export type EquityColumnKey = "shareCapital" | "retainedEarnings" | "drawings" | "other" | "total";

export type ChangesInEquityDto = {
  from: string;
  to: string;
  priorFrom: string;
  priorTo: string;
  identity: StatementIdentityDto;
  rows: Array<{
    key: string;
    label: string;
    shareCapital: ComparativeAmount;
    retainedEarnings: ComparativeAmount;
    drawings: ComparativeAmount;
    other: ComparativeAmount;
    total: ComparativeAmount;
  }>;
};

export type StatutoryCashFlowDto = {
  from: string;
  to: string;
  priorFrom: string;
  priorTo: string;
  identity: StatementIdentityDto;
  lines: Array<{
    key: string;
    label: string;
    section: "operating" | "investing" | "financing" | "summary";
    current: string;
    prior: string;
  }>;
  openingCash: ComparativeAmount;
  closingCash: ComparativeAmount;
  netCashChange: ComparativeAmount;
  reconciled: boolean;
};

export type NotesDto = {
  identity: StatementIdentityDto;
  natureOfOperations: string;
  basisOfPreparation: string;
  accountingPolicies: string;
  goingConcern: string;
  limitation: string;
  cash: ComparativeAmount;
  receivables: ComparativeAmount;
  payables: ComparativeAmount;
  taxPayable: ComparativeAmount;
  taxReceivable: ComparativeAmount;
};

export type FiveYearSummaryDto = {
  years: Array<{
    label: string;
    revenue: string;
    profit: string;
    totalAssets: string;
    equity: string;
  }>;
};

export type ValueAddedDto = {
  revenue: ComparativeAmount;
  boughtInCosts: ComparativeAmount;
  valueAdded: ComparativeAmount;
  employees: ComparativeAmount;
  government: ComparativeAmount;
  financeCosts: ComparativeAmount;
  retained: ComparativeAmount;
};

export type StatutoryStatementsDto = {
  identity: StatementIdentityDto;
  financialPosition: StatementOfFinancialPositionDto;
  incomeStatement: IncomeStatementDto;
  changesInEquity: ChangesInEquityDto;
  cashFlow: StatutoryCashFlowDto;
  notes: NotesDto;
  fiveYearSummary: FiveYearSummaryDto;
  valueAdded: ValueAddedDto;
};

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function toIso(date: Date): string {
  return toUtcDate(date).toISOString().slice(0, 10);
}

function dayBefore(date: Date): Date {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function daysInclusive(from: Date, to: Date): number {
  const ms = toUtcDate(to).getTime() - toUtcDate(from).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000)) + 1;
}

function fmt(value: Decimal.Value): string {
  return formatMoney(value, STATUTORY_DP);
}

function pair(current: Decimal, prior: Decimal): ComparativeAmount {
  return { current: fmt(current), prior: fmt(prior) };
}

function moneyOf(value: string): Decimal {
  return money(value);
}

async function loadIdentity(organizationId: string): Promise<StatementIdentityDto> {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });
  return {
    legalName: org.legalName?.trim() || org.name,
    tradingName: org.name,
    taxRegistrationNo: org.taxRegistrationNo,
    address: org.address,
    countryOfIncorporation: org.countryOfIncorporation,
    entityScope: "Individual entity",
    presentationCurrency: org.baseCurrency,
    rounding: `Amounts in ${org.baseCurrency}`,
    framework: "IFRS for SMEs Accounting Standard (FRCN)",
  };
}

function comparativeWindow(from: Date, to: Date): { priorFrom: Date; priorTo: Date } {
  const length = daysInclusive(from, to);
  const priorTo = dayBefore(from);
  const priorFrom = addDays(priorTo, -(length - 1));
  return { priorFrom, priorTo };
}

function leafAmount(row: AccountBalanceRow | undefined): Decimal {
  if (!row) return money(0);
  return statementOwnAmount(row);
}

function toLine(
  row: AccountBalanceRow,
  prior: AccountBalanceRow | undefined,
  amount: Decimal,
  priorAmount: Decimal,
  isHeader: boolean,
): ComparativeLineDto {
  return {
    key: row.id,
    code: row.code,
    name: row.name,
    current: fmt(amount),
    prior: fmt(priorAmount),
    isHeader,
    depth: row.depth,
  };
}

async function profitForRange(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<Decimal> {
  const rows = await fetchAccountBalances(organizationId, {
    from,
    to,
    excludeClosingEntries: true,
  });
  let revenue = money(0);
  let expenses = money(0);
  for (const row of rows) {
    const amount = statementOwnAmount(row);
    if (row.category === "REVENUE") revenue = revenue.plus(amount);
    if (row.category === "EXPENSE") expenses = expenses.plus(amount);
  }
  return revenue.minus(expenses);
}

function classifyIncome(row: AccountBalanceRow): IncomeClass | null {
  if (row.incomeClass) return row.incomeClass;
  if (row.category === "REVENUE") {
    return row.subCategory === "Other" || row.code === "4900"
      ? "OTHER_INCOME"
      : "REVENUE";
  }
  if (row.category === "EXPENSE") {
    if (row.subCategory === "COGS" || row.code.startsWith("51")) {
      return "COST_OF_SALES";
    }
    if (row.code === "5900") return "TAX_EXPENSE";
    if (row.code === "5260") return "FINANCE_COST";
    return "OPERATING_EXPENSE";
  }
  return null;
}

function pushBsLines(
  currentRows: AccountBalanceRow[],
  priorMap: Map<string, AccountBalanceRow>,
  predicate: (row: AccountBalanceRow) => boolean,
): { lines: ComparativeLineDto[]; total: Decimal; priorTotal: Decimal } {
  const lines: ComparativeLineDto[] = [];
  let total = money(0);
  let priorTotal = money(0);
  for (const row of currentRows) {
    if (!predicate(row)) continue;
    const own = statementOwnAmount(row);
    const priorOwn = leafAmount(priorMap.get(row.id));
    if (own.isZero() && priorOwn.isZero()) {
      const rolled =
        row.category === "ASSET" || row.category === "EXPENSE"
          ? row.rolledDebit.minus(row.rolledCredit)
          : row.rolledCredit.minus(row.rolledDebit);
      if (rolled.isZero()) continue;
    }
    const isHeader = own.isZero();
    const priorRow = priorMap.get(row.id);
    const priorRolled = priorRow
      ? priorRow.category === "ASSET" || priorRow.category === "EXPENSE"
        ? priorRow.rolledDebit.minus(priorRow.rolledCredit)
        : priorRow.rolledCredit.minus(priorRow.rolledDebit)
      : money(0);
    const display = isHeader
      ? row.category === "ASSET" || row.category === "EXPENSE"
        ? row.rolledDebit.minus(row.rolledCredit)
        : row.rolledCredit.minus(row.rolledDebit)
      : own;
    const priorDisplay = isHeader ? priorRolled : priorOwn;
    if (display.isZero() && priorDisplay.isZero()) continue;
    lines.push(toLine(row, priorRow, display, priorDisplay, isHeader));
    if (!own.isZero()) total = total.plus(own);
    if (!priorOwn.isZero()) priorTotal = priorTotal.plus(priorOwn);
  }
  return { lines, total, priorTotal };
}

export async function buildStatementOfFinancialPosition(
  organizationId: string,
  asOf: Date,
  priorAsOf: Date,
): Promise<StatementOfFinancialPositionDto> {
  await ensureStatutoryAccounts(organizationId);
  const identity = await loadIdentity(organizationId);
  const asOfDate = toUtcDate(asOf);
  const priorDate = toUtcDate(priorAsOf);

  const [currentRows, priorRows, fy] = await Promise.all([
    fetchAccountBalances(organizationId, { asOf: asOfDate }),
    fetchAccountBalances(organizationId, { asOf: priorDate }),
    prisma.fiscalYear.findFirst({
      where: {
        organizationId,
        startDate: { lte: asOfDate },
        endDate: { gte: asOfDate },
      },
    }),
  ]);
  const priorFy = await prisma.fiscalYear.findFirst({
    where: {
      organizationId,
      startDate: { lte: priorDate },
      endDate: { gte: priorDate },
    },
  });

  const priorMap = new Map(priorRows.map((row) => [row.id, row]));
  const fyStart = fy
    ? toUtcDate(fy.startDate)
    : await resolveFiscalYearStart(organizationId, asOfDate);
  const priorFyStart = priorFy
    ? toUtcDate(priorFy.startDate)
    : await resolveFiscalYearStart(organizationId, priorDate);

  const currentProfit = fy?.isClosed
    ? money(0)
    : await profitForRange(organizationId, fyStart, asOfDate);
  const priorProfit = priorFy?.isClosed
    ? money(0)
    : await profitForRange(organizationId, priorFyStart, priorDate);

  const currentAssets = pushBsLines(
    currentRows,
    priorMap,
    (row) => row.category === "ASSET" && row.liquidityClass !== "NON_CURRENT",
  );
  const nonCurrentAssets = pushBsLines(
    currentRows,
    priorMap,
    (row) => row.category === "ASSET" && row.liquidityClass === "NON_CURRENT",
  );
  const currentLiabilities = pushBsLines(
    currentRows,
    priorMap,
    (row) =>
      row.category === "LIABILITY" && row.liquidityClass !== "NON_CURRENT",
  );
  const nonCurrentLiabilities = pushBsLines(
    currentRows,
    priorMap,
    (row) =>
      row.category === "LIABILITY" && row.liquidityClass === "NON_CURRENT",
  );
  const equity = pushBsLines(
    currentRows,
    priorMap,
    (row) => row.category === "EQUITY",
  );

  equity.lines.push({
    key: "profit-for-period",
    code: "",
    name: "Profit for the period",
    current: fmt(currentProfit),
    prior: fmt(priorProfit),
    isHeader: false,
    depth: 1,
  });
  equity.total = equity.total.plus(currentProfit);
  equity.priorTotal = equity.priorTotal.plus(priorProfit);

  const totalAssets = currentAssets.total.plus(nonCurrentAssets.total);
  const priorAssets = currentAssets.priorTotal.plus(nonCurrentAssets.priorTotal);
  const totalLiabilities = currentLiabilities.total.plus(
    nonCurrentLiabilities.total,
  );
  const priorLiabilities = currentLiabilities.priorTotal.plus(
    nonCurrentLiabilities.priorTotal,
  );
  const totalLe = totalLiabilities.plus(equity.total);
  const priorLe = priorLiabilities.plus(equity.priorTotal);

  return {
    asOf: toIso(asOfDate),
    priorAsOf: toIso(priorDate),
    identity,
    currentAssets: currentAssets.lines,
    nonCurrentAssets: nonCurrentAssets.lines,
    currentLiabilities: currentLiabilities.lines,
    nonCurrentLiabilities: nonCurrentLiabilities.lines,
    equity: equity.lines,
    totalCurrentAssets: pair(currentAssets.total, currentAssets.priorTotal),
    totalNonCurrentAssets: pair(
      nonCurrentAssets.total,
      nonCurrentAssets.priorTotal,
    ),
    totalAssets: pair(totalAssets, priorAssets),
    totalCurrentLiabilities: pair(
      currentLiabilities.total,
      currentLiabilities.priorTotal,
    ),
    totalNonCurrentLiabilities: pair(
      nonCurrentLiabilities.total,
      nonCurrentLiabilities.priorTotal,
    ),
    totalLiabilities: pair(totalLiabilities, priorLiabilities),
    totalEquity: pair(equity.total, equity.priorTotal),
    totalLiabilitiesAndEquity: pair(totalLe, priorLe),
    balanced: totalAssets.equals(totalLe),
  };
}

function collectIncomeLines(
  currentRows: AccountBalanceRow[],
  priorMap: Map<string, AccountBalanceRow>,
  incomeClass: IncomeClass,
): { lines: ComparativeLineDto[]; total: Decimal; priorTotal: Decimal } {
  const lines: ComparativeLineDto[] = [];
  let total = money(0);
  let priorTotal = money(0);
  for (const row of currentRows) {
    if (classifyIncome(row) !== incomeClass) continue;
    const own = statementOwnAmount(row);
    const priorOwn = leafAmount(priorMap.get(row.id));
    if (own.isZero() && priorOwn.isZero()) continue;
    lines.push(toLine(row, priorMap.get(row.id), own, priorOwn, false));
    total = total.plus(own);
    priorTotal = priorTotal.plus(priorOwn);
  }
  return { lines, total, priorTotal };
}

export async function buildIncomeStatement(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<IncomeStatementDto> {
  await ensureStatutoryAccounts(organizationId);
  const identity = await loadIdentity(organizationId);
  const fromDate = toUtcDate(from);
  const toDate = toUtcDate(to);
  const { priorFrom, priorTo } = comparativeWindow(fromDate, toDate);

  const [currentRows, priorRows] = await Promise.all([
    fetchAccountBalances(organizationId, {
      from: fromDate,
      to: toDate,
      excludeClosingEntries: true,
    }),
    fetchAccountBalances(organizationId, {
      from: priorFrom,
      to: priorTo,
      excludeClosingEntries: true,
    }),
  ]);
  const priorMap = new Map(priorRows.map((row) => [row.id, row]));

  const revenue = collectIncomeLines(currentRows, priorMap, "REVENUE");
  const costOfSales = collectIncomeLines(currentRows, priorMap, "COST_OF_SALES");
  const operating = collectIncomeLines(
    currentRows,
    priorMap,
    "OPERATING_EXPENSE",
  );
  const otherIncome = collectIncomeLines(currentRows, priorMap, "OTHER_INCOME");
  const finance = collectIncomeLines(currentRows, priorMap, "FINANCE_COST");
  const tax = collectIncomeLines(currentRows, priorMap, "TAX_EXPENSE");
  const otherExp = collectIncomeLines(currentRows, priorMap, "OTHER_EXPENSE");

  const gross = revenue.total.minus(costOfSales.total);
  const priorGross = revenue.priorTotal.minus(costOfSales.priorTotal);
  const pbt = gross
    .plus(otherIncome.total)
    .minus(operating.total)
    .minus(otherExp.total)
    .minus(finance.total);
  const priorPbt = priorGross
    .plus(otherIncome.priorTotal)
    .minus(operating.priorTotal)
    .minus(otherExp.priorTotal)
    .minus(finance.priorTotal);
  const profit = pbt.minus(tax.total);
  const priorProfit = priorPbt.minus(tax.priorTotal);

  return {
    from: toIso(fromDate),
    to: toIso(toDate),
    priorFrom: toIso(priorFrom),
    priorTo: toIso(priorTo),
    identity,
    revenue: revenue.lines,
    costOfSales: costOfSales.lines,
    operatingExpenses: [...operating.lines, ...otherExp.lines],
    otherIncome: otherIncome.lines,
    financeCosts: finance.lines,
    taxExpense: tax.lines,
    totalRevenue: pair(revenue.total, revenue.priorTotal),
    totalCostOfSales: pair(costOfSales.total, costOfSales.priorTotal),
    grossProfit: pair(gross, priorGross),
    totalOperatingExpenses: pair(
      operating.total.plus(otherExp.total),
      operating.priorTotal.plus(otherExp.priorTotal),
    ),
    totalOtherIncome: pair(otherIncome.total, otherIncome.priorTotal),
    totalFinanceCosts: pair(finance.total, finance.priorTotal),
    profitBeforeTax: pair(pbt, priorPbt),
    totalTaxExpense: pair(tax.total, tax.priorTotal),
    profitForPeriod: pair(profit, priorProfit),
  };
}

function equityBucket(
  row: AccountBalanceRow,
): Exclude<EquityColumnKey, "total"> {
  if (row.code === "3200" || /retained earnings/i.test(row.name)) {
    return "retainedEarnings";
  }
  if (row.code === "3300" || /drawing/i.test(row.name)) return "drawings";
  if (row.code === "3100" || /capital|equity/i.test(row.name)) {
    return "shareCapital";
  }
  return "other";
}

function equityTotals(rows: AccountBalanceRow[]) {
  const totals = {
    shareCapital: money(0),
    retainedEarnings: money(0),
    drawings: money(0),
    other: money(0),
  };
  for (const row of rows) {
    if (row.category !== "EQUITY") continue;
    const amount = statementOwnAmount(row);
    if (amount.isZero()) continue;
    totals[equityBucket(row)] = totals[equityBucket(row)].plus(amount);
  }
  return totals;
}

function equityRow(
  key: string,
  label: string,
  current: ReturnType<typeof equityTotals> & { profit?: Decimal },
  prior: ReturnType<typeof equityTotals> & { profit?: Decimal },
  includeProfitCurrent: Decimal,
  includeProfitPrior: Decimal,
) {
  const currentTotal = current.shareCapital
    .plus(current.retainedEarnings)
    .plus(current.drawings)
    .plus(current.other)
    .plus(includeProfitCurrent);
  const priorTotal = prior.shareCapital
    .plus(prior.retainedEarnings)
    .plus(prior.drawings)
    .plus(prior.other)
    .plus(includeProfitPrior);
  return {
    key,
    label,
    shareCapital: pair(current.shareCapital, prior.shareCapital),
    retainedEarnings: pair(
      current.retainedEarnings.plus(includeProfitCurrent),
      prior.retainedEarnings.plus(includeProfitPrior),
    ),
    drawings: pair(current.drawings, prior.drawings),
    other: pair(current.other, prior.other),
    total: pair(currentTotal, priorTotal),
  };
}

export async function buildChangesInEquity(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<ChangesInEquityDto> {
  const identity = await loadIdentity(organizationId);
  const fromDate = toUtcDate(from);
  const toDate = toUtcDate(to);
  const { priorFrom, priorTo } = comparativeWindow(fromDate, toDate);

  const [openRows, closeRows, priorOpen, priorClose, fy, priorFy] =
    await Promise.all([
      fetchAccountBalances(organizationId, { asOf: dayBefore(fromDate) }),
      fetchAccountBalances(organizationId, { asOf: toDate }),
      fetchAccountBalances(organizationId, { asOf: dayBefore(priorFrom) }),
      fetchAccountBalances(organizationId, { asOf: priorTo }),
      prisma.fiscalYear.findFirst({
        where: {
          organizationId,
          startDate: { lte: toDate },
          endDate: { gte: toDate },
        },
      }),
      prisma.fiscalYear.findFirst({
        where: {
          organizationId,
          startDate: { lte: priorTo },
          endDate: { gte: priorTo },
        },
      }),
    ]);

  const opening = equityTotals(openRows);
  const closing = equityTotals(closeRows);
  const priorOpening = equityTotals(priorOpen);
  const priorClosing = equityTotals(priorClose);

  const profit = fy?.isClosed
    ? money(0)
    : await profitForRange(organizationId, fromDate, toDate);
  const priorProfit = priorFy?.isClosed
    ? money(0)
    : await profitForRange(organizationId, priorFrom, priorTo);
  const closedProfit = fy?.isClosed
    ? await profitForRange(organizationId, fromDate, toDate)
    : profit;
  const priorClosedProfit = priorFy?.isClosed
    ? await profitForRange(organizationId, priorFrom, priorTo)
    : priorProfit;

  const ownerMoves = {
    shareCapital: closing.shareCapital.minus(opening.shareCapital),
    retainedEarnings: closing.retainedEarnings
      .minus(opening.retainedEarnings)
      .minus(fy?.isClosed ? closedProfit : money(0)),
    drawings: closing.drawings.minus(opening.drawings),
    other: closing.other.minus(opening.other),
  };
  const priorOwnerMoves = {
    shareCapital: priorClosing.shareCapital.minus(priorOpening.shareCapital),
    retainedEarnings: priorClosing.retainedEarnings
      .minus(priorOpening.retainedEarnings)
      .minus(priorFy?.isClosed ? priorClosedProfit : money(0)),
    drawings: priorClosing.drawings.minus(priorOpening.drawings),
    other: priorClosing.other.minus(priorOpening.other),
  };

  const zero = {
    shareCapital: money(0),
    retainedEarnings: money(0),
    drawings: money(0),
    other: money(0),
  };

  return {
    from: toIso(fromDate),
    to: toIso(toDate),
    priorFrom: toIso(priorFrom),
    priorTo: toIso(priorTo),
    identity,
    rows: [
      equityRow("opening", "Balance at beginning of period", opening, priorOpening, money(0), money(0)),
      equityRow(
        "profit",
        "Profit for the period",
        zero,
        zero,
        fy?.isClosed ? closedProfit : profit,
        priorFy?.isClosed ? priorClosedProfit : priorProfit,
      ),
      equityRow(
        "owners",
        "Owner contributions / (drawings)",
        ownerMoves,
        priorOwnerMoves,
        money(0),
        money(0),
      ),
      equityRow(
        "closing",
        "Balance at end of period",
        closing,
        priorClosing,
        fy?.isClosed ? money(0) : profit,
        priorFy?.isClosed ? money(0) : priorProfit,
      ),
    ],
  };
}

function cashAmount(rows: AccountBalanceRow[]): Decimal {
  return rows
    .filter((row) => row.cashFlowClass === "CASH_EQUIVALENT")
    .reduce((acc, row) => acc.plus(statementOwnAmount(row)), money(0));
}

function changeFor(
  opening: AccountBalanceRow[],
  closing: AccountBalanceRow[],
  predicate: (row: AccountBalanceRow) => boolean,
): Decimal {
  const openMap = new Map(opening.map((row) => [row.id, row]));
  const ids = new Set([
    ...opening.filter(predicate).map((row) => row.id),
    ...closing.filter(predicate).map((row) => row.id),
  ]);
  let delta = money(0);
  for (const id of ids) {
    const sample = closing.find((row) => row.id === id) ?? openMap.get(id);
    if (!sample || !predicate(sample)) continue;
    delta = delta.plus(
      leafAmount(closing.find((row) => row.id === id)).minus(
        leafAmount(openMap.get(id)),
      ),
    );
  }
  return delta;
}

async function cashFlowForRange(
  organizationId: string,
  from: Date,
  to: Date,
) {
  const [income, opening, closing, periodRows] = await Promise.all([
    buildIncomeStatement(organizationId, from, to),
    fetchAccountBalances(organizationId, { asOf: dayBefore(from) }),
    fetchAccountBalances(organizationId, { asOf: to }),
    fetchAccountBalances(organizationId, {
      from,
      to,
      excludeClosingEntries: true,
    }),
  ]);

  const profit = moneyOf(income.profitForPeriod.current);
  const nonCash = periodRows
    .filter(
      (row) =>
        row.category === "EXPENSE" &&
        (row.cashFlowClass === "NON_CASH" ||
          /depreciation/i.test(row.name) ||
          row.code === "5250"),
    )
    .reduce((acc, row) => acc.plus(statementOwnAmount(row)), money(0));

  const wcAssets = changeFor(
    opening,
    closing,
    (row) =>
      row.category === "ASSET" &&
      row.cashFlowClass === "OPERATING" &&
      row.liquidityClass !== "NON_CURRENT",
  ).neg();
  const wcLiab = changeFor(
    opening,
    closing,
    (row) =>
      row.category === "LIABILITY" &&
      row.cashFlowClass === "OPERATING" &&
      row.liquidityClass !== "NON_CURRENT",
  );
  const investing = changeFor(
    opening,
    closing,
    (row) =>
      row.category === "ASSET" && row.cashFlowClass === "INVESTING",
  ).neg();
  const financingLiab = changeFor(
    opening,
    closing,
    (row) => row.category === "LIABILITY" && row.cashFlowClass === "FINANCING",
  );
  const financingEquity = changeFor(
    opening,
    closing,
    (row) =>
      row.category === "EQUITY" &&
      row.code !== "3200" &&
      !/retained earnings/i.test(row.name),
  );
  const financing = financingLiab.plus(financingEquity);
  const operating = profit.plus(nonCash).plus(wcAssets).plus(wcLiab);
  const net = operating.plus(investing).plus(financing);
  const openingCash = cashAmount(opening);
  const closingCash = cashAmount(closing);

  return {
    profit,
    nonCash,
    wcAssets,
    wcLiab,
    operating,
    investing,
    financing,
    net,
    openingCash,
    closingCash,
    reconciled: net.equals(closingCash.minus(openingCash)),
  };
}

export async function buildStatutoryCashFlow(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<StatutoryCashFlowDto> {
  const identity = await loadIdentity(organizationId);
  const fromDate = toUtcDate(from);
  const toDate = toUtcDate(to);
  const { priorFrom, priorTo } = comparativeWindow(fromDate, toDate);
  const [current, prior] = await Promise.all([
    cashFlowForRange(organizationId, fromDate, toDate),
    cashFlowForRange(organizationId, priorFrom, priorTo),
  ]);

  const line = (
    key: string,
    label: string,
    section: StatutoryCashFlowDto["lines"][number]["section"],
    currentAmt: Decimal,
    priorAmt: Decimal,
  ) => ({
    key,
    label,
    section,
    current: fmt(currentAmt),
    prior: fmt(priorAmt),
  });

  return {
    from: toIso(fromDate),
    to: toIso(toDate),
    priorFrom: toIso(priorFrom),
    priorTo: toIso(priorTo),
    identity,
    lines: [
      line("profit", "Profit for the period", "operating", current.profit, prior.profit),
      line(
        "non_cash",
        "Adjustments for non-cash items",
        "operating",
        current.nonCash,
        prior.nonCash,
      ),
      line(
        "wc_assets",
        "Decrease/(increase) in operating assets",
        "operating",
        current.wcAssets,
        prior.wcAssets,
      ),
      line(
        "wc_liab",
        "Increase/(decrease) in operating liabilities",
        "operating",
        current.wcLiab,
        prior.wcLiab,
      ),
      line(
        "ops_total",
        "Net cash from operating activities",
        "operating",
        current.operating,
        prior.operating,
      ),
      line(
        "investing",
        "Net cash from investing activities",
        "investing",
        current.investing,
        prior.investing,
      ),
      line(
        "financing",
        "Net cash from financing activities",
        "financing",
        current.financing,
        prior.financing,
      ),
      line(
        "net_change",
        "Net increase/(decrease) in cash and cash equivalents",
        "summary",
        current.net,
        prior.net,
      ),
      line(
        "opening_cash",
        "Cash and cash equivalents at beginning of period",
        "summary",
        current.openingCash,
        prior.openingCash,
      ),
      line(
        "closing_cash",
        "Cash and cash equivalents at end of period",
        "summary",
        current.closingCash,
        prior.closingCash,
      ),
    ],
    openingCash: pair(current.openingCash, prior.openingCash),
    closingCash: pair(current.closingCash, prior.closingCash),
    netCashChange: pair(current.net, prior.net),
    reconciled: current.reconciled,
  };
}

function sumBy(
  rows: AccountBalanceRow[],
  predicate: (row: AccountBalanceRow) => boolean,
): Decimal {
  return rows
    .filter(predicate)
    .reduce((acc, row) => acc.plus(statementOwnAmount(row)), money(0));
}

export async function buildNotes(
  organizationId: string,
  asOf: Date,
  priorAsOf: Date,
): Promise<NotesDto> {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });
  const identity = await loadIdentity(organizationId);
  const [current, prior] = await Promise.all([
    fetchAccountBalances(organizationId, { asOf: toUtcDate(asOf) }),
    fetchAccountBalances(organizationId, { asOf: toUtcDate(priorAsOf) }),
  ]);

  return {
    identity,
    natureOfOperations:
      org.natureOfOperations?.trim() ||
      "The entity is domiciled in Nigeria and prepares general purpose financial statements for an individual entity.",
    basisOfPreparation: `These financial statements are prepared on a going-concern basis in accordance with the ${identity.framework}. The presentation currency is ${identity.presentationCurrency}. ${identity.rounding}.`,
    accountingPolicies:
      org.accountingPolicies?.trim() || DEFAULT_ACCOUNTING_POLICIES,
    goingConcern: org.goingConcernNote?.trim() || DEFAULT_GOING_CONCERN,
    limitation:
      "Inventory quantities, a PPE register with depreciation runs, leases, foreign currency, and deferred tax are recorded by journal until dedicated modules exist. See the accounting policies note.",
    cash: pair(
      sumBy(current, (row) => row.cashFlowClass === "CASH_EQUIVALENT"),
      sumBy(prior, (row) => row.cashFlowClass === "CASH_EQUIVALENT"),
    ),
    receivables: pair(
      sumBy(
        current,
        (row) =>
          row.category === "ASSET" &&
          (row.subCategory === "Receivables" || row.code === "1200"),
      ),
      sumBy(
        prior,
        (row) =>
          row.category === "ASSET" &&
          (row.subCategory === "Receivables" || row.code === "1200"),
      ),
    ),
    payables: pair(
      sumBy(
        current,
        (row) =>
          row.category === "LIABILITY" &&
          (row.subCategory === "Payables" || row.code === "2100"),
      ),
      sumBy(
        prior,
        (row) =>
          row.category === "LIABILITY" &&
          (row.subCategory === "Payables" || row.code === "2100"),
      ),
    ),
    taxPayable: pair(
      sumBy(
        current,
        (row) => row.category === "LIABILITY" && row.subCategory === "Tax",
      ),
      sumBy(
        prior,
        (row) => row.category === "LIABILITY" && row.subCategory === "Tax",
      ),
    ),
    taxReceivable: pair(
      sumBy(
        current,
        (row) => row.category === "ASSET" && row.subCategory === "Tax",
      ),
      sumBy(
        prior,
        (row) => row.category === "ASSET" && row.subCategory === "Tax",
      ),
    ),
  };
}

export async function buildFiveYearSummary(
  organizationId: string,
  asOf: Date,
): Promise<FiveYearSummaryDto> {
  const years = await prisma.fiscalYear.findMany({
    where: { organizationId, startDate: { lte: toUtcDate(asOf) } },
    orderBy: { startDate: "desc" },
    take: 5,
  });
  const out: FiveYearSummaryDto["years"] = [];
  for (const fy of years.reverse()) {
    const end = toUtcDate(fy.endDate) > toUtcDate(asOf) ? toUtcDate(asOf) : toUtcDate(fy.endDate);
    const income = await buildIncomeStatement(
      organizationId,
      toUtcDate(fy.startDate),
      end,
    );
    const sofp = await buildStatementOfFinancialPosition(
      organizationId,
      end,
      dayBefore(toUtcDate(fy.startDate)),
    );
    out.push({
      label: fy.name,
      revenue: income.totalRevenue.current,
      profit: income.profitForPeriod.current,
      totalAssets: sofp.totalAssets.current,
      equity: sofp.totalEquity.current,
    });
  }
  return { years: out };
}

export async function buildValueAdded(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<ValueAddedDto> {
  const income = await buildIncomeStatement(organizationId, from, to);
  const { priorFrom, priorTo } = comparativeWindow(toUtcDate(from), toUtcDate(to));
  const [currentRows, priorRows] = await Promise.all([
    fetchAccountBalances(organizationId, {
      from: toUtcDate(from),
      to: toUtcDate(to),
      excludeClosingEntries: true,
    }),
    fetchAccountBalances(organizationId, {
      from: priorFrom,
      to: priorTo,
      excludeClosingEntries: true,
    }),
  ]);
  const wages = (rows: AccountBalanceRow[]) =>
    rows
      .filter(
        (row) =>
          row.category === "EXPENSE" &&
          (/salar|wage|payroll/i.test(row.name) || row.code === "5210"),
      )
      .reduce((acc, row) => acc.plus(statementOwnAmount(row)), money(0));

  const revenue = moneyOf(income.totalRevenue.current).plus(
    moneyOf(income.totalOtherIncome.current),
  );
  const priorRevenue = moneyOf(income.totalRevenue.prior).plus(
    moneyOf(income.totalOtherIncome.prior),
  );
  const bought = moneyOf(income.totalCostOfSales.current).plus(
    moneyOf(income.totalOperatingExpenses.current).minus(wages(currentRows)),
  );
  const priorBought = moneyOf(income.totalCostOfSales.prior).plus(
    moneyOf(income.totalOperatingExpenses.prior).minus(wages(priorRows)),
  );
  const valueAdded = revenue.minus(bought);
  const priorValueAdded = priorRevenue.minus(priorBought);
  const employees = wages(currentRows);
  const priorEmployees = wages(priorRows);
  const government = moneyOf(income.totalTaxExpense.current);
  const priorGovernment = moneyOf(income.totalTaxExpense.prior);
  const finance = moneyOf(income.totalFinanceCosts.current);
  const priorFinance = moneyOf(income.totalFinanceCosts.prior);
  const retained = valueAdded.minus(employees).minus(government).minus(finance);
  const priorRetained = priorValueAdded
    .minus(priorEmployees)
    .minus(priorGovernment)
    .minus(priorFinance);

  return {
    revenue: pair(revenue, priorRevenue),
    boughtInCosts: pair(bought, priorBought),
    valueAdded: pair(valueAdded, priorValueAdded),
    employees: pair(employees, priorEmployees),
    government: pair(government, priorGovernment),
    financeCosts: pair(finance, priorFinance),
    retained: pair(retained, priorRetained),
  };
}

export async function buildStatutoryStatements(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<StatutoryStatementsDto> {
  const fromDate = toUtcDate(from);
  const toDate = toUtcDate(to);
  const priorAsOf = dayBefore(fromDate);
  const [
    identity,
    financialPosition,
    incomeStatement,
    changesInEquity,
    cashFlow,
    notes,
    fiveYearSummary,
    valueAdded,
  ] = await Promise.all([
    loadIdentity(organizationId),
    buildStatementOfFinancialPosition(organizationId, toDate, priorAsOf),
    buildIncomeStatement(organizationId, fromDate, toDate),
    buildChangesInEquity(organizationId, fromDate, toDate),
    buildStatutoryCashFlow(organizationId, fromDate, toDate),
    buildNotes(organizationId, toDate, priorAsOf),
    buildFiveYearSummary(organizationId, toDate),
    buildValueAdded(organizationId, fromDate, toDate),
  ]);

  return {
    identity,
    financialPosition,
    incomeStatement,
    changesInEquity,
    cashFlow,
    notes,
    fiveYearSummary,
    valueAdded,
  };
}

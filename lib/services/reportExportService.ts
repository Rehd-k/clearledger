import "server-only";

import ExcelJS from "exceljs";

import type { AgingReportDto } from "@/lib/services/agingService";
import type {
  BalanceSheetDto,
  CashFlowDto,
  ProfitAndLossDto,
  TrialBalanceDto,
} from "@/lib/services/reportService";
import type {
  ComparativeLineDto,
  StatutoryStatementsDto,
} from "@/lib/services/statutoryReportService";

export type ReportPackData = {
  orgName: string;
  currency: string;
  from: string;
  to: string;
  trialBalance: TrialBalanceDto;
  profitAndLoss: ProfitAndLossDto;
  balanceSheet: BalanceSheetDto;
  cashFlow: CashFlowDto;
  arAging: AgingReportDto;
  apAging: AgingReportDto;
  statutory: StatutoryStatementsDto;
};

function comparativeRows(
  section: string,
  lines: ComparativeLineDto[],
): Array<Array<string | number>> {
  return lines.map((line) => [
    section,
    line.code,
    line.name,
    line.current,
    line.prior,
  ]);
}

function addSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: string[],
  rows: Array<Array<string | number>>,
) {
  const sheet = workbook.addWorksheet(name.slice(0, 31));
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(row);
  }
  sheet.columns.forEach((col) => {
    col.width = 18;
  });
}

export async function buildReportsWorkbook(
  pack: ReportPackData,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ClearLedger";
  workbook.created = new Date();

  addSheet(
    workbook,
    "Trial Balance",
    ["Code", "Name", "Category", "Debit", "Credit"],
    [
      ...pack.trialBalance.lines.map((l) => [
        l.code,
        l.name,
        l.category,
        l.debit,
        l.credit,
      ]),
      ["", "TOTAL", "", pack.trialBalance.totalDebit, pack.trialBalance.totalCredit],
    ],
  );

  const identity = pack.statutory.identity;
  addSheet(
    workbook,
    "Cover",
    ["Field", "Value"],
    [
      ["Legal name", identity.legalName],
      ["Trading name", identity.tradingName],
      ["Entity", identity.entityScope],
      ["Framework", identity.framework],
      ["Currency", identity.presentationCurrency],
      ["Period from", pack.from],
      ["Period to", pack.to],
      ["TIN", identity.taxRegistrationNo ?? ""],
      ["Country", identity.countryOfIncorporation],
    ],
  );

  const sofp = pack.statutory.financialPosition;
  addSheet(
    workbook,
    "Financial Position",
    ["Section", "Code", "Name", sofp.asOf, sofp.priorAsOf],
    [
      ...comparativeRows("Current assets", sofp.currentAssets),
      ["Current assets", "", "Total current assets", sofp.totalCurrentAssets.current, sofp.totalCurrentAssets.prior],
      ...comparativeRows("Non-current assets", sofp.nonCurrentAssets),
      ["Non-current assets", "", "Total non-current assets", sofp.totalNonCurrentAssets.current, sofp.totalNonCurrentAssets.prior],
      ["", "", "Total assets", sofp.totalAssets.current, sofp.totalAssets.prior],
      ...comparativeRows("Current liabilities", sofp.currentLiabilities),
      ["Current liabilities", "", "Total current liabilities", sofp.totalCurrentLiabilities.current, sofp.totalCurrentLiabilities.prior],
      ...comparativeRows("Non-current liabilities", sofp.nonCurrentLiabilities),
      ["Non-current liabilities", "", "Total non-current liabilities", sofp.totalNonCurrentLiabilities.current, sofp.totalNonCurrentLiabilities.prior],
      ...comparativeRows("Equity", sofp.equity),
      ["Equity", "", "Total equity", sofp.totalEquity.current, sofp.totalEquity.prior],
      ["", "", "Total liabilities and equity", sofp.totalLiabilitiesAndEquity.current, sofp.totalLiabilitiesAndEquity.prior],
    ],
  );

  const income = pack.statutory.incomeStatement;
  addSheet(
    workbook,
    "Income Statement",
    ["Section", "Code", "Name", `${income.from} to ${income.to}`, `${income.priorFrom} to ${income.priorTo}`],
    [
      ...comparativeRows("Revenue", income.revenue),
      ["Revenue", "", "Total revenue", income.totalRevenue.current, income.totalRevenue.prior],
      ...comparativeRows("Cost of sales", income.costOfSales),
      ["Cost of sales", "", "Gross profit", income.grossProfit.current, income.grossProfit.prior],
      ...comparativeRows("Operating expenses", income.operatingExpenses),
      ...comparativeRows("Other income", income.otherIncome),
      ...comparativeRows("Finance costs", income.financeCosts),
      ["", "", "Profit before tax", income.profitBeforeTax.current, income.profitBeforeTax.prior],
      ...comparativeRows("Income tax", income.taxExpense),
      ["", "", "Profit for the period", income.profitForPeriod.current, income.profitForPeriod.prior],
    ],
  );

  addSheet(
    workbook,
    "Changes in Equity",
    ["Line", "Share capital", "Retained earnings", "Drawings", "Other", "Total"],
    pack.statutory.changesInEquity.rows.map((row) => [
      row.label,
      row.shareCapital.current,
      row.retainedEarnings.current,
      row.drawings.current,
      row.other.current,
      row.total.current,
    ]),
  );

  addSheet(
    workbook,
    "Cash Flows",
    ["Section", "Line", pack.statutory.cashFlow.to, pack.statutory.cashFlow.priorTo],
    pack.statutory.cashFlow.lines.map((line) => [
      line.section,
      line.label,
      line.current,
      line.prior,
    ]),
  );

  const notes = pack.statutory.notes;
  addSheet(
    workbook,
    "Notes",
    ["Note", "Detail"],
    [
      ["Basis of preparation", notes.basisOfPreparation],
      ["Nature of operations", notes.natureOfOperations],
      ["Accounting policies", notes.accountingPolicies],
      ["Going concern", notes.goingConcern],
      ["Measurement modules", notes.limitation],
      ["Cash and cash equivalents", `${notes.cash.current} / prior ${notes.cash.prior}`],
      ["Trade receivables", `${notes.receivables.current} / prior ${notes.receivables.prior}`],
      ["Trade payables", `${notes.payables.current} / prior ${notes.payables.prior}`],
    ],
  );

  addSheet(
    workbook,
    "Five-year summary",
    ["Year", "Revenue", "Profit", "Total assets", "Equity"],
    pack.statutory.fiveYearSummary.years.map((year) => [
      year.label,
      year.revenue,
      year.profit,
      year.totalAssets,
      year.equity,
    ]),
  );

  addSheet(
    workbook,
    "Value added",
    ["Line", pack.to, "Prior"],
    [
      ["Revenue", pack.statutory.valueAdded.revenue.current, pack.statutory.valueAdded.revenue.prior],
      ["Bought-in costs", pack.statutory.valueAdded.boughtInCosts.current, pack.statutory.valueAdded.boughtInCosts.prior],
      ["Value added", pack.statutory.valueAdded.valueAdded.current, pack.statutory.valueAdded.valueAdded.prior],
      ["Employees", pack.statutory.valueAdded.employees.current, pack.statutory.valueAdded.employees.prior],
      ["Government", pack.statutory.valueAdded.government.current, pack.statutory.valueAdded.government.prior],
      ["Finance costs", pack.statutory.valueAdded.financeCosts.current, pack.statutory.valueAdded.financeCosts.prior],
      ["Retained", pack.statutory.valueAdded.retained.current, pack.statutory.valueAdded.retained.prior],
    ],
  );

  addSheet(
    workbook,
    "Profit and Loss",
    ["Section", "Code", "Name", "Amount"],
    [
      ...pack.profitAndLoss.revenue.map((l) => [
        "Revenue",
        l.code,
        l.name,
        l.amount,
      ]),
      ["Revenue", "", "Total Revenue", pack.profitAndLoss.totalRevenue],
      ...pack.profitAndLoss.expenses.map((l) => [
        "Expense",
        l.code,
        l.name,
        l.amount,
      ]),
      ["Expense", "", "Total Expenses", pack.profitAndLoss.totalExpenses],
      ["", "", "Net Income", pack.profitAndLoss.netIncome],
    ],
  );

  addSheet(
    workbook,
    "Balance Sheet",
    ["Section", "Code", "Name", "Amount"],
    [
      ...pack.balanceSheet.assets.map((l) => ["Asset", l.code, l.name, l.amount]),
      ["Asset", "", "Total Assets", pack.balanceSheet.totalAssets],
      ...pack.balanceSheet.liabilities.map((l) => [
        "Liability",
        l.code,
        l.name,
        l.amount,
      ]),
      [
        "Liability",
        "",
        "Total Liabilities",
        pack.balanceSheet.totalLiabilities,
      ],
      ...pack.balanceSheet.equity.map((l) => [
        "Equity",
        l.code,
        l.name,
        l.amount,
      ]),
      ["Equity", "", "Total Equity", pack.balanceSheet.totalEquity],
      [
        "",
        "",
        "Liabilities + Equity",
        pack.balanceSheet.liabilitiesAndEquity,
      ],
    ],
  );

  addSheet(
    workbook,
    "Cash Flow",
    ["Section", "Label", "Amount"],
    pack.cashFlow.lines.map((l) => [l.section, l.label, l.amount]),
  );

  addSheet(
    workbook,
    "AR Aging",
    [
      "Document",
      "Contact",
      "Due",
      "Days",
      "Bucket",
      "Balance",
    ],
    [
      ...pack.arAging.rows.map((r) => [
        r.documentNumber,
        `${r.contactCode} ${r.contactName}`,
        r.dueDate,
        r.daysOutstanding,
        r.bucket,
        r.balanceDue,
      ]),
      ["", "", "", "", "TOTAL", pack.arAging.total],
    ],
  );

  addSheet(
    workbook,
    "AP Aging",
    [
      "Document",
      "Contact",
      "Due",
      "Days",
      "Bucket",
      "Balance",
    ],
    [
      ...pack.apAging.rows.map((r) => [
        r.documentNumber,
        `${r.contactCode} ${r.contactName}`,
        r.dueDate,
        r.daysOutstanding,
        r.bucket,
        r.balanceDue,
      ]),
      ["", "", "", "", "TOTAL", pack.apAging.total],
    ],
  );

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

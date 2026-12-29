import "server-only";

import ExcelJS from "exceljs";

import type { AgingReportDto } from "@/lib/services/agingService";
import type {
  BalanceSheetDto,
  CashFlowDto,
  ProfitAndLossDto,
  TrialBalanceDto,
} from "@/lib/services/reportService";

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
};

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

import type {
  AccountCategory,
  NormalBalance,
} from "@/lib/generated/prisma/enums";

export const COA_TEMPLATE_IDS = [
  "STANDARD_SME",
  "SERVICE_BUSINESS",
  "RETAIL_TRADING",
] as const;

export type CoaTemplateId = (typeof COA_TEMPLATE_IDS)[number];

export type CoaTemplateNode = {
  code: string;
  name: string;
  category: AccountCategory;
  subCategory?: string;
  normalBalance: NormalBalance;
  isSystemAccount?: boolean;
  allowDirectPosting?: boolean;
  description?: string;
  children?: CoaTemplateNode[];
};

export type CoaTemplate = {
  id: CoaTemplateId;
  name: string;
  description: string;
  roots: CoaTemplateNode[];
};

const normalFor = (category: AccountCategory): NormalBalance =>
  category === "ASSET" || category === "EXPENSE" ? "DEBIT" : "CREDIT";

function head(
  code: string,
  name: string,
  category: AccountCategory,
  children: CoaTemplateNode[],
  opts?: Partial<CoaTemplateNode>,
): CoaTemplateNode {
  return {
    code,
    name,
    category,
    normalBalance: normalFor(category),
    allowDirectPosting: false,
    children,
    ...opts,
  };
}

function leaf(
  code: string,
  name: string,
  category: AccountCategory,
  opts?: Partial<CoaTemplateNode>,
): CoaTemplateNode {
  return {
    code,
    name,
    category,
    normalBalance: normalFor(category),
    allowDirectPosting: opts?.allowDirectPosting ?? true,
    isSystemAccount: opts?.isSystemAccount ?? false,
    subCategory: opts?.subCategory,
    description: opts?.description,
  };
}

/** Shared system control accounts required by later stages. */
function systemControls(): {
  undepositedFunds: CoaTemplateNode;
  accountsReceivable: CoaTemplateNode;
  taxReceivable: CoaTemplateNode;
  accountsPayable: CoaTemplateNode;
  taxPayable: CoaTemplateNode;
  retainedEarnings: CoaTemplateNode;
  netSalariesPayable: CoaTemplateNode;
  pensionPayable: CoaTemplateNode;
} {
  return {
    undepositedFunds: leaf("1110", "Undeposited Funds", "ASSET", {
      isSystemAccount: true,
      subCategory: "Cash",
      description: "System clearing account for undeposited receipts.",
    }),
    accountsReceivable: leaf("1200", "Accounts Receivable", "ASSET", {
      isSystemAccount: true,
      allowDirectPosting: false,
      subCategory: "Receivables",
      description: "System AR control account.",
    }),
    taxReceivable: leaf("1210", "Tax Receivable", "ASSET", {
      isSystemAccount: true,
      subCategory: "Tax",
      description: "System input-tax / VAT receivable control account.",
    }),
    accountsPayable: leaf("2100", "Accounts Payable", "LIABILITY", {
      isSystemAccount: true,
      allowDirectPosting: false,
      subCategory: "Payables",
      description: "System AP control account.",
    }),
    taxPayable: leaf("2200", "Tax Payable", "LIABILITY", {
      isSystemAccount: true,
      subCategory: "Tax",
      description: "System tax payable control account.",
    }),
    retainedEarnings: leaf("3200", "Retained Earnings", "EQUITY", {
      isSystemAccount: true,
      allowDirectPosting: false,
      subCategory: "Equity",
      description: "System retained earnings — year-end close target.",
    }),
    netSalariesPayable: leaf("2400", "Net Salaries Payable", "LIABILITY", {
      isSystemAccount: true,
      allowDirectPosting: false,
      subCategory: "Payroll",
      description: "System payroll net pay clearing.",
    }),
    pensionPayable: leaf("2410", "Pension Payable", "LIABILITY", {
      isSystemAccount: true,
      subCategory: "Payroll",
      description: "System pension/statutory clearing.",
    }),
  };
}

const STANDARD_SME: CoaTemplate = {
  id: "STANDARD_SME",
  name: "Standard SME",
  description: "General small/medium enterprise chart with cash, AR/AP, inventory, and P&L.",
  roots: (() => {
    const sys = systemControls();
    return [
      head("1000", "Assets", "ASSET", [
        head(
          "1100",
          "Current Assets",
          "ASSET",
          [
            head(
              "1105",
              "Cash and Bank",
              "ASSET",
              [
                leaf("1101", "Cash on Hand", "ASSET", { subCategory: "Cash" }),
                leaf("1102", "Operating Bank Account", "ASSET", {
                  subCategory: "Cash",
                }),
                sys.undepositedFunds,
              ],
              { subCategory: "Cash" },
            ),
            sys.accountsReceivable,
            sys.taxReceivable,
            leaf("1300", "Inventory", "ASSET", { subCategory: "Inventory" }),
            leaf("1400", "Prepaid Expenses", "ASSET", {
              subCategory: "Prepayments",
            }),
          ],
          { subCategory: "Current" },
        ),
        head(
          "1500",
          "Non-Current Assets",
          "ASSET",
          [
            leaf("1510", "Property, Plant & Equipment", "ASSET", {
              subCategory: "Fixed Assets",
            }),
            leaf("1520", "Accumulated Depreciation", "ASSET", {
              subCategory: "Fixed Assets",
              normalBalance: "CREDIT",
            }),
          ],
          { subCategory: "Non-Current" },
        ),
      ]),
      head("2000", "Liabilities", "LIABILITY", [
        head(
          "2005",
          "Current Liabilities",
          "LIABILITY",
          [
            sys.accountsPayable,
            sys.taxPayable,
            leaf("2300", "Accrued Expenses", "LIABILITY"),
            sys.netSalariesPayable,
            sys.pensionPayable,
          ],
          { subCategory: "Current" },
        ),
        leaf("2500", "Long-Term Loans", "LIABILITY", {
          subCategory: "Non-Current",
        }),
      ]),
      head("3000", "Equity", "EQUITY", [
        leaf("3100", "Owner's Equity / Share Capital", "EQUITY"),
        sys.retainedEarnings,
        leaf("3300", "Owner Drawings", "EQUITY", { normalBalance: "DEBIT" }),
      ]),
      head("4000", "Revenue", "REVENUE", [
        leaf("4100", "Sales Revenue", "REVENUE", { subCategory: "Operating" }),
        leaf("4200", "Service Revenue", "REVENUE", { subCategory: "Operating" }),
        leaf("4900", "Other Income", "REVENUE", { subCategory: "Other" }),
      ]),
      head("5000", "Expenses", "EXPENSE", [
        leaf("5100", "Cost of Goods Sold", "EXPENSE", { subCategory: "COGS" }),
        head(
          "5200",
          "Operating Expenses",
          "EXPENSE",
          [
            leaf("5210", "Salaries & Wages", "EXPENSE"),
            leaf("5220", "Rent Expense", "EXPENSE"),
            leaf("5230", "Utilities", "EXPENSE"),
            leaf("5240", "Office Supplies", "EXPENSE"),
            leaf("5250", "Depreciation Expense", "EXPENSE"),
          ],
          { subCategory: "Operating" },
        ),
      ]),
    ];
  })(),
};

const SERVICE_BUSINESS: CoaTemplate = {
  id: "SERVICE_BUSINESS",
  name: "Service Business",
  description: "Service-oriented CoA — no inventory; emphasis on billable revenue and payroll.",
  roots: (() => {
    const sys = systemControls();
    return [
      head("1000", "Assets", "ASSET", [
        head("1100", "Current Assets", "ASSET", [
          head("1105", "Cash and Bank", "ASSET", [
            leaf("1101", "Cash on Hand", "ASSET", { subCategory: "Cash" }),
            leaf("1102", "Operating Bank Account", "ASSET", {
              subCategory: "Cash",
            }),
            sys.undepositedFunds,
          ]),
          sys.accountsReceivable,
          sys.taxReceivable,
          leaf("1400", "Prepaid Expenses", "ASSET"),
          leaf("1450", "Work in Progress", "ASSET", {
            subCategory: "Services",
          }),
        ]),
        head("1500", "Non-Current Assets", "ASSET", [
          leaf("1510", "Furniture & Equipment", "ASSET"),
          leaf("1520", "Accumulated Depreciation", "ASSET", {
            normalBalance: "CREDIT",
          }),
        ]),
      ]),
      head("2000", "Liabilities", "LIABILITY", [
        sys.accountsPayable,
        sys.taxPayable,
        sys.netSalariesPayable,
        sys.pensionPayable,
      ]),
      head("3000", "Equity", "EQUITY", [
        leaf("3100", "Owner's Equity", "EQUITY"),
        sys.retainedEarnings,
      ]),
      head("4000", "Revenue", "REVENUE", [
        leaf("4100", "Professional Fees", "REVENUE"),
        leaf("4200", "Retainer Income", "REVENUE"),
        leaf("4900", "Other Income", "REVENUE"),
      ]),
      head("5000", "Expenses", "EXPENSE", [
        leaf("5100", "Direct Labour / Contractors", "EXPENSE"),
        head("5200", "Operating Expenses", "EXPENSE", [
          leaf("5210", "Salaries & Wages", "EXPENSE"),
          leaf("5220", "Rent Expense", "EXPENSE"),
          leaf("5230", "Software & Subscriptions", "EXPENSE"),
          leaf("5240", "Travel & Entertainment", "EXPENSE"),
          leaf("5250", "Professional Development", "EXPENSE"),
        ]),
      ]),
    ];
  })(),
};

const RETAIL_TRADING: CoaTemplate = {
  id: "RETAIL_TRADING",
  name: "Retail / Trading",
  description: "Trading business CoA with inventory, COGS, and sales discounts.",
  roots: (() => {
    const sys = systemControls();
    return [
      head("1000", "Assets", "ASSET", [
        head("1100", "Current Assets", "ASSET", [
          head("1105", "Cash and Bank", "ASSET", [
            leaf("1101", "Petty Cash", "ASSET"),
            leaf("1102", "Operating Bank Account", "ASSET"),
            leaf("1103", "Merchant Settlement Account", "ASSET"),
            sys.undepositedFunds,
          ]),
          sys.accountsReceivable,
          sys.taxReceivable,
          head("1300", "Inventory", "ASSET", [
            leaf("1310", "Merchandise Inventory", "ASSET"),
            leaf("1320", "Goods in Transit", "ASSET"),
          ]),
        ]),
        head("1500", "Non-Current Assets", "ASSET", [
          leaf("1510", "Store Fixtures", "ASSET"),
          leaf("1520", "Accumulated Depreciation", "ASSET", {
            normalBalance: "CREDIT",
          }),
        ]),
      ]),
      head("2000", "Liabilities", "LIABILITY", [
        sys.accountsPayable,
        sys.taxPayable,
        leaf("2300", "Customer Deposits", "LIABILITY"),
        sys.netSalariesPayable,
        sys.pensionPayable,
        leaf("2500", "Bank Loan", "LIABILITY"),
      ]),
      head("3000", "Equity", "EQUITY", [
        leaf("3100", "Owner's Equity", "EQUITY"),
        sys.retainedEarnings,
      ]),
      head("4000", "Revenue", "REVENUE", [
        leaf("4100", "Product Sales", "REVENUE"),
        leaf("4150", "Sales Returns & Allowances", "REVENUE", {
          normalBalance: "DEBIT",
        }),
        leaf("4160", "Sales Discounts", "REVENUE", { normalBalance: "DEBIT" }),
        leaf("4900", "Other Income", "REVENUE"),
      ]),
      head("5000", "Expenses", "EXPENSE", [
        head("5100", "Cost of Goods Sold", "EXPENSE", [
          leaf("5110", "Purchases", "EXPENSE"),
          leaf("5120", "Freight In", "EXPENSE"),
          leaf("5130", "Inventory Adjustments", "EXPENSE"),
        ]),
        head("5200", "Operating Expenses", "EXPENSE", [
          leaf("5210", "Salaries & Wages", "EXPENSE"),
          leaf("5220", "Store Rent", "EXPENSE"),
          leaf("5230", "Utilities", "EXPENSE"),
          leaf("5240", "Marketing & Advertising", "EXPENSE"),
          leaf("5250", "Merchant Fees", "EXPENSE"),
        ]),
      ]),
    ];
  })(),
};

export const COA_TEMPLATES: Record<CoaTemplateId, CoaTemplate> = {
  STANDARD_SME,
  SERVICE_BUSINESS,
  RETAIL_TRADING,
};

export function listCoaTemplates(): CoaTemplate[] {
  return COA_TEMPLATE_IDS.map((id) => COA_TEMPLATES[id]);
}

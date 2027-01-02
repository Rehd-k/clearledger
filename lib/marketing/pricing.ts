export type BillingCycle = "monthly" | "annual";

export type PricingPlan = {
  id: string;
  name: string;
  audience: string;
  monthly: number | null;
  annualMonthly: number | null;
  featured?: boolean;
  cta: string;
  features: string[];
};

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "starter",
    name: "Starter",
    audience: "Micro businesses, traders, and practices just opening the books.",
    monthly: 50_000,
    annualMonthly: 40_000,
    cta: "Start with Starter",
    features: [
      "One organization workspace",
      "Chart of accounts and double-entry journals",
      "Sales invoices, receipts, and credit notes",
      "Bank statement import and reconciliation",
      "Trial balance and basic statements",
      "Command palette search",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    audience: "Growing SMEs that need monthly financials and a small payroll.",
    monthly: 150_000,
    annualMonthly: 120_000,
    featured: true,
    cta: "Start with Growth",
    features: [
      "Everything in Starter",
      "Purchases, bills, and supplier payments",
      "Payroll runs and payslips",
      "VAT and WHT postings on the ledger",
      "Management accounts and aging reports",
      "Canvas and table views on the same ledger",
    ],
  },
  {
    id: "professional",
    name: "Professional",
    audience: "Limited companies that close periods and export a full pack.",
    monthly: 250_000,
    annualMonthly: 200_000,
    cta: "Start with Professional",
    features: [
      "Everything in Growth",
      "Period lock and year-end close",
      "Comparative statutory statements",
      "PDF and Excel report packs",
      "Role permissions and the audit log",
      "Organisation backup export",
    ],
  },
  {
    id: "firm",
    name: "Firm",
    audience: "Accounting firms and groups running more than one set of books.",
    monthly: null,
    annualMonthly: null,
    cta: "Start a practice workspace",
    features: [
      "Everything in Professional",
      "A workspace for each client organization",
      "Team roles and auditor access",
      "Opening-balance setup",
      "Payroll for a larger staff list",
      "JSON and CSV backup export",
    ],
  },
];

export const MARKET_ADDONS = [
  {
    name: "Catch-up bookkeeping",
    price: "From ₦80,000",
    detail: "Bring unsorted months onto the ledger before the next close.",
  },
  {
    name: "Annual statements pack",
    price: "From ₦150,000",
    detail: "Year-end financial statements for a small company, ready to review.",
  },
  {
    name: "Payroll setup",
    price: "From ₦45,000",
    detail: "Staff records, pay components, and the first pay run.",
  },
  {
    name: "Extra bank reconciliation",
    price: "₦10,000 / month",
    detail: "Keep another operating account matched to the ledger each month.",
  },
] as const;

export function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG")}`;
}

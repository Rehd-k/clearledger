import type {
  AccountCategory,
  CashFlowClass,
  IncomeClass,
  LiquidityClass,
} from "@/lib/generated/prisma/enums";

export type AccountClassification = {
  liquidityClass: LiquidityClass;
  cashFlowClass: CashFlowClass;
  incomeClass: IncomeClass | null;
};

export function defaultClassification(input: {
  category: AccountCategory;
  subCategory?: string | null;
  name?: string | null;
  code?: string | null;
}): AccountClassification {
  const sub = (input.subCategory ?? "").toLowerCase();
  const name = (input.name ?? "").toLowerCase();
  const code = input.code ?? "";

  let liquidityClass: LiquidityClass = "NOT_APPLICABLE";
  if (input.category === "ASSET" || input.category === "LIABILITY") {
    if (
      sub === "non-current" ||
      sub === "fixed assets" ||
      code === "1500" ||
      code === "1510" ||
      code === "1520" ||
      code === "2500" ||
      name.includes("long-term") ||
      name.includes("long term")
    ) {
      liquidityClass = "NON_CURRENT";
    } else {
      liquidityClass = "CURRENT";
    }
  }

  let cashFlowClass: CashFlowClass = "OPERATING";
  if (
    input.category === "ASSET" &&
    (sub === "cash" ||
      ["1101", "1102", "1103", "1110"].includes(code) ||
      name.includes("cash") ||
      name.includes("bank"))
  ) {
    cashFlowClass = "CASH_EQUIVALENT";
  } else if (
    code === "1520" ||
    name.includes("accumulated depreciation")
  ) {
    cashFlowClass = "NON_CASH";
  } else if (
    input.category === "ASSET" &&
    (sub === "fixed assets" ||
      sub === "non-current" ||
      ["1500", "1510"].includes(code))
  ) {
    cashFlowClass = "INVESTING";
  } else if (
    input.category === "LIABILITY" &&
    (sub === "non-current" || code === "2500" || name.includes("loan"))
  ) {
    cashFlowClass = "FINANCING";
  } else if (input.category === "EQUITY") {
    cashFlowClass = "FINANCING";
  }

  let incomeClass: IncomeClass | null = null;
  if (input.category === "REVENUE") {
    incomeClass =
      sub === "other" || code === "4900" ? "OTHER_INCOME" : "REVENUE";
  } else if (input.category === "EXPENSE") {
    if (
      sub === "cogs" ||
      ["5100", "5110", "5120", "5130"].includes(code)
    ) {
      incomeClass = "COST_OF_SALES";
    } else if (name.includes("interest") || name.includes("finance")) {
      incomeClass = "FINANCE_COST";
    } else if (name.includes("income tax") || code === "5900") {
      incomeClass = "TAX_EXPENSE";
    } else {
      incomeClass = "OPERATING_EXPENSE";
    }
  }

  return { liquidityClass, cashFlowClass, incomeClass };
}

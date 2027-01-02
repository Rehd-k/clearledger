-- CreateEnum
CREATE TYPE "LiquidityClass" AS ENUM ('CURRENT', 'NON_CURRENT', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "CashFlowClass" AS ENUM ('CASH_EQUIVALENT', 'OPERATING', 'INVESTING', 'FINANCING', 'NON_CASH');

-- CreateEnum
CREATE TYPE "IncomeClass" AS ENUM ('REVENUE', 'OTHER_INCOME', 'COST_OF_SALES', 'OPERATING_EXPENSE', 'FINANCE_COST', 'TAX_EXPENSE', 'OTHER_EXPENSE');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN "countryOfIncorporation" TEXT NOT NULL DEFAULT 'Nigeria';
ALTER TABLE "Organization" ADD COLUMN "natureOfOperations" TEXT;
ALTER TABLE "Organization" ADD COLUMN "goingConcernNote" TEXT;
ALTER TABLE "Organization" ADD COLUMN "accountingPolicies" TEXT;
ALTER TABLE "Organization" ADD COLUMN "reportingFramework" TEXT NOT NULL DEFAULT 'IFRS_FOR_SMES';

-- AlterTable
ALTER TABLE "Account" ADD COLUMN "liquidityClass" "LiquidityClass" NOT NULL DEFAULT 'NOT_APPLICABLE';
ALTER TABLE "Account" ADD COLUMN "cashFlowClass" "CashFlowClass" NOT NULL DEFAULT 'OPERATING';
ALTER TABLE "Account" ADD COLUMN "incomeClass" "IncomeClass";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "whtTotal" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "CreditNote" ADD COLUMN "whtTotal" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "VendorBill" ADD COLUMN "whtTotal" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "PaymentTransaction" ADD COLUMN "whtAmount" DECIMAL(19,4) NOT NULL DEFAULT 0;

-- Backfill account classification from existing CoA metadata
UPDATE "Account"
SET
  "liquidityClass" = CASE
    WHEN category IN ('REVENUE', 'EXPENSE', 'EQUITY') THEN 'NOT_APPLICABLE'::"LiquidityClass"
    WHEN "subCategory" IN ('Non-Current', 'Fixed Assets') THEN 'NON_CURRENT'::"LiquidityClass"
    WHEN code IN ('1500', '1510', '1520', '2500') THEN 'NON_CURRENT'::"LiquidityClass"
    WHEN name ILIKE '%long-term%' OR name ILIKE '%long term%' THEN 'NON_CURRENT'::"LiquidityClass"
    WHEN category IN ('ASSET', 'LIABILITY') THEN 'CURRENT'::"LiquidityClass"
    ELSE 'NOT_APPLICABLE'::"LiquidityClass"
  END,
  "cashFlowClass" = CASE
    WHEN category = 'ASSET' AND (
      "subCategory" = 'Cash'
      OR code IN ('1101', '1102', '1103', '1110')
      OR name ILIKE '%cash%'
      OR name ILIKE '%bank%'
    ) THEN 'CASH_EQUIVALENT'::"CashFlowClass"
    WHEN category = 'ASSET' AND (
      "subCategory" IN ('Fixed Assets', 'Non-Current')
      OR code IN ('1500', '1510', '1520')
    ) THEN 'INVESTING'::"CashFlowClass"
    WHEN category = 'LIABILITY' AND (
      "subCategory" = 'Non-Current'
      OR code = '2500'
      OR name ILIKE '%loan%'
    ) THEN 'FINANCING'::"CashFlowClass"
    WHEN category = 'EQUITY' THEN 'FINANCING'::"CashFlowClass"
    WHEN code = '1520' OR name ILIKE '%accumulated depreciation%' THEN 'NON_CASH'::"CashFlowClass"
    ELSE 'OPERATING'::"CashFlowClass"
  END,
  "incomeClass" = CASE
    WHEN category = 'REVENUE' AND ("subCategory" = 'Other' OR code = '4900') THEN 'OTHER_INCOME'::"IncomeClass"
    WHEN category = 'REVENUE' THEN 'REVENUE'::"IncomeClass"
    WHEN category = 'EXPENSE' AND ("subCategory" = 'COGS' OR code IN ('5100', '5110', '5120', '5130')) THEN 'COST_OF_SALES'::"IncomeClass"
    WHEN category = 'EXPENSE' AND (name ILIKE '%interest%' OR name ILIKE '%finance%') THEN 'FINANCE_COST'::"IncomeClass"
    WHEN category = 'EXPENSE' AND (name ILIKE '%income tax%' OR code = '5900') THEN 'TAX_EXPENSE'::"IncomeClass"
    WHEN category = 'EXPENSE' THEN 'OPERATING_EXPENSE'::"IncomeClass"
    ELSE NULL
  END;

import { z } from "zod";

import { COA_TEMPLATE_IDS } from "@/lib/services/coa-templates";

export const accountCategorySchema = z.enum([
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
]);

export const normalBalanceSchema = z.enum(["DEBIT", "CREDIT"]);

export const liquidityClassSchema = z.enum([
  "CURRENT",
  "NON_CURRENT",
  "NOT_APPLICABLE",
]);

export const cashFlowClassSchema = z.enum([
  "CASH_EQUIVALENT",
  "OPERATING",
  "INVESTING",
  "FINANCING",
  "NON_CASH",
]);

export const incomeClassSchema = z.enum([
  "REVENUE",
  "OTHER_INCOME",
  "COST_OF_SALES",
  "OPERATING_EXPENSE",
  "FINANCE_COST",
  "TAX_EXPENSE",
  "OTHER_EXPENSE",
]);

export const createAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9.-]+$/, "Code must be alphanumeric (dots/hyphens ok)"),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().nullable(),
  category: accountCategorySchema,
  subCategory: z.string().trim().max(80).optional().nullable(),
  normalBalance: normalBalanceSchema,
  parentId: z.string().min(1).optional().nullable(),
  allowDirectPosting: z.coerce.boolean().optional(),
  liquidityClass: liquidityClassSchema.optional(),
  cashFlowClass: cashFlowClassSchema.optional(),
  incomeClass: incomeClassSchema.optional().nullable(),
});

export const updateAccountSchema = z.object({
  accountId: z.string().min(1),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  subCategory: z.string().trim().max(80).optional().nullable(),
  allowDirectPosting: z.coerce.boolean().optional(),
  liquidityClass: liquidityClassSchema.optional(),
  cashFlowClass: cashFlowClassSchema.optional(),
  incomeClass: incomeClassSchema.optional().nullable(),
});

export const reparentAccountSchema = z.object({
  accountId: z.string().min(1),
  newParentId: z.string().min(1).nullable(),
});

export const seedCoaSchema = z.object({
  templateId: z.enum(COA_TEMPLATE_IDS),
});

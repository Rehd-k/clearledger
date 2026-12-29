import { z } from "zod";

const moneyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const ratePercentString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Rate must be a non-negative percent");

const optionalId = z
  .string()
  .trim()
  .min(1)
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

export const taxTypeSchema = z.enum(["VAT", "WHT", "OTHER"]);
export const contactTypeSchema = z.enum(["CUSTOMER", "VENDOR", "BOTH"]);
export const catalogItemTypeSchema = z.enum(["PRODUCT", "SERVICE"]);

export const createTaxRateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9.-]+$/, "Code must be alphanumeric (dots/hyphens ok)"),
  name: z.string().trim().min(2).max(160),
  taxType: taxTypeSchema,
  ratePercent: ratePercentString,
  payableAccountId: optionalId,
  receivableAccountId: optionalId,
  isActive: z.coerce.boolean().optional(),
});

export const updateTaxRateSchema = z.object({
  taxRateId: z.string().min(1),
  name: z.string().trim().min(2).max(160).optional(),
  ratePercent: ratePercentString.optional(),
  payableAccountId: optionalId,
  receivableAccountId: optionalId,
  isActive: z.coerce.boolean().optional(),
});

export const createContactSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9.-]+$/, "Code must be alphanumeric (dots/hyphens ok)"),
  name: z.string().trim().min(2).max(200),
  contactType: contactTypeSchema,
  email: z.string().trim().email().max(200).optional().nullable().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(60).optional().nullable().or(z.literal("").transform(() => null)),
  billingAddress: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).optional(),
  creditLimit: moneyString.optional(),
  defaultArAccountId: optionalId,
  defaultApAccountId: optionalId,
  taxRegistrationNo: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  isActive: z.coerce.boolean().optional(),
});

export const updateContactSchema = z.object({
  contactId: z.string().min(1),
  name: z.string().trim().min(2).max(200).optional(),
  contactType: contactTypeSchema.optional(),
  email: z.string().trim().email().max(200).optional().nullable().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(60).optional().nullable().or(z.literal("").transform(() => null)),
  billingAddress: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).optional(),
  creditLimit: moneyString.optional(),
  defaultArAccountId: optionalId,
  defaultApAccountId: optionalId,
  taxRegistrationNo: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  isActive: z.coerce.boolean().optional(),
});

export const createCatalogItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU must be alphanumeric (._- ok)"),
  name: z.string().trim().min(2).max(200),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  itemType: catalogItemTypeSchema,
  unitPrice: moneyString.optional(),
  incomeAccountId: optionalId,
  expenseAccountId: optionalId,
  defaultTaxRateId: optionalId,
  isActive: z.coerce.boolean().optional(),
});

export const updateCatalogItemSchema = z.object({
  catalogItemId: z.string().min(1),
  name: z.string().trim().min(2).max(200).optional(),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  itemType: catalogItemTypeSchema.optional(),
  unitPrice: moneyString.optional(),
  incomeAccountId: optionalId,
  expenseAccountId: optionalId,
  defaultTaxRateId: optionalId,
  isActive: z.coerce.boolean().optional(),
});

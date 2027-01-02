import { z } from "zod";

const moneyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const optionalId = z
  .string()
  .trim()
  .min(1)
  .nullable()
  .optional()
  .transform((v) => (v && v.length ? v : null));

const lineSchema = z.object({
  description: z.string().trim().min(1).max(300),
  catalogItemId: optionalId,
  quantity: moneyString,
  unitPrice: moneyString,
  taxRateId: optionalId,
  taxPercent: moneyString.optional(),
  glAccountId: z.string().min(1),
});

export const issueInvoiceSchema = z.object({
  contactId: z.string().min(1),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  lines: z.array(lineSchema).min(1),
  whtTaxRateId: optionalId,
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const recordVendorBillSchema = z.object({
  contactId: z.string().min(1),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  lines: z.array(lineSchema).min(1),
  whtTaxRateId: optionalId,
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const recordReceiptSchema = z.object({
  contactId: z.string().min(1),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bankAccountId: z.string().min(1),
  reference: z.string().trim().max(200).optional().nullable(),
  allocations: z
    .array(
      z.object({
        invoiceId: z.string().min(1),
        amount: moneyString,
      }),
    )
    .min(1),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const recordDisbursementSchema = z.object({
  contactId: z.string().min(1),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bankAccountId: z.string().min(1),
  reference: z.string().trim().max(200).optional().nullable(),
  allocations: z
    .array(
      z.object({
        vendorBillId: z.string().min(1),
        amount: moneyString,
      }),
    )
    .min(1),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const issueCreditNoteSchema = z.object({
  invoiceId: z.string().min(1),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(500).optional().nullable(),
  amount: moneyString.optional(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

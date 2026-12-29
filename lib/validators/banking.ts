import { z } from "zod";

const moneySigned = z
  .string()
  .trim()
  .regex(/^-?\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const moneyUnsigned = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createBankAccountSchema = z.object({
  glAccountId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountNumber: z.string().trim().max(64).optional().nullable(),
});

export const startReconciliationSchema = z.object({
  bankAccountId: z.string().min(1),
  statementDate: dateIso,
  startingBalance: moneySigned,
  endingBalance: moneySigned,
});

export const csvColumnMappingSchema = z
  .object({
    date: z.string().min(1),
    description: z.string().min(1),
    amount: z.string().optional().nullable(),
    debit: z.string().optional().nullable(),
    credit: z.string().optional().nullable(),
    reference: z.string().optional().nullable(),
    externalId: z.string().optional().nullable(),
    invertAmount: z.boolean().optional(),
  })
  .refine(
    (m) => Boolean(m.amount) || (Boolean(m.debit) && Boolean(m.credit)),
    { message: "Map either Amount or Debit+Credit columns" },
  );

export const importStatementSchema = z.object({
  bankAccountId: z.string().min(1),
  reconciliationId: z.string().min(1).optional().nullable(),
  format: z.enum(["CSV", "OFX"]),
  fileText: z.string().min(1).max(2_000_000),
  mapping: csvColumnMappingSchema.optional().nullable(),
});

export const reviewedStatementRowSchema = z.object({
  transactionDate: dateIso,
  description: z.string().trim().min(1).max(500),
  amount: moneySigned,
  reference: z.string().trim().max(120).optional().nullable(),
  externalId: z.string().trim().max(240).optional().nullable(),
  offsetAccountId: z.string().min(1).optional().nullable(),
});

export const importReviewedStatementSchema = z.object({
  bankAccountId: z.string().min(1),
  reconciliationId: z.string().min(1).optional().nullable(),
  statementDate: dateIso.optional().nullable(),
  startingBalance: moneySigned.optional().nullable(),
  endingBalance: moneySigned.optional().nullable(),
  postToAccounts: z.boolean(),
  rows: z.array(reviewedStatementRowSchema).min(1).max(2000),
});

export const bookStatementLineSchema = z.object({
  statementLineId: z.string().min(1),
  offsetAccountId: z.string().min(1),
  description: z.string().trim().max(300).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const matchStatementLineSchema = z.object({
  statementLineId: z.string().min(1),
  journalLineId: z.string().min(1),
});

export const unmatchStatementLineSchema = z.object({
  statementLineId: z.string().min(1),
});

export const completeReconciliationSchema = z.object({
  reconciliationId: z.string().min(1),
});

export const createBankAdjustmentSchema = z.object({
  statementLineId: z.string().min(1),
  kind: z.enum(["FEE", "INTEREST"]),
  offsetAccountId: z.string().min(1),
  description: z.string().trim().max(300).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;
export type StartReconciliationInput = z.infer<typeof startReconciliationSchema>;
export type ImportStatementInput = z.infer<typeof importStatementSchema>;
export type ImportReviewedStatementInput = z.infer<
  typeof importReviewedStatementSchema
>;
export type BookStatementLineInput = z.infer<typeof bookStatementLineSchema>;
export type CreateBankAdjustmentInput = z.infer<
  typeof createBankAdjustmentSchema
>;

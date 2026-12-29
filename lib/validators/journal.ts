import { z } from "zod";

const moneyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Invalid money amount");

export const journalLineSchema = z.object({
  accountId: z.string().min(1),
  description: z.string().trim().max(240).optional().nullable(),
  baseDebit: moneyString.or(z.literal("")).default(""),
  baseCredit: moneyString.or(z.literal("")).default(""),
});

export const createAndPostJournalSchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(2).max(500),
  idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
  lines: z.array(journalLineSchema).min(2).max(50),
});

export const voidJournalSchema = z.object({
  entryId: z.string().min(1),
  reason: z.string().trim().max(240).optional().nullable(),
});

export const setPeriodStatusSchema = z.object({
  periodId: z.string().min(1),
  status: z.enum(["OPEN", "SOFT_CLOSED", "LOCKED"]),
});

export const closeFiscalYearSchema = z.object({
  fiscalYearId: z.string().min(1),
  confirmName: z.string().trim().min(1),
});

import { z } from "zod";

const moneyUnsigned = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const percent = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Use up to 4 decimal places");

const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(32),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  hireDate: dateIso,
  basicSalary: moneyUnsigned,
  taxRatePercent: percent.optional().nullable(),
  pensionRatePercent: percent.optional().nullable(),
  employerPensionPercent: percent.optional().nullable(),
  bankAccountHint: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createPayComponentSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]),
  isTaxable: z.boolean().optional(),
  glAccountId: z.string().min(1).optional().nullable(),
});

export const createPayRunSchema = z.object({
  periodStart: dateIso,
  periodEnd: dateIso,
  payDate: dateIso,
  description: z.string().trim().max(300).optional().nullable(),
  employeeIdsJson: z.string().optional().nullable(),
});

export const payRunIdSchema = z.object({
  payRunId: z.string().min(1),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type CreatePayComponentInput = z.infer<typeof createPayComponentSchema>;
export type CreatePayRunInput = z.infer<typeof createPayRunSchema>;

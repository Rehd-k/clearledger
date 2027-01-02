import { z } from "zod";

export const updateOrganizationProfileSchema = z.object({
  name: z.string().trim().min(2).max(160),
  legalName: z.string().trim().max(200).optional().nullable(),
  taxRegistrationNo: z.string().trim().max(80).optional().nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  countryOfIncorporation: z.string().trim().min(2).max(80),
  natureOfOperations: z.string().trim().max(500).optional().nullable(),
  goingConcernNote: z.string().trim().max(4000).optional().nullable(),
  accountingPolicies: z.string().trim().max(12000).optional().nullable(),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).optional(),
});

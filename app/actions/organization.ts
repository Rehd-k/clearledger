"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { updateOrganizationProfile } from "@/lib/services/organizationProfileService";
import { updateOrganizationProfileSchema } from "@/lib/validators/organization";

export type OrganizationActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
};

export async function updateOrganizationProfileAction(
  _prev: OrganizationActionState,
  formData: FormData,
): Promise<OrganizationActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    const forbidden = toForbiddenResult(error);
    if (forbidden) {
      return { ...forbidden, error: forbidden.message };
    }
    throw error;
  }

  const parsed = updateOrganizationProfileSchema.safeParse({
    name: formData.get("name"),
    legalName: formData.get("legalName") || null,
    taxRegistrationNo: formData.get("taxRegistrationNo") || null,
    address: formData.get("address") || null,
    countryOfIncorporation: formData.get("countryOfIncorporation"),
    natureOfOperations: formData.get("natureOfOperations") || null,
    goingConcernNote: formData.get("goingConcernNote") || null,
    accountingPolicies: formData.get("accountingPolicies") || null,
    fiscalYearStartMonth: formData.get("fiscalYearStartMonth") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the organisation fields." };
  }

  try {
    await updateOrganizationProfile(ctx, parsed.data);
    revalidatePath("/settings/organisation");
    revalidatePath("/reports");
    return { ok: true, message: "Organisation profile saved." };
  } catch (error) {
    if (error instanceof Error && error.message === "FISCAL_YEAR_START_LOCKED") {
      return {
        ok: false,
        code: "ERROR",
        error:
          "Fiscal year start can only change before any journals are posted.",
      };
    }
    return { ok: false, code: "ERROR", error: "Could not save organisation profile." };
  }
}

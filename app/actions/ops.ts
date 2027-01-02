"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { seedDemoCompany } from "@/lib/services/demoSeedService";
import { rateLimitMutation } from "@/lib/security/rate-limit";

export type OpsActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR" | "RATE_LIMITED";
  permission?: string;
  error?: string;
  message?: string;
};

function forbiddenOrThrow(error: unknown): OpsActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

export async function seedDemoCompanyAction(
  _prev: OpsActionState,
  _formData: FormData,
): Promise<OpsActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const limited = rateLimitMutation(ctx.userId, "demo-seed");
  if (!limited.ok) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: `Too many requests. Retry in ${limited.retryAfterSec}s.`,
    };
  }

  try {
    const result = await seedDemoCompany(ctx);
    revalidatePath("/accounts");
    revalidatePath("/journals");
    revalidatePath("/contacts");
    revalidatePath("/catalog");
    revalidatePath("/sales");
    revalidatePath("/purchases");
    revalidatePath("/reports");
    revalidatePath("/settings/data");
    revalidatePath("/dashboard");

    const parts = [
      result.coaSeeded ? "CoA seeded" : null,
      result.openingJournalNumber
        ? `JE ${result.openingJournalNumber}`
        : null,
      result.sampleJournalNumber ? `rent ${result.sampleJournalNumber}` : null,
      result.invoiceNumber ? `invoice ${result.invoiceNumber}` : null,
    ].filter(Boolean);

    return {
      ok: true,
      message: `Demo company ready (${parts.join(", ") || "already seeded"}).`,
    };
  } catch (error) {
    console.error("[seedDemoCompanyAction]", error);
    const message =
      error instanceof Error ? error.message : "DEMO_SEED_FAILED";
    const friendly: Record<string, string> = {
      DEMO_ACCOUNTS_MISSING:
        "Required demo GL accounts are missing. Seed a CoA template first.",
      COA_ALREADY_SEEDED: "Chart of accounts already exists.",
      CODE_IN_USE: "A demo contact or tax code collision occurred.",
    };
    return {
      ok: false,
      code: "ERROR",
      error: friendly[message] ?? "Could not seed demo company.",
    };
  }
}

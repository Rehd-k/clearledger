"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { requireTenantContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { FISCAL_YEAR_COOKIE } from "@/lib/fiscal-year/constants";

export type FiscalYearActionState = {
  ok: boolean;
  error?: string;
};

export async function setWorkspaceFiscalYearAction(
  _prev: FiscalYearActionState,
  formData: FormData,
): Promise<FiscalYearActionState> {
  const ctx = await requireTenantContext();
  const fiscalYearId = String(formData.get("fiscalYearId") ?? "").trim();
  if (!fiscalYearId) {
    return { ok: false, error: "Choose a fiscal year." };
  }

  const fy = await prisma.fiscalYear.findFirst({
    where: { id: fiscalYearId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!fy) {
    return { ok: false, error: "Fiscal year not found." };
  }

  const cookieStore = await cookies();
  cookieStore.set(FISCAL_YEAR_COOKIE, fy.id, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import {
  createAccount,
  reparentAccount,
  seedChartOfAccounts,
  updateAccount,
} from "@/lib/services/accountService";
import {
  createAccountSchema,
  reparentAccountSchema,
  seedCoaSchema,
  updateAccountSchema,
} from "@/lib/validators/account";

export type AccountActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
};

function forbiddenOrThrow(error: unknown): AccountActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function mapAccountError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Something went wrong.";
  }
  switch (error.message) {
    case "PARENT_NOT_FOUND":
      return "Parent account was not found.";
    case "CATEGORY_MISMATCH":
      return "Parent must be the same account category.";
    case "CODE_IN_USE":
      return "That account code is already in use.";
    case "ACCOUNT_NOT_FOUND":
      return "Account not found.";
    case "CANNOT_PARENT_SELF":
      return "An account cannot be its own parent.";
    case "CIRCULAR_REPARENT":
      return "Circular reparenting is blocked — cannot nest under a descendant.";
    case "COA_ALREADY_SEEDED":
      return "Chart of Accounts already exists for this organization.";
    case "TEMPLATE_NOT_FOUND":
      return "Unknown CoA template.";
    default:
      return "Request failed. Please try again.";
  }
}

export async function seedCoaAction(
  _prev: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = seedCoaSchema.safeParse({
    templateId: formData.get("templateId"),
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Select a valid template." };
  }

  try {
    const result = await seedChartOfAccounts(ctx, parsed.data.templateId);
    revalidatePath("/accounts");
    revalidatePath("/canvas");
    return {
      ok: true,
      message: `Seeded ${result.accountCount} accounts from ${result.templateId}.`,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapAccountError(error) };
  }
}

export async function createAccountAction(
  _prev: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parentRaw = formData.get("parentId");
  const parsed = createAccountSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    description: formData.get("description") || null,
    category: formData.get("category"),
    subCategory: formData.get("subCategory") || null,
    normalBalance: formData.get("normalBalance"),
    parentId: parentRaw === "" || parentRaw == null ? null : parentRaw,
    allowDirectPosting: formData.get("allowDirectPosting") === "on",
    liquidityClass: formData.get("liquidityClass") || undefined,
    cashFlowClass: formData.get("cashFlowClass") || undefined,
    incomeClass: formData.get("incomeClass") || null,
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the account fields." };
  }

  try {
    await createAccount(ctx, parsed.data);
    revalidatePath("/accounts");
    revalidatePath("/canvas");
    return { ok: true, message: "Account created." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapAccountError(error) };
  }
}

export async function updateAccountAction(
  _prev: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = updateAccountSchema.safeParse({
    accountId: formData.get("accountId"),
    name: formData.get("name") || undefined,
    description: formData.get("description") || null,
    subCategory: formData.get("subCategory") || null,
    allowDirectPosting: formData.get("allowDirectPosting") === "on",
    liquidityClass: formData.get("liquidityClass") || undefined,
    cashFlowClass: formData.get("cashFlowClass") || undefined,
    incomeClass: formData.get("incomeClass") || null,
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid account update." };
  }

  try {
    await updateAccount(ctx, parsed.data);
    revalidatePath("/accounts");
    revalidatePath(`/accounts/${parsed.data.accountId}`);
    revalidatePath("/canvas");
    revalidatePath("/reports");
    return { ok: true, message: "Account updated." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapAccountError(error) };
  }
}

export async function reparentAccountAction(
  _prev: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const newParentRaw = formData.get("newParentId");
  const parsed = reparentAccountSchema.safeParse({
    accountId: formData.get("accountId"),
    newParentId:
      newParentRaw === "" || newParentRaw == null ? null : newParentRaw,
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid reparent request." };
  }

  try {
    await reparentAccount(ctx, parsed.data);
    revalidatePath("/accounts");
    revalidatePath("/canvas");
    return { ok: true, message: "Account reparented." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapAccountError(error) };
  }
}

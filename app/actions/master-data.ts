"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import {
  createCatalogItem,
  updateCatalogItem,
} from "@/lib/services/catalogItemService";
import { createContact, updateContact } from "@/lib/services/contactService";
import { createTaxRate, updateTaxRate } from "@/lib/services/taxRateService";
import {
  createCatalogItemSchema,
  createContactSchema,
  createTaxRateSchema,
  updateCatalogItemSchema,
  updateContactSchema,
  updateTaxRateSchema,
} from "@/lib/validators/master-data";

export type MasterDataActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
};

function forbiddenOrThrow(error: unknown): MasterDataActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function emptyToNull(value: FormDataEntryValue | null): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length ? text : null;
}

function mapMasterDataError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Something went wrong.";
  }
  switch (error.message) {
    case "CODE_IN_USE":
      return "That code is already in use.";
    case "SKU_IN_USE":
      return "That SKU is already in use.";
    case "TAX_RATE_NOT_FOUND":
      return "Tax rate was not found.";
    case "CONTACT_NOT_FOUND":
      return "Contact was not found.";
    case "CATALOG_ITEM_NOT_FOUND":
      return "Catalog item was not found.";
    case "INVALID_RATE":
      return "Rate percent cannot be negative.";
    case "INVALID_CREDIT_LIMIT":
      return "Credit limit cannot be negative.";
    case "INVALID_UNIT_PRICE":
      return "Unit price cannot be negative.";
    case "PAYABLE_ACCOUNT_NOT_FOUND":
      return "Tax payable account was not found.";
    case "RECEIVABLE_ACCOUNT_NOT_FOUND":
      return "Tax receivable account was not found.";
    case "AR_ACCOUNT_NOT_FOUND":
      return "Default AR account was not found.";
    case "AP_ACCOUNT_NOT_FOUND":
      return "Default AP account was not found.";
    case "INCOME_ACCOUNT_NOT_FOUND":
      return "Income account was not found.";
    case "EXPENSE_ACCOUNT_NOT_FOUND":
      return "Expense account was not found.";
    case "INCOME_CATEGORY_MISMATCH":
      return "Income account must be a REVENUE account.";
    case "EXPENSE_CATEGORY_MISMATCH":
      return "Expense account must be an EXPENSE account.";
    case "INCOME_NO_POSTING":
      return "Income account must allow direct posting.";
    case "EXPENSE_NO_POSTING":
      return "Expense account must allow direct posting.";
    default:
      return "Request failed. Please try again.";
  }
}

export async function createTaxRateAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createTaxRateSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    taxType: formData.get("taxType"),
    ratePercent: formData.get("ratePercent"),
    payableAccountId: emptyToNull(formData.get("payableAccountId")),
    receivableAccountId: emptyToNull(formData.get("receivableAccountId")),
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the tax rate fields." };
  }

  try {
    await createTaxRate(ctx, parsed.data);
    revalidatePath("/settings/tax");
    revalidatePath("/catalog");
    return { ok: true, message: "Tax rate created." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

export async function updateTaxRateAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = updateTaxRateSchema.safeParse({
    taxRateId: formData.get("taxRateId"),
    name: formData.get("name") || undefined,
    ratePercent: formData.get("ratePercent") || undefined,
    payableAccountId: emptyToNull(formData.get("payableAccountId")),
    receivableAccountId: emptyToNull(formData.get("receivableAccountId")),
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the tax rate fields." };
  }

  try {
    await updateTaxRate(ctx, parsed.data);
    revalidatePath("/settings/tax");
    revalidatePath("/catalog");
    return { ok: true, message: "Tax rate updated." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

export async function createContactAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createContactSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    contactType: formData.get("contactType"),
    email: emptyToNull(formData.get("email")),
    phone: emptyToNull(formData.get("phone")),
    billingAddress: emptyToNull(formData.get("billingAddress")),
    paymentTermsDays: formData.get("paymentTermsDays") || undefined,
    creditLimit: emptyToNull(formData.get("creditLimit")) ?? "0",
    defaultArAccountId: emptyToNull(formData.get("defaultArAccountId")),
    defaultApAccountId: emptyToNull(formData.get("defaultApAccountId")),
    taxRegistrationNo: emptyToNull(formData.get("taxRegistrationNo")),
    isActive: formData.get("isActive") !== "off",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the contact fields." };
  }

  try {
    await createContact(ctx, parsed.data);
    revalidatePath("/contacts");
    return { ok: true, message: "Contact created." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

export async function updateContactAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = updateContactSchema.safeParse({
    contactId: formData.get("contactId"),
    name: formData.get("name") || undefined,
    contactType: formData.get("contactType") || undefined,
    email: emptyToNull(formData.get("email")),
    phone: emptyToNull(formData.get("phone")),
    billingAddress: emptyToNull(formData.get("billingAddress")),
    paymentTermsDays: formData.get("paymentTermsDays") || undefined,
    creditLimit: emptyToNull(formData.get("creditLimit")) || undefined,
    defaultArAccountId: emptyToNull(formData.get("defaultArAccountId")),
    defaultApAccountId: emptyToNull(formData.get("defaultApAccountId")),
    taxRegistrationNo: emptyToNull(formData.get("taxRegistrationNo")),
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the contact fields." };
  }

  try {
    await updateContact(ctx, parsed.data);
    revalidatePath("/contacts");
    return { ok: true, message: "Contact updated." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

export async function createCatalogItemAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createCatalogItemSchema.safeParse({
    sku: formData.get("sku"),
    name: formData.get("name"),
    description: emptyToNull(formData.get("description")),
    itemType: formData.get("itemType"),
    unitPrice: emptyToNull(formData.get("unitPrice")) ?? "0",
    incomeAccountId: emptyToNull(formData.get("incomeAccountId")),
    expenseAccountId: emptyToNull(formData.get("expenseAccountId")),
    defaultTaxRateId: emptyToNull(formData.get("defaultTaxRateId")),
    isActive: formData.get("isActive") !== "off",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the catalog item fields." };
  }

  try {
    await createCatalogItem(ctx, parsed.data);
    revalidatePath("/catalog");
    return { ok: true, message: "Catalog item created." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

export async function updateCatalogItemAction(
  _prev: MasterDataActionState,
  formData: FormData,
): Promise<MasterDataActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.MASTER_DATA_MANAGE);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = updateCatalogItemSchema.safeParse({
    catalogItemId: formData.get("catalogItemId"),
    name: formData.get("name") || undefined,
    description: emptyToNull(formData.get("description")),
    itemType: formData.get("itemType") || undefined,
    unitPrice: emptyToNull(formData.get("unitPrice")) || undefined,
    incomeAccountId: emptyToNull(formData.get("incomeAccountId")),
    expenseAccountId: emptyToNull(formData.get("expenseAccountId")),
    defaultTaxRateId: emptyToNull(formData.get("defaultTaxRateId")),
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the catalog item fields." };
  }

  try {
    await updateCatalogItem(ctx, parsed.data);
    revalidatePath("/catalog");
    return { ok: true, message: "Catalog item updated." };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapMasterDataError(error) };
  }
}

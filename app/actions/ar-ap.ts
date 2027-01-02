"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { issueCreditNote } from "@/lib/services/creditNoteService";
import {
  saveVendorBillAttachments,
  type ExpenseAttachmentUpload,
} from "@/lib/services/expenseAttachmentService";
import { issueInvoice } from "@/lib/services/invoiceService";
import {
  recordCustomerReceipt,
  recordVendorDisbursement,
} from "@/lib/services/paymentService";
import { recordVendorBill } from "@/lib/services/vendorBillService";
import {
  EXPENSE_ATTACHMENT_MAX_BYTES,
  EXPENSE_ATTACHMENT_MAX_FILES,
  isAllowedExpenseMimeType,
} from "@/lib/storage/expense-attachments";
import {
  issueCreditNoteSchema,
  issueInvoiceSchema,
  recordDisbursementSchema,
  recordReceiptSchema,
  recordVendorBillSchema,
} from "@/lib/validators/ar-ap";
import type { ExpenseAttachmentKind } from "@/lib/generated/prisma/enums";

export type ArApActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
  documentId?: string;
};

function forbiddenOrThrow(error: unknown): ArApActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function parseDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function mapError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong.";
  switch (error.message) {
    case "CONTACT_NOT_FOUND":
      return "Contact was not found or is the wrong type.";
    case "AR_ACCOUNT_MISSING":
      return "No AR control account (1200) configured for this contact.";
    case "AP_ACCOUNT_MISSING":
      return "No AP control account (2100) configured for this contact.";
    case "INCOME_ACCOUNT_INVALID":
      return "Each line needs a postable REVENUE income account.";
    case "EXPENSE_ACCOUNT_INVALID":
      return "Each line needs a postable EXPENSE account.";
    case "TAX_PAYABLE_MISSING":
      return "Tax rate is missing a Tax Payable GL account.";
    case "TAX_RECEIVABLE_MISSING":
      return "Tax rate is missing a Tax Receivable GL account.";
    case "TAX_RATE_NOT_FOUND":
      return "Tax rate was not found or is inactive.";
    case "WHT_ACCOUNTS_MISSING":
      return "WHT control accounts 1220 / 2210 are missing.";
    case "WHT_EXCEEDS_RECEIPT":
      return "Withholding tax exceeds the receipt settlement.";
    case "WHT_RATE_INVALID":
      return "Choose a WHT tax rate for withholding.";
    case "NO_LINES":
      return "Add at least one line.";
    case "NO_ALLOCATIONS":
      return "Add at least one allocation.";
    case "INVALID_QUANTITY":
      return "Quantity must be greater than zero.";
    case "INVALID_UNIT_PRICE":
      return "Unit price cannot be negative.";
    case "INVALID_TAX":
      return "Tax percent cannot be negative.";
    case "INVALID_ALLOCATION":
      return "Allocation amounts must be greater than zero.";
    case "ALLOCATION_EXCEEDS_BALANCE":
      return "Allocation exceeds the open balance.";
    case "INVOICE_NOT_FOUND":
      return "Invoice was not found or is not open.";
    case "BILL_NOT_FOUND":
      return "Vendor bill was not found or is not open.";
    case "TOO_MANY_ATTACHMENTS":
      return `You can attach up to ${EXPENSE_ATTACHMENT_MAX_FILES} receipt or memo files.`;
    case "INVALID_ATTACHMENT_TYPE":
      return "Attachments must be JPG, PNG, WebP, GIF, or PDF.";
    case "ATTACHMENT_TOO_LARGE":
      return "Each attachment must be 5 MB or smaller.";
    case "EMPTY_ATTACHMENT":
      return "One of the selected files was empty.";
    case "INVALID_ATTACHMENT_NAME":
      return "Attachment file names are required.";
    case "BANK_ACCOUNT_INVALID":
      return "Select a postable cash/bank asset account.";
    case "MIXED_AR_ACCOUNTS":
      return "All allocated invoices must share the same AR account.";
    case "MIXED_AP_ACCOUNTS":
      return "All allocated bills must share the same AP account.";
    case "CREDIT_EXCEEDS_BALANCE":
      return "Credit note cannot exceed the invoice balance.";
    case "INVALID_AMOUNT":
      return "Amount must be greater than zero.";
    case "UNBALANCED":
      return "Generated journal was unbalanced.";
    case "ACCOUNT_NO_POSTING":
      return "A journal line used a non-postable account.";
    case "PERIOD_NOT_OPEN":
    case "PERIOD_LOCKED":
      return "Accounting period is not open for posting.";
    default:
      return "Request failed. Please try again.";
  }
}

function parseLinesJson(raw: FormDataEntryValue | null) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseAttachmentKind(raw: FormDataEntryValue | null): ExpenseAttachmentKind {
  return raw === "MEMO" ? "MEMO" : "RECEIPT";
}

async function parseExpenseAttachmentUploads(
  formData: FormData,
): Promise<ExpenseAttachmentUpload[]> {
  const files = formData
    .getAll("attachments")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  const kinds = formData.getAll("attachmentKinds");

  if (files.length > EXPENSE_ATTACHMENT_MAX_FILES) {
    throw new Error("TOO_MANY_ATTACHMENTS");
  }

  const uploads: ExpenseAttachmentUpload[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]!;
    if (file.size > EXPENSE_ATTACHMENT_MAX_BYTES) {
      throw new Error("ATTACHMENT_TOO_LARGE");
    }
    if (!isAllowedExpenseMimeType(file.type)) {
      throw new Error("INVALID_ATTACHMENT_TYPE");
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    uploads.push({
      kind: parseAttachmentKind(kinds[index] ?? null),
      fileName: file.name || `attachment-${index + 1}`,
      mimeType: file.type,
      bytes,
    });
  }
  return uploads;
}

export async function issueInvoiceAction(
  _prev: ArApActionState,
  formData: FormData,
): Promise<ArApActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.SALES_INVOICE_AND_RECEIPT);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = issueInvoiceSchema.safeParse({
    contactId: formData.get("contactId"),
    issueDate: formData.get("issueDate"),
    dueDate: formData.get("dueDate") || null,
    notes: formData.get("notes") || null,
    lines: parseLinesJson(formData.get("linesJson")),
    whtTaxRateId: formData.get("whtTaxRateId") || null,
    idempotencyKey: formData.get("idempotencyKey") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the invoice fields." };
  }

  try {
    const invoice = await issueInvoice(ctx, {
      contactId: parsed.data.contactId,
      issueDate: parseDate(parsed.data.issueDate),
      dueDate: parsed.data.dueDate ? parseDate(parsed.data.dueDate) : undefined,
      notes: parsed.data.notes,
      lines: parsed.data.lines.map((line) => ({
        ...line,
        taxPercent: line.taxPercent,
      })),
      whtTaxRateId: parsed.data.whtTaxRateId,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    revalidatePath("/sales");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    revalidatePath("/contacts");
    return {
      ok: true,
      message: `Issued ${invoice.invoiceNumber}.`,
      documentId: invoice.id,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function recordVendorBillAction(
  _prev: ArApActionState,
  formData: FormData,
): Promise<ArApActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PURCHASES_BILLS_AND_PAY);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = recordVendorBillSchema.safeParse({
    contactId: formData.get("contactId"),
    billDate: formData.get("billDate"),
    dueDate: formData.get("dueDate") || null,
    notes: formData.get("notes") || null,
    lines: parseLinesJson(formData.get("linesJson")),
    whtTaxRateId: formData.get("whtTaxRateId") || null,
    idempotencyKey: formData.get("idempotencyKey") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the bill fields." };
  }

  let uploads: ExpenseAttachmentUpload[] = [];
  try {
    uploads = await parseExpenseAttachmentUploads(formData);
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }

  try {
    const bill = await recordVendorBill(ctx, {
      contactId: parsed.data.contactId,
      billDate: parseDate(parsed.data.billDate),
      dueDate: parsed.data.dueDate ? parseDate(parsed.data.dueDate) : undefined,
      notes: parsed.data.notes,
      lines: parsed.data.lines,
      whtTaxRateId: parsed.data.whtTaxRateId,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    let attachmentNote = "";
    if (uploads.length) {
      const saved = await saveVendorBillAttachments(ctx, bill.id, uploads);
      attachmentNote = ` Attached ${saved.length} file${saved.length === 1 ? "" : "s"}.`;
    }

    revalidatePath("/purchases");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    revalidatePath("/contacts");
    return {
      ok: true,
      message: `Recorded ${bill.billNumber}.${attachmentNote}`,
      documentId: bill.id,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function recordReceiptAction(
  _prev: ArApActionState,
  formData: FormData,
): Promise<ArApActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.SALES_INVOICE_AND_RECEIPT);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = recordReceiptSchema.safeParse({
    contactId: formData.get("contactId"),
    paymentDate: formData.get("paymentDate"),
    bankAccountId: formData.get("bankAccountId"),
    reference: formData.get("reference") || null,
    allocations: parseLinesJson(formData.get("allocationsJson")),
    idempotencyKey: formData.get("idempotencyKey") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the receipt fields." };
  }

  try {
    const payment = await recordCustomerReceipt(ctx, {
      contactId: parsed.data.contactId,
      paymentDate: parseDate(parsed.data.paymentDate),
      bankAccountId: parsed.data.bankAccountId,
      reference: parsed.data.reference,
      allocations: parsed.data.allocations,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    revalidatePath("/sales");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    revalidatePath("/contacts");
    return {
      ok: true,
      message: `Recorded ${payment.paymentNumber}.`,
      documentId: payment.id,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function recordDisbursementAction(
  _prev: ArApActionState,
  formData: FormData,
): Promise<ArApActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PURCHASES_BILLS_AND_PAY);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = recordDisbursementSchema.safeParse({
    contactId: formData.get("contactId"),
    paymentDate: formData.get("paymentDate"),
    bankAccountId: formData.get("bankAccountId"),
    reference: formData.get("reference") || null,
    allocations: parseLinesJson(formData.get("allocationsJson")),
    idempotencyKey: formData.get("idempotencyKey") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the payment fields." };
  }

  try {
    const payment = await recordVendorDisbursement(ctx, {
      contactId: parsed.data.contactId,
      paymentDate: parseDate(parsed.data.paymentDate),
      bankAccountId: parsed.data.bankAccountId,
      reference: parsed.data.reference,
      allocations: parsed.data.allocations,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    revalidatePath("/purchases");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    revalidatePath("/contacts");
    return {
      ok: true,
      message: `Recorded ${payment.paymentNumber}.`,
      documentId: payment.id,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function issueCreditNoteAction(
  _prev: ArApActionState,
  formData: FormData,
): Promise<ArApActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.SALES_INVOICE_AND_RECEIPT);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = issueCreditNoteSchema.safeParse({
    invoiceId: formData.get("invoiceId"),
    issueDate: formData.get("issueDate"),
    reason: formData.get("reason") || null,
    amount: formData.get("amount") || undefined,
    idempotencyKey: formData.get("idempotencyKey") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the credit note fields." };
  }

  try {
    const cn = await issueCreditNote(ctx, {
      invoiceId: parsed.data.invoiceId,
      issueDate: parseDate(parsed.data.issueDate),
      reason: parsed.data.reason,
      amount: parsed.data.amount,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    revalidatePath("/sales");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    revalidatePath("/contacts");
    return {
      ok: true,
      message: `Issued ${cn.creditNoteNumber}.`,
      documentId: cn.id,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

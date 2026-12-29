"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import {
  extractStatementPdfText,
  STATEMENT_PDF_MAX_BYTES,
} from "@/lib/banking/pdf-extract";
import { previewCsv } from "@/lib/banking/statement-parse";
import {
  parsePdfStatementText,
  type ParsedPdfStatement,
} from "@/lib/banking/statement-pdf-parse";
import { hasAnyPermission } from "@/lib/permissions/check";
import { rateLimitMutation } from "@/lib/security/rate-limit";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  ForbiddenError,
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { auditService } from "@/lib/services/auditService";
import {
  createBankAccount,
} from "@/lib/services/bankAccountService";
import {
  bookStatementLineAndMatch,
  completeReconciliation,
  createBankAdjustmentAndMatch,
  importReviewedStatement,
  importStatementLines,
  matchStatementLine,
  startReconciliation,
  unmatchStatementLine,
} from "@/lib/services/reconciliationService";
import {
  bookStatementLineSchema,
  completeReconciliationSchema,
  createBankAccountSchema,
  createBankAdjustmentSchema,
  importReviewedStatementSchema,
  importStatementSchema,
  matchStatementLineSchema,
  startReconciliationSchema,
  unmatchStatementLineSchema,
} from "@/lib/validators/banking";

export type BankingActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
  id?: string;
  imported?: number;
  posted?: number;
  skipped?: number;
  headers?: string[];
  previewRows?: Record<string, string>[];
  extract?: ParsedPdfStatement;
};

function forbiddenOrThrow(error: unknown): BankingActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function mapError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong.";
  switch (error.message) {
    case "GL_ACCOUNT_INVALID":
      return "Select a postable cash/bank asset GL account.";
    case "GL_ACCOUNT_ALREADY_LINKED":
      return "That GL account is already linked to a bank account.";
    case "BANK_ACCOUNT_NOT_FOUND":
      return "Bank account was not found.";
    case "OPEN_RECON_EXISTS":
      return "Finish or use the existing open reconciliation first.";
    case "RECON_NOT_FOUND":
      return "Reconciliation was not found.";
    case "RECON_NOT_OPEN":
      return "Reconciliation is not open.";
    case "RECON_COMPLETED":
      return "Completed reconciliations cannot be changed.";
    case "CSV_MAPPING_REQUIRED":
      return "Map CSV columns before importing.";
    case "NO_STATEMENT_ROWS":
      return "No valid statement rows found in the file.";
    case "STATEMENT_LINE_NOT_FOUND":
      return "Statement line was not found.";
    case "JOURNAL_LINE_NOT_FOUND":
      return "Journal line was not found.";
    case "ALREADY_MATCHED":
      return "Statement line is already matched.";
    case "NOT_MATCHED":
      return "Statement line is not matched.";
    case "AMOUNT_MISMATCH":
      return "Amounts do not match (check sign and value).";
    case "ACCOUNT_MISMATCH":
      return "Journal line is not on this bank GL account.";
    case "JOURNAL_LINE_LOCKED":
    case "JOURNAL_LINE_RECONCILED":
      return "Reconciled journal lines are locked.";
    case "JOURNAL_LINE_ALREADY_MATCHED":
      return "That journal line is already matched.";
    case "JOURNAL_NOT_POSTED":
      return "Only posted journal lines can be matched.";
    case "UNMATCHED_LINES_REMAIN":
      return "Match every statement line before completing.";
    case "VARIANCE_NOT_ZERO":
      return "Variance must be $0.00 to complete reconciliation.";
    case "FEE_REQUIRES_WITHDRAWAL":
      return "Bank fees require a negative (withdrawal) statement amount.";
    case "INTEREST_REQUIRES_DEPOSIT":
      return "Interest requires a positive (deposit) statement amount.";
    case "FEE_NEEDS_EXPENSE":
      return "Select an EXPENSE offset account for bank fees.";
    case "INTEREST_NEEDS_REVENUE":
      return "Select a REVENUE offset account for interest.";
    case "OFFSET_ACCOUNT_INVALID":
      return "Offset account must be postable.";
    case "OFFSET_IS_BANK_GL":
      return "Choose an offset account other than this bank GL.";
    case "ZERO_AMOUNT":
      return "Statement amount cannot be zero.";
    case "PDF_REQUIRED":
      return "Upload a PDF bank statement.";
    case "PDF_TOO_LARGE":
      return "PDF must be 5 MB or smaller.";
    case "PDF_NO_TEXT":
      return "This PDF has no readable text. Export a text PDF or CSV from the bank.";
    case "PDF_PARSE_EMPTY":
      return "No transactions could be extracted from that PDF.";
    case "PERIOD_NOT_FOUND":
      return "No accounting period exists for a statement date.";
    case "PERIOD_NOT_OPEN":
    case "PERIOD_LOCKED":
      return "Accounting period is not open for posting.";
    case "FISCAL_YEAR_LOCKED":
    case "FISCAL_YEAR_CLOSED":
      return "That fiscal year is locked.";
    case "ACCOUNT_NO_POSTING":
      return "One of the selected accounts cannot take direct postings.";
    case "UNBALANCED":
      return "Generated journal was unbalanced.";
    default:
      return error.message || "Something went wrong.";
  }
}

function revalidateBanking() {
  revalidatePath("/banking");
  revalidatePath("/journals");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/canvas");
}

/** Draft import/start: Assistant (draft) or Accountant+ (reconcile). */
async function requireBankingWrite(
  ctx: Awaited<ReturnType<typeof requireTenantContext>>,
) {
  const allowed = [
    PERMISSIONS.BANKING_DRAFT,
    PERMISSIONS.BANKING_RECONCILE,
  ] as const;
  if (hasAnyPermission(ctx.permissions, [...allowed])) return;

  const permission = PERMISSIONS.BANKING_DRAFT;
  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "rbac.forbidden",
    entityType: "Permission",
    entityId: permission,
    afterState: {
      code: "FORBIDDEN",
      permission,
      roleName: ctx.roleName,
      membershipId: ctx.membershipId,
    },
  });
  throw new ForbiddenError(permission);
}

export async function createBankAccountAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = createBankAccountSchema.safeParse({
      glAccountId: formData.get("glAccountId"),
      name: formData.get("name"),
      bankName: formData.get("bankName") || null,
      accountNumber: formData.get("accountNumber") || null,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    const account = await createBankAccount(ctx, parsed.data);
    revalidateBanking();
    return {
      ok: true,
      message: `Bank account “${account.name}” linked to ${account.glAccountCode}.`,
      id: account.id,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function startReconciliationAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireBankingWrite(ctx);

    const parsed = startReconciliationSchema.safeParse({
      bankAccountId: formData.get("bankAccountId"),
      statementDate: formData.get("statementDate"),
      startingBalance: formData.get("startingBalance"),
      endingBalance: formData.get("endingBalance"),
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    const recon = await startReconciliation(ctx, parsed.data);
    revalidateBanking();
    return {
      ok: true,
      message: "Reconciliation started.",
      id: recon.id,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function previewCsvAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireBankingWrite(ctx);

    const fileText = String(formData.get("fileText") ?? "");
    if (!fileText.trim()) {
      return { ok: false, code: "ERROR", error: "Paste or upload CSV text first." };
    }
    const { headers, rows } = previewCsv(fileText);
    return { ok: true, headers, previewRows: rows };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function extractPdfStatementAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireBankingWrite(ctx);

    const limited = rateLimitMutation(ctx.userId, "statement-pdf-extract");
    if (!limited.ok) {
      return {
        ok: false,
        code: "ERROR",
        error: `Too many uploads. Retry in ${limited.retryAfterSec}s.`,
      };
    }

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new Error("PDF_REQUIRED");
    }
    if (file.size > STATEMENT_PDF_MAX_BYTES) {
      throw new Error("PDF_TOO_LARGE");
    }
    const name = file.name.toLowerCase();
    if (file.type && file.type !== "application/pdf" && !name.endsWith(".pdf")) {
      throw new Error("PDF_REQUIRED");
    }
    if (!name.endsWith(".pdf") && file.type !== "application/pdf") {
      throw new Error("PDF_REQUIRED");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = await extractStatementPdfText(bytes);
    if (!text.trim()) throw new Error("PDF_NO_TEXT");

    const extract = parsePdfStatementText(text);
    if (extract.rows.length === 0) throw new Error("PDF_PARSE_EMPTY");

    return {
      ok: true,
      message: `Extracted ${extract.rows.length} transaction${extract.rows.length === 1 ? "" : "s"}.`,
      extract,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function importReviewedStatementAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireBankingWrite(ctx);

    const postToAccounts = String(formData.get("postToAccounts") ?? "") === "1";
    if (postToAccounts) {
      await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);
    }

    const limited = rateLimitMutation(ctx.userId, "statement-reviewed-import");
    if (!limited.ok) {
      return {
        ok: false,
        code: "ERROR",
        error: `Too many imports. Retry in ${limited.retryAfterSec}s.`,
      };
    }

    let rowsUnknown: unknown = [];
    try {
      rowsUnknown = JSON.parse(String(formData.get("rowsJson") ?? "[]"));
    } catch {
      return { ok: false, code: "ERROR", error: "Invalid reviewed rows." };
    }

    const parsed = importReviewedStatementSchema.safeParse({
      bankAccountId: formData.get("bankAccountId"),
      reconciliationId: formData.get("reconciliationId") || null,
      statementDate: formData.get("statementDate") || null,
      startingBalance: formData.get("startingBalance") || null,
      endingBalance: formData.get("endingBalance") || null,
      postToAccounts,
      rows: rowsUnknown,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    if (parsed.data.postToAccounts) {
      const missing = parsed.data.rows.filter((row) => !row.offsetAccountId);
      if (missing.length > 0) {
        return {
          ok: false,
          code: "ERROR",
          error: "Assign an account to every selected line before posting.",
        };
      }
    }

    const result = await importReviewedStatement(ctx, {
      ...parsed.data,
      rows: parsed.data.rows.map((row) => ({
        transactionDate: row.transactionDate,
        description: row.description,
        amount: row.amount,
        reference: row.reference ?? null,
        externalId: row.externalId ?? null,
        offsetAccountId: row.offsetAccountId ?? null,
      })),
    });
    revalidateBanking();
    const postedBit =
      result.posted > 0
        ? ` Posted ${result.posted} line${result.posted === 1 ? "" : "s"} to the accounts.`
        : "";
    const skippedBit =
      result.skipped > 0 ? ` Skipped ${result.skipped} duplicate line(s).` : "";
    return {
      ok: true,
      message: `Imported ${result.imported} statement line${result.imported === 1 ? "" : "s"}.${postedBit}${skippedBit}`,
      imported: result.imported,
      posted: result.posted,
      skipped: result.skipped,
      id: result.reconciliationId ?? undefined,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function bookStatementLineAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = bookStatementLineSchema.safeParse({
      statementLineId: formData.get("statementLineId"),
      offsetAccountId: formData.get("offsetAccountId"),
      description: formData.get("description") || null,
      idempotencyKey: formData.get("idempotencyKey") || null,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    await bookStatementLineAndMatch(ctx, parsed.data);
    revalidateBanking();
    return { ok: true, message: "Posted to accounts and matched." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function importStatementAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireBankingWrite(ctx);

    const format = String(formData.get("format") ?? "CSV");
    const mappingJson = String(formData.get("mappingJson") ?? "");
    let mapping = null;
    if (format === "CSV" && mappingJson) {
      try {
        mapping = JSON.parse(mappingJson);
      } catch {
        return { ok: false, code: "ERROR", error: "Invalid column mapping JSON." };
      }
    }

    const parsed = importStatementSchema.safeParse({
      bankAccountId: formData.get("bankAccountId"),
      reconciliationId: formData.get("reconciliationId") || null,
      format,
      fileText: formData.get("fileText"),
      mapping,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    const result = await importStatementLines(ctx, {
      ...parsed.data,
      mapping: parsed.data.mapping ?? null,
    });
    revalidateBanking();
    return {
      ok: true,
      message: `Imported ${result.imported} statement line${result.imported === 1 ? "" : "s"}.`,
      imported: result.imported,
      id: result.reconciliationId ?? undefined,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function matchStatementLineAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = matchStatementLineSchema.safeParse({
      statementLineId: formData.get("statementLineId"),
      journalLineId: formData.get("journalLineId"),
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    await matchStatementLine(ctx, parsed.data);
    revalidateBanking();
    return { ok: true, message: "Matched and locked journal line." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function unmatchStatementLineAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = unmatchStatementLineSchema.safeParse({
      statementLineId: formData.get("statementLineId"),
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    await unmatchStatementLine(ctx, parsed.data);
    revalidateBanking();
    return { ok: true, message: "Unmatched — journal line unlocked." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function createBankAdjustmentAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = createBankAdjustmentSchema.safeParse({
      statementLineId: formData.get("statementLineId"),
      kind: formData.get("kind"),
      offsetAccountId: formData.get("offsetAccountId"),
      description: formData.get("description") || null,
      idempotencyKey: formData.get("idempotencyKey") || null,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    await createBankAdjustmentAndMatch(ctx, parsed.data);
    revalidateBanking();
    return {
      ok: true,
      message:
        parsed.data.kind === "FEE"
          ? "Bank fee journal posted and matched."
          : "Interest journal posted and matched.",
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function completeReconciliationAction(
  _prev: BankingActionState,
  formData: FormData,
): Promise<BankingActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.BANKING_RECONCILE);

    const parsed = completeReconciliationSchema.safeParse({
      reconciliationId: formData.get("reconciliationId"),
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: parsed.error.issues[0]?.message };
    }

    const recon = await completeReconciliation(ctx, parsed.data);
    revalidateBanking();
    return {
      ok: true,
      message: `Reconciliation completed · variance ${recon.variance}.`,
      id: recon.id,
    };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

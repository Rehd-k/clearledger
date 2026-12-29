"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { rateLimitMutation } from "@/lib/security/rate-limit";
import { createAndPost, voidJournalEntry } from "@/lib/services/journalService";
import { setPeriodStatus } from "@/lib/services/periodService";
import { closeFiscalYear } from "@/lib/services/yearEndCloseService";
import {
  closeFiscalYearSchema,
  createAndPostJournalSchema,
  setPeriodStatusSchema,
  voidJournalSchema,
} from "@/lib/validators/journal";

export type JournalActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR" | "RATE_LIMITED";
  permission?: string;
  error?: string;
  message?: string;
  entryNumber?: string;
  reversalNumber?: string;
};

function forbiddenOrThrow(error: unknown): JournalActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function mapJournalError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong.";
  switch (error.message) {
    case "UNBALANCED":
      return "Entry is unbalanced — total debits must equal total credits.";
    case "MIN_TWO_LINES":
      return "A journal entry needs at least two lines.";
    case "EMPTY_LINE":
      return "Each line needs a debit or a credit amount.";
    case "LINE_BOTH_SIDES":
      return "A line cannot have both debit and credit.";
    case "NEGATIVE_AMOUNT":
      return "Amounts cannot be negative.";
    case "ZERO_ENTRY":
      return "Entry total cannot be zero.";
    case "PERIOD_LOCKED":
      return "Cannot post or void in a LOCKED period.";
    case "PERIOD_NOT_OPEN":
      return "Period is not OPEN for posting.";
    case "PERIOD_NOT_FOUND":
      return "No accounting period covers that date.";
    case "FISCAL_YEAR_CLOSED":
      return "That fiscal year is closed.";
    case "FISCAL_YEAR_LOCKED":
      return "Prior fiscal years are locked — switch to the current year to post.";
    case "ACCOUNT_NOT_FOUND":
      return "One or more accounts were not found.";
    case "ACCOUNT_NO_POSTING":
      return "One or more accounts do not allow direct posting.";
    case "ENTRY_NOT_FOUND":
      return "Journal entry not found.";
    case "ENTRY_NOT_POSTED":
      return "Only posted entries can be voided.";
    case "ALREADY_VOIDED":
      return "Entry is already voided.";
    case "JOURNAL_LINE_RECONCILED":
      return "Cannot void — one or more lines are locked by bank reconciliation.";
    case "SEQUENCE_MISSING":
      return "Document sequence could not be allocated.";
    default:
      return "Request failed. Please try again.";
  }
}

export async function createAndPostJournalAction(
  _prev: JournalActionState,
  formData: FormData,
): Promise<JournalActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.JOURNAL_POST_AND_VOID);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const limited = rateLimitMutation(ctx.userId, "journal-post");
  if (!limited.ok) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: `Too many posts. Retry in ${limited.retryAfterSec}s.`,
    };
  }

  const linesRaw = formData.get("linesJson");
  let linesUnknown: unknown = [];
  if (typeof linesRaw === "string") {
    try {
      linesUnknown = JSON.parse(linesRaw);
    } catch {
      return { ok: false, code: "ERROR", error: "Invalid lines payload." };
    }
  }

  const parsed = createAndPostJournalSchema.safeParse({
    entryDate: formData.get("entryDate"),
    description: formData.get("description"),
    idempotencyKey: formData.get("idempotencyKey") || null,
    lines: linesUnknown,
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: "ERROR",
      error: "Please check the journal date, description, and lines.",
    };
  }

  const [y, m, d] = parsed.data.entryDate.split("-").map(Number);
  const entryDate = new Date(Date.UTC(y, m - 1, d));

  try {
    const entry = await createAndPost(ctx, {
      entryDate,
      description: parsed.data.description,
      idempotencyKey: parsed.data.idempotencyKey,
      lines: parsed.data.lines.map((line) => ({
        accountId: line.accountId,
        description: line.description,
        baseDebit: line.baseDebit || "0",
        baseCredit: line.baseCredit || "0",
      })),
    });

    revalidatePath("/journals");
    revalidatePath("/accounts");
    return {
      ok: true,
      message: `Posted ${entry.entryNumber}.`,
      entryNumber: entry.entryNumber,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapJournalError(error) };
  }
}

export async function voidJournalAction(
  _prev: JournalActionState,
  formData: FormData,
): Promise<JournalActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.JOURNAL_POST_AND_VOID);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = voidJournalSchema.safeParse({
    entryId: formData.get("entryId"),
    reason: formData.get("reason") || null,
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid void request." };
  }

  try {
    const result = await voidJournalEntry(ctx, {
      entryId: parsed.data.entryId,
      reason: parsed.data.reason ?? undefined,
    });
    revalidatePath("/journals");
    revalidatePath("/accounts");
    return {
      ok: true,
      message: `Voided ${result.original.entryNumber}; created ${result.reversal.entryNumber}.`,
      entryNumber: result.original.entryNumber,
      reversalNumber: result.reversal.entryNumber,
    };
  } catch (error) {
    return { ok: false, code: "ERROR", error: mapJournalError(error) };
  }
}

export async function setPeriodStatusAction(
  _prev: JournalActionState,
  formData: FormData,
): Promise<JournalActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.PERIOD_OPEN_CLOSE_LOCK);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = setPeriodStatusSchema.safeParse({
    periodId: formData.get("periodId"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid period status change." };
  }

  try {
    const period = await setPeriodStatus(ctx, parsed.data);
    revalidatePath("/journals");
    revalidatePath("/reports");
    return {
      ok: true,
      message: `Period ${period.name} is now ${period.status}.`,
    };
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "PERIOD_NOT_FOUND":
          return { ok: false, code: "ERROR", error: "Period not found." };
        case "FISCAL_YEAR_CLOSED":
          return {
            ok: false,
            code: "ERROR",
            error: "Cannot change periods in a closed fiscal year.",
          };
        case "PERIOD_TRANSITION_INVALID":
          return {
            ok: false,
            code: "ERROR",
            error:
              "Invalid status transition. Flow is OPEN → SOFT_CLOSED → LOCKED (LOCKED is final).",
          };
      }
    }
    return { ok: false, code: "ERROR", error: "Period update failed." };
  }
}

export async function closeFiscalYearAction(
  _prev: JournalActionState,
  formData: FormData,
): Promise<JournalActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.PERIOD_OPEN_CLOSE_LOCK);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = closeFiscalYearSchema.safeParse({
    fiscalYearId: formData.get("fiscalYearId"),
    confirmName: formData.get("confirmName"),
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Confirm the fiscal year name to close." };
  }

  try {
    const previewName = formData.get("expectedName");
    if (
      typeof previewName === "string" &&
      previewName.trim() &&
      parsed.data.confirmName.trim() !== previewName.trim()
    ) {
      return {
        ok: false,
        code: "ERROR",
        error: `Type ${previewName} exactly to confirm close.`,
      };
    }

    const result = await closeFiscalYear(ctx, parsed.data.fiscalYearId);
    revalidatePath("/journals");
    revalidatePath("/reports");
    revalidatePath("/accounts");
    return {
      ok: true,
      entryNumber: result.journalEntryNumber || undefined,
      message: `Closed ${result.fiscalYearName}. Net ${result.netIncome} → RE. Locked ${result.lockedPeriods} periods. Next: ${result.nextFiscalYearName}.`,
    };
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "FISCAL_YEAR_NOT_FOUND":
          return { ok: false, code: "ERROR", error: "Fiscal year not found." };
        case "FISCAL_YEAR_ALREADY_CLOSED":
          return { ok: false, code: "ERROR", error: "Fiscal year is already closed." };
        case "RETAINED_EARNINGS_MISSING":
          return {
            ok: false,
            code: "ERROR",
            error: "Retained Earnings (3200) account is required.",
          };
        case "LAST_PERIOD_LOCKED":
          return {
            ok: false,
            code: "ERROR",
            error: "Last period is LOCKED — cannot post the closing journal.",
          };
        case "CLOSING_UNBALANCED":
          return { ok: false, code: "ERROR", error: "Closing entry does not balance." };
        case "PERIOD_LOCKED":
        case "PERIOD_NOT_OPEN":
          return {
            ok: false,
            code: "ERROR",
            error: "Closing period must be OPEN to post the year-end journal.",
          };
        default:
          return { ok: false, code: "ERROR", error: error.message };
      }
    }
    return { ok: false, code: "ERROR", error: "Year-end close failed." };
  }
}

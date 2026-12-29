import "server-only";

import { cookies } from "next/headers";

import { FISCAL_YEAR_COOKIE } from "@/lib/fiscal-year/constants";
import type {
  WorkspaceFiscalYear,
  WorkspaceFiscalYearOption,
} from "@/lib/fiscal-year/types";
import { prisma } from "@/lib/db/prisma";
import { ensureFiscalCalendar } from "@/lib/services/periodService";

export type { WorkspaceFiscalYear, WorkspaceFiscalYearOption };

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function toDateOnlyIso(date: Date): string {
  return toUtcDate(date).toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * A fiscal year is workspace-locked when it has been closed, or it ends before
 * the current (today-covering) fiscal year starts — i.e. prior years are
 * view-only even if year-end close was never run.
 */
export function isFiscalYearLocked(
  fy: { id: string; isClosed: boolean; endDate: Date },
  current: { id: string; startDate: Date },
): boolean {
  if (fy.isClosed) return true;
  if (fy.id === current.id) return false;
  return toUtcDate(fy.endDate).getTime() < toUtcDate(current.startDate).getTime();
}

/**
 * Resolves the workspace fiscal-year context from cookie + org calendar.
 * Ensures the current FY exists, defaults selection to it, and marks prior
 * years as locked for viewing.
 */
export async function resolveWorkspaceFiscalYear(
  organizationId: string,
  asOf: Date = new Date(),
): Promise<WorkspaceFiscalYear> {
  const current = await ensureFiscalCalendar(organizationId, asOf);

  const years = await prisma.fiscalYear.findMany({
    where: { organizationId },
    orderBy: { startDate: "desc" },
  });

  const cookieStore = await cookies();
  const cookieId = cookieStore.get(FISCAL_YEAR_COOKIE)?.value;
  const selected =
    years.find((fy) => fy.id === cookieId) ??
    years.find((fy) => fy.id === current.id) ??
    current;

  // If cookie pointed at a deleted/foreign id, selected falls back above.
  const options: WorkspaceFiscalYearOption[] = years.map((fy) => ({
    id: fy.id,
    name: fy.name,
    startDate: toDateOnlyIso(fy.startDate),
    endDate: toDateOnlyIso(fy.endDate),
    isClosed: fy.isClosed,
    isLocked: isFiscalYearLocked(fy, current),
  }));

  const isLocked = isFiscalYearLocked(selected, current);

  return {
    id: selected.id,
    name: selected.name,
    startDate: toUtcDate(selected.startDate),
    endDate: toUtcDate(selected.endDate),
    startDateIso: toDateOnlyIso(selected.startDate),
    endDateIso: toDateOnlyIso(selected.endDate),
    isClosed: selected.isClosed,
    isLocked,
    currentId: current.id,
    options,
  };
}

/**
 * As-of date for CoA balances under the selected FY:
 * end of that FY, capped at today when viewing the current open year.
 */
export function balanceAsOfForFiscalYear(
  fy: Pick<WorkspaceFiscalYear, "endDate" | "isLocked" | "id" | "currentId">,
  today: Date = new Date(),
): Date {
  const end = toUtcDate(fy.endDate);
  const day = startOfUtcDay(today);
  if (fy.id === fy.currentId && day.getTime() < end.getTime()) {
    return day;
  }
  return end;
}

/**
 * Rejects posting/voiding into a closed or prior fiscal year.
 * Call after resolving the period for an entry date.
 */
export function assertFiscalYearWritable(period: {
  fiscalYear: { id: string; isClosed: boolean; endDate: Date; startDate: Date; name: string };
}, currentFiscalYear: { id: string; startDate: Date }) {
  if (period.fiscalYear.isClosed) {
    throw new Error("FISCAL_YEAR_CLOSED");
  }
  if (isFiscalYearLocked(period.fiscalYear, currentFiscalYear)) {
    throw new Error("FISCAL_YEAR_LOCKED");
  }
}

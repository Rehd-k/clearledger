import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { PeriodStatus } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";

type DbClient = Prisma.TransactionClient | typeof prisma;

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addMonthsUtc(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()));
}

function lastDayOfMonthUtc(year: number, monthIndex: number): Date {
  // day 0 of next month = last day of monthIndex
  return new Date(Date.UTC(year, monthIndex + 1, 0));
}

/** Allowed manual transitions. LOCKED is terminal (year-end close sets it). */
const ALLOWED_TRANSITIONS: Record<PeriodStatus, PeriodStatus[]> = {
  OPEN: ["SOFT_CLOSED", "LOCKED"],
  SOFT_CLOSED: ["OPEN", "LOCKED"],
  LOCKED: [],
};

/**
 * Ensures a fiscal year covering `asOf` exists with 12 OPEN monthly periods.
 * Uses organization.fiscalYearStartMonth.
 */
export async function ensureFiscalCalendar(
  organizationId: string,
  asOf: Date = new Date(),
  tx: DbClient = prisma,
) {
  const org = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { fiscalYearStartMonth: true, baseCurrency: true },
  });

  const asOfDay = startOfUtcDay(asOf);
  const fyStartMonth = org.fiscalYearStartMonth; // 1-12
  const asOfMonth = asOfDay.getUTCMonth() + 1;
  const asOfYear = asOfDay.getUTCFullYear();

  // Fiscal year label year = calendar year of the FY start that contains asOf
  let fyStartYear = asOfYear;
  if (asOfMonth < fyStartMonth) {
    fyStartYear = asOfYear - 1;
  }

  const fyStart = new Date(Date.UTC(fyStartYear, fyStartMonth - 1, 1));
  // FY ending = last day of the month before next FY start
  const fyEndFixed =
    fyStartMonth === 1
      ? lastDayOfMonthUtc(fyStartYear, 11)
      : lastDayOfMonthUtc(fyStartYear + 1, fyStartMonth - 2);

  const name = `FY ${fyStartYear}`;

  const fiscalYearWhere = { organizationId_name: { organizationId, name } };

  let fiscalYear = await tx.fiscalYear.findUnique({ where: fiscalYearWhere });

  if (!fiscalYear) {
    // Layouts and pages render in parallel and may race to create this row.
    // skipDuplicates (ON CONFLICT DO NOTHING) also keeps an enclosing
    // transaction usable, which catching P2002 would not.
    await tx.fiscalYear.createMany({
      data: [
        {
          organizationId,
          name,
          startDate: fyStart,
          endDate: fyEndFixed,
          isClosed: false,
        },
      ],
      skipDuplicates: true,
    });
    fiscalYear = await tx.fiscalYear.findUniqueOrThrow({ where: fiscalYearWhere });
  }

  if (!fiscalYear.isClosed) {
    const expected = Array.from({ length: 12 }, (_, i) => {
      const periodStart = addMonthsUtc(fyStart, i);
      const periodEnd = lastDayOfMonthUtc(
        periodStart.getUTCFullYear(),
        periodStart.getUTCMonth(),
      );
      return {
        periodNumber: i + 1,
        name: `${periodStart.getUTCFullYear()}-${String(periodStart.getUTCMonth() + 1).padStart(2, "0")}`,
        startDate: periodStart,
        endDate: periodEnd,
      };
    });

    const existingPeriods = await tx.accountingPeriod.findMany({
      where: { organizationId, fiscalYearId: fiscalYear.id },
      select: { name: true, periodNumber: true },
    });
    const calendarComplete =
      existingPeriods.length === 12 &&
      expected.every((period) =>
        existingPeriods.some(
          (row) =>
            row.name === period.name && row.periodNumber === period.periodNumber,
        ),
      );
    if (calendarComplete) {
      return fiscalYear;
    }

    const ignoreUnique = (error: unknown) => {
      const code =
        error && typeof error === "object" && "code" in error
          ? String(error.code)
          : "";
      if (code !== "P2002") throw error;
    };

    // A misnumbered month (for example December stored as period 1) must not
    // block creating the missing month that owns that number.
    for (const period of expected) {
      const named = await tx.accountingPeriod.findFirst({
        where: {
          organizationId,
          fiscalYearId: fiscalYear.id,
          name: period.name,
        },
        select: { id: true, periodNumber: true },
      });
      if (!named || named.periodNumber === period.periodNumber) continue;

      const occupant = await tx.accountingPeriod.findFirst({
        where: {
          organizationId,
          fiscalYearId: fiscalYear.id,
          periodNumber: period.periodNumber,
        },
        select: { id: true },
      });
      if (occupant) continue;

      try {
        await tx.accountingPeriod.update({
          where: { id: named.id },
          data: { periodNumber: period.periodNumber },
        });
      } catch (error) {
        ignoreUnique(error);
      }
    }

    const fiscalYearId = fiscalYear.id;
    const existing = await tx.accountingPeriod.findMany({
      where: { organizationId, fiscalYearId },
      select: { name: true, periodNumber: true },
    });
    const existingNames = new Set(existing.map((period) => period.name));
    const existingNumbers = new Set(existing.map((period) => period.periodNumber));

    const missing = expected.filter(
      (period) =>
        !existingNames.has(period.name) && !existingNumbers.has(period.periodNumber),
    );

    if (missing.length > 0) {
      await tx.accountingPeriod.createMany({
        data: missing.map((period) => ({
          ...period,
          organizationId,
          fiscalYearId,
          status: "OPEN" as const,
        })),
        skipDuplicates: true,
      });
    }
  }

  return fiscalYear;
}

export async function findPeriodForDate(
  organizationId: string,
  entryDate: Date,
  tx: DbClient = prisma,
) {
  await ensureFiscalCalendar(organizationId, entryDate, tx);
  const day = startOfUtcDay(entryDate);

  return tx.accountingPeriod.findFirst({
    where: {
      organizationId,
      startDate: { lte: day },
      endDate: { gte: day },
    },
    include: { fiscalYear: true },
  });
}

export async function listOpenPeriods(organizationId: string) {
  await ensureFiscalCalendar(organizationId);
  return prisma.accountingPeriod.findMany({
    where: { organizationId },
    include: { fiscalYear: true },
    orderBy: [{ startDate: "asc" }],
  });
}

export async function setPeriodStatus(
  ctx: ServiceContext,
  input: { periodId: string; status: PeriodStatus },
) {
  return prisma.$transaction(async (tx) => {
    const period = await tx.accountingPeriod.findFirst({
      where: { id: input.periodId, organizationId: ctx.organizationId },
      include: { fiscalYear: true },
    });
    if (!period) {
      throw new Error("PERIOD_NOT_FOUND");
    }

    if (period.fiscalYear.isClosed) {
      throw new Error("FISCAL_YEAR_CLOSED");
    }

    if (period.status === input.status) {
      return period;
    }

    const allowed = ALLOWED_TRANSITIONS[period.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new Error("PERIOD_TRANSITION_INVALID");
    }

    const updated = await tx.accountingPeriod.update({
      where: { id: period.id },
      data: { status: input.status },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "period.status_change",
        entityType: "AccountingPeriod",
        entityId: period.id,
        beforeState: { status: period.status },
        afterState: { status: updated.status, name: period.name },
      },
      tx,
    );

    return updated;
  });
}

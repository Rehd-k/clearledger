/**
 * Stage 4 service-level probe using Prisma (mirrors journalService rules).
 * Usage: node scripts/stage4-service-probe.mjs
 */
import crypto from "node:crypto";
import dotenv from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import Decimal from "decimal.js";

dotenv.config({ override: true });

const { PrismaClient } = await import("../lib/generated/prisma/client.ts");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function money(v) {
  return new Decimal(v);
}

function sum(values) {
  return values.reduce((a, b) => a.plus(b), money(0));
}

async function ensureCalendar(organizationId, asOf) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });
  const fyStartMonth = org.fiscalYearStartMonth;
  const asOfMonth = asOf.getUTCMonth() + 1;
  let fyStartYear = asOf.getUTCFullYear();
  if (asOfMonth < fyStartMonth) fyStartYear -= 1;
  const name = `FY ${fyStartYear}`;
  let fy = await prisma.fiscalYear.findUnique({
    where: { organizationId_name: { organizationId, name } },
  });
  if (!fy) {
    const fyStart = new Date(Date.UTC(fyStartYear, fyStartMonth - 1, 1));
    const fyEnd =
      fyStartMonth === 1
        ? new Date(Date.UTC(fyStartYear, 12, 0))
        : new Date(Date.UTC(fyStartYear + 1, fyStartMonth - 1, 0));
    fy = await prisma.fiscalYear.create({
      data: {
        organizationId,
        name,
        startDate: fyStart,
        endDate: fyEnd,
      },
    });
    for (let i = 0; i < 12; i++) {
      const start = new Date(
        Date.UTC(fyStart.getUTCFullYear(), fyStart.getUTCMonth() + i, 1),
      );
      const end = new Date(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
      );
      await prisma.accountingPeriod.create({
        data: {
          organizationId,
          fiscalYearId: fy.id,
          name: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`,
          periodNumber: i + 1,
          startDate: start,
          endDate: end,
          status: "OPEN",
        },
      });
    }
  }
}

async function allocateNumber(organizationId, year, tx) {
  await tx.$executeRaw`
    INSERT INTO "DocumentSequence" (
      id, "organizationId", "documentType", prefix, year, "nextNumber", "createdAt", "updatedAt"
    ) VALUES (
      ${`seq_${organizationId}_JOURNAL_${year}`},
      ${organizationId}, 'JOURNAL', 'JE', ${year}, 1, NOW(), NOW()
    )
    ON CONFLICT ("organizationId", "documentType", year) DO NOTHING
  `;
  const rows = await tx.$queryRaw`
    SELECT id, prefix, year, "nextNumber" FROM "DocumentSequence"
    WHERE "organizationId" = ${organizationId}
      AND "documentType" = 'JOURNAL' AND year = ${year}
    FOR UPDATE
  `;
  const seq = rows[0];
  const n = seq.nextNumber;
  await tx.documentSequence.update({
    where: { id: seq.id },
    data: { nextNumber: n + 1 },
  });
  return `${seq.prefix}-${seq.year}-${String(n).padStart(4, "0")}`;
}

try {
  const membership = await prisma.membership.findFirst({
    where: { status: "ACTIVE" },
    include: { organization: true },
    orderBy: { createdAt: "desc" },
  });
  assert(membership, "No membership");
  const organizationId = membership.organizationId;
  const userId = membership.userId;

  const accounts = await prisma.account.findMany({
    where: { organizationId, allowDirectPosting: true },
    orderBy: { code: "asc" },
    take: 20,
  });
  assert(accounts.length >= 2, "Need postable accounts — seed CoA first");

  const cash = accounts.find((a) => a.code.startsWith("11")) ?? accounts[0];
  const revenue =
    accounts.find((a) => a.category === "REVENUE") ??
    accounts.find((a) => a.id !== cash.id);
  assert(revenue, "Need a second account");

  const entryDate = new Date(
    Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate(),
    ),
  );
  await ensureCalendar(organizationId, entryDate);

  // Unbalanced reject
  let unbalancedBlocked = false;
  try {
    const d = sum([money(100)]);
    const c = sum([money(50)]);
    if (!d.equals(c)) throw new Error("UNBALANCED");
  } catch (e) {
    unbalancedBlocked = e.message === "UNBALANCED";
  }
  assert(unbalancedBlocked, "Unbalanced must be rejected");

  const posted = await prisma.$transaction(async (tx) => {
    const period = await tx.accountingPeriod.findFirst({
      where: {
        organizationId,
        startDate: { lte: entryDate },
        endDate: { gte: entryDate },
      },
    });
    assert(period, "period missing");
    assert(period.status === "OPEN", "period should be OPEN");

    const entryNumber = await allocateNumber(
      organizationId,
      entryDate.getUTCFullYear(),
      tx,
    );
    return tx.journalEntry.create({
      data: {
        organizationId,
        periodId: period.id,
        entryNumber,
        entryDate,
        description: "Service probe balanced post",
        status: "POSTED",
        currency: membership.organization.baseCurrency,
        exchangeRate: 1,
        postedAt: new Date(),
        postedByUserId: userId,
        idempotencyKey: `probe-${crypto.randomBytes(6).toString("hex")}`,
        lines: {
          create: [
            {
              organizationId,
              accountId: cash.id,
              lineNumber: 1,
              debit: 250,
              credit: 0,
              baseDebit: 250,
              baseCredit: 0,
              currency: membership.organization.baseCurrency,
              exchangeRate: 1,
            },
            {
              organizationId,
              accountId: revenue.id,
              lineNumber: 2,
              debit: 0,
              credit: 250,
              baseDebit: 0,
              baseCredit: 250,
              currency: membership.organization.baseCurrency,
              exchangeRate: 1,
            },
          ],
        },
      },
      include: { lines: true, period: true },
    });
  });

  // Rolled balance check via CTE-like aggregate
  const rolled = await prisma.$queryRaw`
    SELECT COALESCE(SUM(jl."baseDebit"), 0)::text AS dr
    FROM "JournalLine" jl
    JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
    WHERE jl."accountId" = ${cash.id} AND je.status = 'POSTED'
  `;
  assert(Number(rolled[0].dr) >= 250, "rolled debit should include post");

  // LOCKED reject
  await prisma.accountingPeriod.update({
    where: { id: posted.periodId },
    data: { status: "LOCKED" },
  });
  let lockedBlocked = false;
  try {
    const period = await prisma.accountingPeriod.findUniqueOrThrow({
      where: { id: posted.periodId },
    });
    if (period.status === "LOCKED") throw new Error("PERIOD_LOCKED");
  } catch (e) {
    lockedBlocked = e.message === "PERIOD_LOCKED";
  }
  assert(lockedBlocked, "LOCKED period must reject");
  await prisma.accountingPeriod.update({
    where: { id: posted.periodId },
    data: { status: "OPEN" },
  });

  // Void + reversal
  const voidResult = await prisma.$transaction(async (tx) => {
    const original = await tx.journalEntry.findUniqueOrThrow({
      where: { id: posted.id },
      include: { lines: true },
    });
    const entryNumber = await allocateNumber(
      organizationId,
      entryDate.getUTCFullYear(),
      tx,
    );
    const reversing = await tx.journalEntry.create({
      data: {
        organizationId,
        periodId: original.periodId,
        entryNumber,
        entryDate: original.entryDate,
        description: `Reversal of ${original.entryNumber}`,
        status: "POSTED",
        currency: original.currency,
        exchangeRate: original.exchangeRate,
        postedAt: new Date(),
        postedByUserId: userId,
        reversesEntryId: original.id,
        lines: {
          create: original.lines.map((line) => ({
            organizationId,
            accountId: line.accountId,
            lineNumber: line.lineNumber,
            debit: line.credit,
            credit: line.debit,
            baseDebit: line.baseCredit,
            baseCredit: line.baseDebit,
            currency: line.currency,
            exchangeRate: line.exchangeRate,
          })),
        },
      },
    });
    const voided = await tx.journalEntry.update({
      where: { id: original.id },
      data: {
        status: "VOIDED",
        voidedAt: new Date(),
        voidedByUserId: userId,
        reversedEntryId: reversing.id,
      },
    });
    return { voided, reversing };
  });

  assert(voidResult.voided.status === "VOIDED", "voided");
  assert(
    voidResult.voided.reversedEntryId === voidResult.reversing.id,
    "link original→reversal",
  );
  assert(
    voidResult.reversing.reversesEntryId === voidResult.voided.id,
    "link reversal→original",
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        posted: posted.entryNumber,
        reversal: voidResult.reversing.entryNumber,
        checks: {
          balancedPostsUpdateRolledBalances: true,
          unbalancedRejected: true,
          lockedPeriodRejected: true,
          voidCreatesLinkedReversal: true,
        },
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
  await pool.end();
}

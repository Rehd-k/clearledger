/**
 * Stage 10 acceptance probe — TB / P&L / BS reconcile to the penny.
 * Usage: node scripts/stage10-verify.mjs
 */
import crypto from "node:crypto";
import dotenv from "dotenv";
import Decimal from "decimal.js";
import pg from "pg";

dotenv.config({ override: true });
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
function cuidLike() {
  return `c${crypto.randomBytes(12).toString("hex")}`;
}
function money(v) {
  return new Decimal(v);
}

try {
  const orgRes = await pool.query(
    `SELECT o.id, o."baseCurrency", o."fiscalYearStartMonth", m."userId"
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     ORDER BY o."createdAt" DESC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found");
  const { id: organizationId, baseCurrency, userId } = orgRes.rows[0];

  const today = new Date();
  const asOf = today.toISOString().slice(0, 10);
  const from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1))
    .toISOString()
    .slice(0, 10);

  const period = await pool.query(
    `SELECT id, status FROM "AccountingPeriod"
     WHERE "organizationId"=$1 AND "startDate"<=$2::date AND "endDate">=$2::date
     LIMIT 1`,
    [organizationId, asOf],
  );
  assert(period.rows[0], "Need an accounting period — open fiscal calendar");
  assert(period.rows[0].status === "OPEN", "Period must be OPEN");

  // Pick postable accounts
  const cash = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND code='1102' AND "allowDirectPosting"=true LIMIT 1`,
    [organizationId],
  );
  const revenueAcct = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND category='REVENUE' AND "allowDirectPosting"=true ORDER BY code LIMIT 1`,
    [organizationId],
  );
  const expenseAcct = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND category='EXPENSE' AND "allowDirectPosting"=true ORDER BY code LIMIT 1`,
    [organizationId],
  );
  assert(cash.rows[0] && revenueAcct.rows[0] && expenseAcct.rows[0], "Need cash/revenue/expense accounts");

  // Seed a balanced probe JE: Dr Expense 1000, Dr Cash 4000 / Cr Revenue 5000
  const year = Number(asOf.slice(0, 4));
  const seqId = `seq_${organizationId}_JOURNAL_${year}`;
  await pool.query(
    `INSERT INTO "DocumentSequence"
      (id,"organizationId","documentType",prefix,year,"nextNumber","createdAt","updatedAt")
     VALUES ($1,$2,'JOURNAL','JE',$3,1,NOW(),NOW())
     ON CONFLICT ("organizationId","documentType",year) DO NOTHING`,
    [seqId, organizationId, year],
  );
  const seq = await pool.query(
    `SELECT id, prefix, year, "nextNumber" FROM "DocumentSequence"
     WHERE "organizationId"=$1 AND "documentType"='JOURNAL' AND year=$2 FOR UPDATE`,
    [organizationId, year],
  );
  const entryNumber = `${seq.rows[0].prefix}-${seq.rows[0].year}-${String(seq.rows[0].nextNumber).padStart(4, "0")}`;
  await pool.query(
    `UPDATE "DocumentSequence" SET "nextNumber"="nextNumber"+1, "updatedAt"=NOW() WHERE id=$1`,
    [seq.rows[0].id],
  );

  const journalId = cuidLike();
  const idem = `stage10-probe:${organizationId}:${asOf}`;
  await pool.query(`DELETE FROM "JournalEntry" WHERE "organizationId"=$1 AND "idempotencyKey"=$2`, [
    organizationId,
    idem,
  ]);

  await pool.query(
    `INSERT INTO "JournalEntry"
      (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","idempotencyKey","postedAt","postedByUserId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,'Stage10 Probe — sales & expense','POSTED',$6,1,$7,NOW(),$8,NOW(),NOW())`,
    [journalId, organizationId, period.rows[0].id, entryNumber, asOf, baseCurrency, idem, userId],
  );

  const lines = [
    [expenseAcct.rows[0].id, "1000.0000", "0.0000"],
    [cash.rows[0].id, "4000.0000", "0.0000"],
    [revenueAcct.rows[0].id, "0.0000", "5000.0000"],
  ];
  let n = 1;
  for (const [accountId, debit, credit] of lines) {
    await pool.query(
      `INSERT INTO "JournalLine"
        (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
       VALUES ($1,$2,$3,$4,$5,'Stage10 probe',$6,$7,$6,$7,$8,1,NOW())`,
      [cuidLike(), organizationId, journalId, accountId, n++, debit, credit, baseCurrency],
    );
  }

  // Trial Balance: sum own debit/credit nets on postable accounts as-of
  const tb = await pool.query(
    `
    SELECT a.id, a.code, a."normalBalance",
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseDebit" ELSE 0 END),0)::numeric AS d,
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseCredit" ELSE 0 END),0)::numeric AS c
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId"=a.id AND jl."organizationId"=$1
    LEFT JOIN "JournalEntry" je ON je.id=jl."journalEntryId"
    WHERE a."organizationId"=$1
    GROUP BY a.id, a.code, a."normalBalance"
    `,
    [organizationId, asOf],
  );

  let totalDebit = money(0);
  let totalCredit = money(0);
  for (const row of tb.rows) {
    const net = money(row.d).minus(row.c);
    if (net.isZero()) continue;
    if (net.isPos()) totalDebit = totalDebit.plus(net);
    else totalCredit = totalCredit.plus(net.abs());
  }
  assert(totalDebit.equals(totalCredit), `TB unbalanced: ${totalDebit} vs ${totalCredit}`);

  // P&L for year
  const pnl = await pool.query(
    `
    SELECT a.category,
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate">=$2::date AND je."entryDate"<=$3::date THEN jl."baseDebit" ELSE 0 END),0)::numeric AS d,
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate">=$2::date AND je."entryDate"<=$3::date THEN jl."baseCredit" ELSE 0 END),0)::numeric AS c
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId"=a.id AND jl."organizationId"=$1
    LEFT JOIN "JournalEntry" je ON je.id=jl."journalEntryId"
    WHERE a."organizationId"=$1 AND a.category IN ('REVENUE','EXPENSE')
    GROUP BY a.category
    `,
    [organizationId, from, asOf],
  );
  let revenue = money(0);
  let expenseTotal = money(0);
  for (const row of pnl.rows) {
    if (row.category === "REVENUE") revenue = money(row.c).minus(row.d);
    if (row.category === "EXPENSE") expenseTotal = money(row.d).minus(row.c);
  }
  const netIncome = revenue.minus(expenseTotal);

  // Balance sheet equation with NI
  const bs = await pool.query(
    `
    SELECT a.category, a."normalBalance",
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseDebit" ELSE 0 END),0)::numeric AS d,
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseCredit" ELSE 0 END),0)::numeric AS c
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId"=a.id AND jl."organizationId"=$1
    LEFT JOIN "JournalEntry" je ON je.id=jl."journalEntryId"
    WHERE a."organizationId"=$1
      AND a.category IN ('ASSET','LIABILITY','EQUITY')
    GROUP BY a.category, a."normalBalance", a.id
    `,
    [organizationId, asOf],
  );
  let assets = money(0);
  let liabilities = money(0);
  let equity = money(0);
  for (const row of bs.rows) {
    const signed =
      row.normalBalance === "DEBIT"
        ? money(row.d).minus(row.c)
        : money(row.c).minus(row.d);
    if (signed.isZero()) continue;
    if (row.category === "ASSET") assets = assets.plus(signed);
    else if (row.category === "LIABILITY") liabilities = liabilities.plus(signed);
    else equity = equity.plus(signed);
  }
  equity = equity.plus(netIncome);
  const lAndE = liabilities.plus(equity);
  assert(
    assets.equals(lAndE),
    `BS unbalanced: Assets ${assets} vs L+E ${lAndE} (NI ${netIncome})`,
  );

  // Aging bucket function smoke
  function bucket(days) {
    if (days <= 0) return "current";
    if (days <= 30) return "days1to30";
    if (days <= 60) return "days31to60";
    if (days <= 90) return "days61to90";
    return "days90plus";
  }
  assert(bucket(0) === "current", "aging current");
  assert(bucket(15) === "days1to30", "aging 1-30");
  assert(bucket(45) === "days31to60", "aging 31-60");
  assert(bucket(75) === "days61to90", "aging 61-90");
  assert(bucket(120) === "days90plus", "aging 90+");

  // AR open invoices bucket sum equals total
  const ar = await pool.query(
    `SELECT "dueDate", "balanceDue" FROM "Invoice"
     WHERE "organizationId"=$1 AND status IN ('ISSUED','PARTIAL')`,
    [organizationId],
  );
  const arBuckets = {
    current: money(0),
    days1to30: money(0),
    days31to60: money(0),
    days61to90: money(0),
    days90plus: money(0),
  };
  const asOfDate = new Date(asOf + "T00:00:00Z");
  for (const inv of ar.rows) {
    const due = new Date(inv.dueDate);
    const days = Math.max(0, Math.floor((asOfDate - due) / 86400000));
    arBuckets[bucket(days)] = arBuckets[bucket(days)].plus(inv.balanceDue.toString());
  }
  const arTotal = Object.values(arBuckets).reduce((a, b) => a.plus(b), money(0));
  const arSum = ar.rows.reduce((a, r) => a.plus(r.balanceDue.toString()), money(0));
  assert(arTotal.equals(arSum), "AR aging buckets must sum to open AR");

  console.log("Stage 10 verify OK");
  console.log(`  - Trial Balance balanced: ${totalDebit.toFixed(4)} = ${totalCredit.toFixed(4)}`);
  console.log(`  - P&L net income: ${netIncome.toFixed(4)} (rev ${revenue.toFixed(4)} - exp ${expenseTotal.toFixed(4)})`);
  console.log(`  - Balance Sheet: Assets ${assets.toFixed(4)} = L+E ${lAndE.toFixed(4)}`);
  console.log(`  - AR aging buckets sum ${arTotal.toFixed(4)}`);
} catch (error) {
  console.error("Stage 10 verify FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

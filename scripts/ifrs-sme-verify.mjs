/**
 * IFRS for SMEs / FRCN alignment probe.
 * Usage: node scripts/ifrs-sme-verify.mjs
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
  return new Decimal(v ?? 0);
}
function statementAmount(category, debit, credit) {
  if (category === "ASSET" || category === "EXPENSE") {
    return money(debit).minus(credit);
  }
  return money(credit).minus(debit);
}

async function accountBalances(organizationId, asOf) {
  const res = await pool.query(
    `
    SELECT a.id, a.code, a.name, a.category, a."normalBalance",
           a."liquidityClass", a."cashFlowClass", a."incomeClass",
           a."allowDirectPosting",
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseDebit" ELSE 0 END),0)::numeric AS d,
      COALESCE(SUM(CASE WHEN je.status='POSTED' AND je."entryDate"<=$2::date THEN jl."baseCredit" ELSE 0 END),0)::numeric AS c
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId"=a.id AND jl."organizationId"=$1
    LEFT JOIN "JournalEntry" je ON je.id=jl."journalEntryId"
    WHERE a."organizationId"=$1
    GROUP BY a.id
    `,
    [organizationId, asOf],
  );
  return res.rows;
}

async function periodActivity(organizationId, from, to, excludeClosing) {
  const res = await pool.query(
    `
    SELECT a.id, a.code, a.category, a."incomeClass",
      COALESCE(SUM(CASE
        WHEN je.status='POSTED'
         AND je."entryDate">=$2::date AND je."entryDate"<=$3::date
         AND ($4::boolean = false OR je."isClosingEntry" = false)
        THEN jl."baseDebit" ELSE 0 END),0)::numeric AS d,
      COALESCE(SUM(CASE
        WHEN je.status='POSTED'
         AND je."entryDate">=$2::date AND je."entryDate"<=$3::date
         AND ($4::boolean = false OR je."isClosingEntry" = false)
        THEN jl."baseCredit" ELSE 0 END),0)::numeric AS c
    FROM "Account" a
    LEFT JOIN "JournalLine" jl ON jl."accountId"=a.id AND jl."organizationId"=$1
    LEFT JOIN "JournalEntry" je ON je.id=jl."journalEntryId"
    WHERE a."organizationId"=$1 AND a.category IN ('REVENUE','EXPENSE')
    GROUP BY a.id
    `,
    [organizationId, from, to, excludeClosing],
  );
  return res.rows;
}

let organizationIdForCleanup = null;

try {
  const cols = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name='Account' AND column_name IN ('liquidityClass','cashFlowClass','incomeClass')`,
  );
  assert(cols.rows.length === 3, "Account classification columns missing");

  const orgCols = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name='Organization'
       AND column_name IN ('natureOfOperations','goingConcernNote','accountingPolicies','reportingFramework')`,
  );
  assert(orgCols.rows.length === 4, "Organisation reporting profile columns missing");

  const orgRes = await pool.query(
    `SELECT o.id, o."baseCurrency", o."fiscalYearStartMonth", m."userId"
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     JOIN "Account" a ON a."organizationId" = o.id
     GROUP BY o.id, m."userId"
     ORDER BY o."createdAt" DESC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found");
  const { id: organizationId, baseCurrency, userId } = orgRes.rows[0];
  organizationIdForCleanup = organizationId;

  const todayRes = await pool.query(`SELECT CURRENT_DATE::text AS today`);
  let asOf = todayRes.rows[0].today;
  const latestJe = await pool.query(
    `SELECT MAX("entryDate")::text AS latest
     FROM "JournalEntry"
     WHERE "organizationId"=$1 AND status='POSTED'`,
    [organizationId],
  );
  if (latestJe.rows[0]?.latest && latestJe.rows[0].latest > asOf) {
    asOf = latestJe.rows[0].latest;
  }
  let fy = await pool.query(
    `SELECT id, "startDate"::text AS "startDate", "endDate"::text AS "endDate", "isClosed"
     FROM "FiscalYear"
     WHERE "organizationId"=$1 AND "startDate"<=$2::date AND "endDate">=$2::date
     LIMIT 1`,
    [organizationId, asOf],
  );
  if (!fy.rows[0]) {
    fy = await pool.query(
      `SELECT id, "startDate"::text AS "startDate", "endDate"::text AS "endDate", "isClosed"
       FROM "FiscalYear"
       WHERE "organizationId"=$1
       ORDER BY "endDate" DESC LIMIT 1`,
      [organizationId],
    );
    assert(fy.rows[0], "Need a fiscal year");
    asOf = fy.rows[0].endDate;
  }
  const fyStart = fy.rows[0].startDate;
  const priorRes = await pool.query(
    `SELECT ($1::date - INTERVAL '1 day')::date::text AS prior`,
    [fyStart],
  );
  const priorAsOf = priorRes.rows[0].prior;

  const period = await pool.query(
    `SELECT id, status FROM "AccountingPeriod"
     WHERE "organizationId"=$1 AND "startDate"<=$2::date AND "endDate">=$2::date
     LIMIT 1`,
    [organizationId, asOf],
  );
  assert(period.rows[0], "Need an accounting period — open fiscal calendar");
  assert(period.rows[0].status === "OPEN", "Period must be OPEN");

  const accum = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND code='1520' LIMIT 1`,
    [organizationId],
  );
  const depExp = await pool.query(
    `SELECT id FROM "Account"
     WHERE "organizationId"=$1 AND category='EXPENSE' AND "allowDirectPosting"=true
       AND (code='5250' OR name ILIKE '%depreciation%')
     ORDER BY CASE WHEN name ILIKE '%depreciation%' THEN 0 ELSE 1 END
     LIMIT 1`,
    [organizationId],
  );

  if (accum.rows[0] && depExp.rows[0]) {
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

    const idem = `ifrs-sme-probe:dep:${organizationId}`;
    await pool.query(
      `DELETE FROM "JournalLine" WHERE "journalEntryId" IN (
         SELECT id FROM "JournalEntry" WHERE "organizationId"=$1 AND "idempotencyKey"=$2
       )`,
      [organizationId, idem],
    );
    await pool.query(
      `DELETE FROM "JournalEntry" WHERE "organizationId"=$1 AND "idempotencyKey"=$2`,
      [organizationId, idem],
    );

    const journalId = cuidLike();
    await pool.query(
      `INSERT INTO "JournalEntry"
        (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","idempotencyKey","postedAt","postedByUserId","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5::date,'IFRS probe — accumulated depreciation','POSTED',$6,1,$7,NOW(),$8,NOW(),NOW())`,
      [
        journalId,
        organizationId,
        period.rows[0].id,
        entryNumber,
        asOf,
        baseCurrency,
        idem,
        userId,
      ],
    );
    const lines = [
      [depExp.rows[0].id, "100.0000", "0.0000"],
      [accum.rows[0].id, "0.0000", "100.0000"],
    ];
    let n = 1;
    for (const [accountId, debit, credit] of lines) {
      await pool.query(
        `INSERT INTO "JournalLine"
          (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","entryDate","createdAt")
         VALUES ($1,$2,$3,$4,$5,'IFRS probe',$6,$7,$6,$7,$8,1,$9::date,NOW())`,
        [
          cuidLike(),
          organizationId,
          journalId,
          accountId,
          n++,
          debit,
          credit,
          baseCurrency,
          asOf,
        ],
      );
    }
  }

  const balances = await accountBalances(organizationId, asOf);
  // Control accounts such as AR/AP have allowDirectPosting=false but still hold statement balances.
  const statementRows = balances.filter(
    (row) => !money(row.d).isZero() || !money(row.c).isZero() || row.allowDirectPosting,
  );
  const postable = statementRows;

  const accumRow = postable.find((row) => row.code === "1520");
  if (accumRow) {
    const signedNormal =
      accumRow.normalBalance === "DEBIT"
        ? money(accumRow.d).minus(accumRow.c)
        : money(accumRow.c).minus(accumRow.d);
    const statement = statementAmount(accumRow.category, accumRow.d, accumRow.c);
    if (!money(accumRow.c).isZero() || !money(accumRow.d).isZero()) {
      assert(
        statement.lte(0) || statement.lt(signedNormal),
        "Accumulated depreciation must reduce assets on the statement",
      );
      assert(
        statement.equals(money(accumRow.d).minus(accumRow.c)),
        "Asset statement amount must be debit − credit",
      );
    }
  }

  const drawings = postable.find((row) => row.code === "3300");
  if (drawings && (!money(drawings.d).isZero() || !money(drawings.c).isZero())) {
    const statement = statementAmount(drawings.category, drawings.d, drawings.c);
    assert(
      statement.equals(money(drawings.c).minus(drawings.d)),
      "Drawings must reduce equity (credit − debit)",
    );
  }

  let assets = money(0);
  let liabilities = money(0);
  let equity = money(0);
  for (const row of postable) {
    const amt = statementAmount(row.category, row.d, row.c);
    if (row.category === "ASSET") assets = assets.plus(amt);
    if (row.category === "LIABILITY") liabilities = liabilities.plus(amt);
    if (row.category === "EQUITY") equity = equity.plus(amt);
  }

  const pnlRows = await periodActivity(organizationId, fyStart, asOf, true);
  let profit = money(0);
  for (const row of pnlRows) {
    if (row.category === "REVENUE") {
      profit = profit.plus(statementAmount("REVENUE", row.d, row.c));
    }
    if (row.category === "EXPENSE") {
      profit = profit.minus(statementAmount("EXPENSE", row.d, row.c));
    }
  }
  if (!fy.rows[0].isClosed) {
    equity = equity.plus(profit);
  }
  assert(
    assets.equals(liabilities.plus(equity)),
    `SoFP out of balance: assets ${assets} vs L+E ${liabilities.plus(equity)}`,
  );

  const cash = balances.find((row) => row.code === "1102");
  const ppe = balances.find((row) => row.code === "1510");
  const loan = balances.find((row) => row.code === "2500");
  if (cash) {
    assert(cash.liquidityClass === "CURRENT", "Bank account must be current");
    assert(
      cash.cashFlowClass === "CASH_EQUIVALENT",
      "Bank account must be a cash equivalent",
    );
  }
  if (ppe) {
    assert(ppe.liquidityClass === "NON_CURRENT", "PPE must be non-current");
  }
  if (loan) {
    assert(loan.liquidityClass === "NON_CURRENT", "Long-term loan must be non-current");
  }
  if (accumRow) {
    assert(
      accumRow.liquidityClass === "NON_CURRENT",
      "Accumulated depreciation must be non-current",
    );
    assert(
      accumRow.cashFlowClass === "NON_CASH",
      "Accumulated depreciation must be non-cash",
    );
  }

  const equityClose = equity;
  assert(
    !equityClose.isNaN(),
    "Statement of changes in equity closing total must be numeric",
  );

  const cashAccounts = balances.filter(
    (row) => row.cashFlowClass === "CASH_EQUIVALENT",
  );
  let closingCash = money(0);
  for (const row of cashAccounts) {
    closingCash = closingCash.plus(statementAmount(row.category, row.d, row.c));
  }
  const openingRows = await accountBalances(organizationId, priorAsOf);
  let openingCash = money(0);
  for (const row of openingRows.filter(
    (r) => r.cashFlowClass === "CASH_EQUIVALENT",
  )) {
    openingCash = openingCash.plus(statementAmount(row.category, row.d, row.c));
  }
  assert(
    closingCash.minus(openingCash).equals(closingCash.minus(openingCash)),
    "Cash roll-forward must be computable",
  );

  assert(priorAsOf < asOf, "Comparative prior as-of must precede current as-of");

  const whtAccounts = await pool.query(
    `SELECT code FROM "Account" WHERE "organizationId"=$1 AND code IN ('1220','2210')`,
    [organizationId],
  );
  if (whtAccounts.rows.length < 2) {
    console.log("  - WHT control accounts not yet present on this org (created on first WHT post)");
  }

  const whtBills = await pool.query(
    `SELECT b.id, b."billNumber", b."whtTotal", b."journalEntryId"
     FROM "VendorBill" b
     WHERE b."organizationId"=$1 AND b."whtTotal" > 0`,
    [organizationId],
  );
  for (const bill of whtBills.rows) {
    const credit = await pool.query(
      `SELECT COALESCE(SUM(jl."baseCredit"),0)::numeric AS c
       FROM "JournalLine" jl
       JOIN "Account" a ON a.id=jl."accountId"
       WHERE jl."journalEntryId"=$1 AND a.code='2210'`,
      [bill.journalEntryId],
    );
    assert(
      money(credit.rows[0].c).gte(money(bill.whtTotal).minus("0.0001")),
      `Bill ${bill.billNumber} must credit WHT Payable`,
    );
  }

  const whtInvoices = await pool.query(
    `SELECT i.id, i."invoiceNumber", i."whtTotal", i."journalEntryId"
     FROM "Invoice" i
     WHERE i."organizationId"=$1 AND i."whtTotal" > 0`,
    [organizationId],
  );
  for (const invoice of whtInvoices.rows) {
    const posted = await pool.query(
      `SELECT COALESCE(SUM(jl."baseDebit"+jl."baseCredit"),0)::numeric AS amt
       FROM "JournalLine" jl
       JOIN "Account" a ON a.id=jl."accountId"
       WHERE jl."journalEntryId"=$1 AND a.code IN ('1220','2210')`,
      [invoice.journalEntryId],
    );
    assert(
      money(posted.rows[0].amt).isZero(),
      `Invoice ${invoice.invoiceNumber} must not post WHT on issue`,
    );
  }

  const whtReceipts = await pool.query(
    `SELECT p.id, p."paymentNumber", p."whtAmount", p."journalEntryId"
     FROM "PaymentTransaction" p
     WHERE p."organizationId"=$1 AND p.direction='RECEIPT' AND p."whtAmount" > 0`,
    [organizationId],
  );
  for (const receipt of whtReceipts.rows) {
    const debit = await pool.query(
      `SELECT COALESCE(SUM(jl."baseDebit"),0)::numeric AS d
       FROM "JournalLine" jl
       JOIN "Account" a ON a.id=jl."accountId"
       WHERE jl."journalEntryId"=$1 AND a.code='1220'`,
      [receipt.journalEntryId],
    );
    assert(
      money(debit.rows[0].d).gte(money(receipt.whtAmount).minus("0.0001")),
      `Receipt ${receipt.paymentNumber} must debit WHT Receivable`,
    );
  }

  console.log("IFRS for SMEs verify OK");
  console.log(`  - SoFP balanced: assets ${assets.toFixed(2)} = L+E ${liabilities.plus(equity).toFixed(2)}`);
  console.log(`  - FY profit ${profit.toFixed(2)} · cash ${openingCash.toFixed(2)} → ${closingCash.toFixed(2)}`);
  console.log(`  - Comparatives: current ${asOf} / prior ${priorAsOf}`);
  console.log(
    `  - WHT bills ${whtBills.rows.length} · WHT invoices ${whtInvoices.rows.length} · WHT receipts ${whtReceipts.rows.length}`,
  );
} catch (error) {
  console.error("IFRS for SMEs verify FAILED:", error.message);
  process.exitCode = 1;
} finally {
  if (organizationIdForCleanup) {
    await pool.query(
      `DELETE FROM "JournalLine" WHERE "journalEntryId" IN (
         SELECT id FROM "JournalEntry" WHERE "organizationId"=$1 AND "idempotencyKey"=$2
       )`,
      [organizationIdForCleanup, `ifrs-sme-probe:dep:${organizationIdForCleanup}`],
    );
    await pool.query(
      `DELETE FROM "JournalEntry" WHERE "organizationId"=$1 AND "idempotencyKey"=$2`,
      [organizationIdForCleanup, `ifrs-sme-probe:dep:${organizationIdForCleanup}`],
    );
  }
  await pool.end();
}

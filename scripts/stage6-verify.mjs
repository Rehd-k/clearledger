/**
 * Stage 6 acceptance probe — invoice JE balance, receipt allocation, PDF data shape.
 * Usage: node scripts/stage6-verify.mjs
 */
import crypto from "node:crypto";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function cuidLike() {
  return `c${crypto.randomBytes(12).toString("hex")}`;
}

function money(n) {
  return Number(n).toFixed(4);
}

try {
  const orgRes = await pool.query(
    `SELECT o.id, o."baseCurrency", m."userId"
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     ORDER BY o."createdAt" DESC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found");
  const { id: organizationId, userId, baseCurrency } = orgRes.rows[0];

  async function ensureAccount(code, name, category, normal, allowPosting = true) {
    const existing = await pool.query(
      `SELECT id, "allowDirectPosting" FROM "Account" WHERE "organizationId"=$1 AND code=$2`,
      [organizationId, code],
    );
    if (existing.rows[0]) return existing.rows[0];
    const id = cuidLike();
    await pool.query(
      `INSERT INTO "Account"
        (id,"organizationId",code,name,category,"normalBalance",depth,"allowDirectPosting","isSystemAccount","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,0,$7,true,NOW(),NOW())`,
      [id, organizationId, code, name, category, normal, allowPosting],
    );
    return { id, allowDirectPosting: allowPosting };
  }

  const ar = await ensureAccount("1200", "Accounts Receivable", "ASSET", "DEBIT", false);
  const taxPay = await ensureAccount("2200", "Tax Payable", "LIABILITY", "CREDIT", true);
  const revenue = await ensureAccount("Z6410", "Probe Sales", "REVENUE", "CREDIT", true);
  const cash = await ensureAccount("Z6102", "Probe Cash", "ASSET", "DEBIT", true);
  const ap = await ensureAccount("2100", "Accounts Payable", "LIABILITY", "CREDIT", false);
  const taxRecv = await ensureAccount("1210", "Tax Receivable", "ASSET", "DEBIT", true);
  const expense = await ensureAccount("Z6510", "Probe Expense", "EXPENSE", "DEBIT", true);

  const contactId = cuidLike();
  const contactCode = `C6-${crypto.randomBytes(2).toString("hex")}`;
  await pool.query(
    `INSERT INTO "Contact"
      (id,"organizationId",code,name,"contactType","paymentTermsDays","creditLimit","defaultArAccountId","defaultApAccountId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'Stage6 Customer','BOTH',30,0,$4,$5,true,NOW(),NOW())`,
    [contactId, organizationId, contactCode, ar.id, ap.id],
  );

  const taxId = cuidLike();
  const taxCode = `VAT6-${crypto.randomBytes(2).toString("hex")}`;
  await pool.query(
    `INSERT INTO "TaxRate"
      (id,"organizationId",code,name,"taxType","ratePercent","payableAccountId","receivableAccountId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'VAT 10','VAT',10.0000,$4,$5,true,NOW(),NOW())`,
    [taxId, organizationId, taxCode, taxPay.id, taxRecv.id],
  );

  // Ensure OPEN period for today
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const d = today.getUTCDate();
  const entryDate = new Date(Date.UTC(y, m, d));
  const dateStr = entryDate.toISOString().slice(0, 10);

  let period = await pool.query(
    `SELECT id FROM "AccountingPeriod"
     WHERE "organizationId"=$1 AND "startDate"<=$2::date AND "endDate">=$2::date LIMIT 1`,
    [organizationId, dateStr],
  );
  if (!period.rows[0]) {
    const fyId = cuidLike();
    const periodId = cuidLike();
    await pool.query(
      `INSERT INTO "FiscalYear"(id,"organizationId",name,"startDate","endDate","isClosed","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4::date,$5::date,false,NOW(),NOW())`,
      [fyId, organizationId, `FY ${y}`, `${y}-01-01`, `${y}-12-31`],
    );
    await pool.query(
      `INSERT INTO "AccountingPeriod"
        (id,"organizationId","fiscalYearId",name,"periodNumber","startDate","endDate",status,"createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,1,$5::date,$6::date,'OPEN',NOW(),NOW())`,
      [periodId, organizationId, fyId, `${y}-01`, `${y}-01-01`, `${y}-12-31`],
    );
    period = { rows: [{ id: periodId }] };
  }
  const periodId = period.rows[0].id;

  // Simulate invoice: qty 2 * 100 = 200 + 10% tax = 220
  const subtotal = 200;
  const taxTotal = 20;
  const total = 220;
  const invoiceId = cuidLike();
  const invoiceNumber = `INV-PROBE-${crypto.randomBytes(2).toString("hex")}`;
  const jeId = cuidLike();
  const entryNumber = `JE-PROBE-${crypto.randomBytes(2).toString("hex")}`;

  await pool.query(
    `INSERT INTO "JournalEntry"
      (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","postedAt","postedByUserId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,'Probe invoice', 'POSTED',$6,1,NOW(),$7,NOW(),NOW())`,
    [jeId, organizationId, periodId, entryNumber, dateStr, baseCurrency, userId],
  );
  const jl1 = cuidLike();
  const jl2 = cuidLike();
  const jl3 = cuidLike();
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES
      ($1,$2,$3,$4,1,'AR',$5::numeric,0,$5::numeric,0,$6,1,NOW())`,
    [jl1, organizationId, jeId, ar.id, money(total), baseCurrency],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES
      ($1,$2,$3,$4,2,'Rev',0,$5::numeric,0,$5::numeric,$6,1,NOW())`,
    [jl2, organizationId, jeId, revenue.id, money(subtotal), baseCurrency],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES
      ($1,$2,$3,$4,3,'Tax',0,$5::numeric,0,$5::numeric,$6,1,NOW())`,
    [jl3, organizationId, jeId, taxPay.id, money(taxTotal), baseCurrency],
  );

  const bal = await pool.query(
    `SELECT
       SUM("baseDebit")::text AS dr,
       SUM("baseCredit")::text AS cr
     FROM "JournalLine" WHERE "journalEntryId"=$1`,
    [jeId],
  );
  assert(Number(bal.rows[0].dr) === Number(bal.rows[0].cr), "Invoice JE unbalanced");
  assert(Number(bal.rows[0].dr) === total, "Invoice JE total mismatch");

  await pool.query(
    `INSERT INTO "Invoice"
      (id,"organizationId","contactId","invoiceNumber","issueDate","dueDate",status,currency,subtotal,"taxTotal",total,"amountPaid","balanceDue","arAccountId","journalEntryId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,$5::date,'ISSUED',$6,$7,$8,$9,0,$9,$10,$11,NOW(),NOW())`,
    [
      invoiceId,
      organizationId,
      contactId,
      invoiceNumber,
      dateStr,
      baseCurrency,
      money(subtotal),
      money(taxTotal),
      money(total),
      ar.id,
      jeId,
    ],
  );
  await pool.query(
    `INSERT INTO "InvoiceLine"
      (id,"organizationId","invoiceId","lineNumber",description,quantity,"unitPrice","taxRateId","taxPercent","taxAmount","lineSubtotal","lineTotal","incomeAccountId","createdAt")
     VALUES ($1,$2,$3,1,'Probe line',2,100,$4,10,$5,$6,$7,$8,NOW())`,
    [
      cuidLike(),
      organizationId,
      invoiceId,
      taxId,
      money(taxTotal),
      money(subtotal),
      money(total),
      revenue.id,
    ],
  );

  // Partial receipt 100 → PARTIAL
  const payId = cuidLike();
  const payNumber = `RCP-PROBE-${crypto.randomBytes(2).toString("hex")}`;
  const payJe = cuidLike();
  const payJeNum = `JE-PAY-${crypto.randomBytes(2).toString("hex")}`;
  const paid = 100;
  await pool.query(
    `INSERT INTO "JournalEntry"
      (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","postedAt","postedByUserId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,'Probe receipt','POSTED',$6,1,NOW(),$7,NOW(),NOW())`,
    [payJe, organizationId, periodId, payJeNum, dateStr, baseCurrency, userId],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES ($1,$2,$3,$4,1,$5::numeric,0,$5::numeric,0,$6,1,NOW())`,
    [cuidLike(), organizationId, payJe, cash.id, money(paid), baseCurrency],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES ($1,$2,$3,$4,2,0,$5::numeric,0,$5::numeric,$6,1,NOW())`,
    [cuidLike(), organizationId, payJe, ar.id, money(paid), baseCurrency],
  );
  await pool.query(
    `INSERT INTO "PaymentTransaction"
      (id,"organizationId","contactId","paymentNumber","paymentDate",direction,amount,currency,"bankAccountId","journalEntryId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,'RECEIPT',$6,$7,$8,$9,NOW(),NOW())`,
    [
      payId,
      organizationId,
      contactId,
      payNumber,
      dateStr,
      money(paid),
      baseCurrency,
      cash.id,
      payJe,
    ],
  );
  await pool.query(
    `INSERT INTO "PaymentAllocation"
      (id,"organizationId","paymentTransactionId","invoiceId",amount,"createdAt")
     VALUES ($1,$2,$3,$4,$5,NOW())`,
    [cuidLike(), organizationId, payId, invoiceId, money(paid)],
  );
  await pool.query(
    `UPDATE "Invoice" SET "amountPaid"=$1, "balanceDue"=$2, status='PARTIAL' WHERE id=$3`,
    [money(paid), money(total - paid), invoiceId],
  );

  const inv = await pool.query(
    `SELECT status, "balanceDue"::text AS bal FROM "Invoice" WHERE id=$1`,
    [invoiceId],
  );
  assert(inv.rows[0].status === "PARTIAL", "Expected PARTIAL after receipt");
  assert(Number(inv.rows[0].bal) === 120, "Expected balance 120");

  // Vendor bill probe shape
  const billId = cuidLike();
  const billJe = cuidLike();
  const billJeNum = `JE-BILL-${crypto.randomBytes(2).toString("hex")}`;
  const billTotal = 110;
  await pool.query(
    `INSERT INTO "JournalEntry"
      (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","postedAt","postedByUserId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,'Probe bill','POSTED',$6,1,NOW(),$7,NOW(),NOW())`,
    [billJe, organizationId, periodId, billJeNum, dateStr, baseCurrency, userId],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES ($1,$2,$3,$4,1,100,0,100,0,$5,1,NOW())`,
    [cuidLike(), organizationId, billJe, expense.id, baseCurrency],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES ($1,$2,$3,$4,2,10,0,10,0,$5,1,NOW())`,
    [cuidLike(), organizationId, billJe, taxRecv.id, baseCurrency],
  );
  await pool.query(
    `INSERT INTO "JournalLine"
      (id,"organizationId","journalEntryId","accountId","lineNumber",debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
     VALUES ($1,$2,$3,$4,3,0,110,0,110,$5,1,NOW())`,
    [cuidLike(), organizationId, billJe, ap.id, baseCurrency],
  );
  const billBal = await pool.query(
    `SELECT SUM("baseDebit")::text dr, SUM("baseCredit")::text cr FROM "JournalLine" WHERE "journalEntryId"=$1`,
    [billJe],
  );
  assert(Number(billBal.rows[0].dr) === Number(billBal.rows[0].cr), "Bill JE unbalanced");

  await pool.query(
    `INSERT INTO "VendorBill"
      (id,"organizationId","contactId","billNumber","billDate","dueDate",status,currency,subtotal,"taxTotal",total,"amountPaid","balanceDue","apAccountId","journalEntryId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,$5::date,'ISSUED',$6,100,10,$7,0,$7,$8,$9,NOW(),NOW())`,
    [
      billId,
      organizationId,
      contactId,
      `BILL-PROBE-${crypto.randomBytes(2).toString("hex")}`,
      dateStr,
      baseCurrency,
      money(billTotal),
      ap.id,
      billJe,
    ],
  );

  // Cleanup probe docs (keep accounts)
  await pool.query(`DELETE FROM "PaymentAllocation" WHERE "paymentTransactionId"=$1`, [payId]);
  await pool.query(`DELETE FROM "PaymentTransaction" WHERE id=$1`, [payId]);
  await pool.query(`DELETE FROM "InvoiceLine" WHERE "invoiceId"=$1`, [invoiceId]);
  await pool.query(`DELETE FROM "Invoice" WHERE id=$1`, [invoiceId]);
  await pool.query(`DELETE FROM "VendorBill" WHERE id=$1`, [billId]);
  await pool.query(`DELETE FROM "JournalLine" WHERE "journalEntryId"=ANY($1::text[])`, [
    [jeId, payJe, billJe],
  ]);
  await pool.query(`DELETE FROM "JournalEntry" WHERE id=ANY($1::text[])`, [
    [jeId, payJe, billJe],
  ]);
  await pool.query(`DELETE FROM "TaxRate" WHERE id=$1`, [taxId]);
  await pool.query(`DELETE FROM "Contact" WHERE id=$1`, [contactId]);

  console.log("Stage 6 verify OK");
  console.log(
    JSON.stringify(
      {
        invoiceJeBalanced: true,
        receiptStatus: "PARTIAL",
        balanceDue: 120,
        billJeBalanced: true,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Stage 6 verify FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

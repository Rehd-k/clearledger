/**
 * Stage 5 acceptance probe — TaxRate, Contact, CatalogItem + GL links.
 * Usage: node scripts/stage5-verify.mjs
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

try {
  const orgRes = await pool.query(
    `SELECT o.id
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     ORDER BY o."createdAt" DESC
     LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization/membership found.");
  const organizationId = orgRes.rows[0].id;

  // Ensure postable liability + asset + revenue + expense accounts
  async function ensureAccount(code, name, category, normalBalance) {
    const existing = await pool.query(
      `SELECT id FROM "Account" WHERE "organizationId" = $1 AND code = $2`,
      [organizationId, code],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const id = cuidLike();
    await pool.query(
      `INSERT INTO "Account"
        (id,"organizationId",code,name,category,"normalBalance",depth,"allowDirectPosting","isSystemAccount","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,0,true,false,NOW(),NOW())`,
      [id, organizationId, code, name, category, normalBalance],
    );
    return id;
  }

  const payableId = await ensureAccount("Z2200", "Probe Tax Payable", "LIABILITY", "CREDIT");
  const receivableId = await ensureAccount("Z1210", "Probe Tax Receivable", "ASSET", "DEBIT");
  const arId = await ensureAccount("Z1200", "Probe AR", "ASSET", "DEBIT");
  const apId = await ensureAccount("Z2100", "Probe AP", "LIABILITY", "CREDIT");
  const incomeId = await ensureAccount("Z4100", "Probe Income", "REVENUE", "CREDIT");
  const expenseId = await ensureAccount("Z5100", "Probe Expense", "EXPENSE", "DEBIT");

  const taxId = cuidLike();
  const taxCode = `VAT-${crypto.randomBytes(3).toString("hex")}`;
  await pool.query(
    `INSERT INTO "TaxRate"
      (id,"organizationId",code,name,"taxType","ratePercent","payableAccountId","receivableAccountId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'VAT Probe','VAT',7.5000,$4,$5,true,NOW(),NOW())`,
    [taxId, organizationId, taxCode, payableId, receivableId],
  );

  const contactId = cuidLike();
  const contactCode = `C-${crypto.randomBytes(3).toString("hex")}`;
  await pool.query(
    `INSERT INTO "Contact"
      (id,"organizationId",code,name,"contactType",email,"paymentTermsDays","creditLimit","defaultArAccountId","defaultApAccountId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'Acme Customer','CUSTOMER','acme@example.com',30,100000.0000,$4,$5,true,NOW(),NOW())`,
    [contactId, organizationId, contactCode, arId, apId],
  );

  const vendorId = cuidLike();
  const vendorCode = `V-${crypto.randomBytes(3).toString("hex")}`;
  await pool.query(
    `INSERT INTO "Contact"
      (id,"organizationId",code,name,"contactType","paymentTermsDays","creditLimit","defaultApAccountId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'Supply Co','VENDOR',45,0.0000,$4,true,NOW(),NOW())`,
    [vendorId, organizationId, vendorCode, apId],
  );

  const itemId = cuidLike();
  const sku = `SKU-${crypto.randomBytes(3).toString("hex")}`;
  await pool.query(
    `INSERT INTO "CatalogItem"
      (id,"organizationId",sku,name,"itemType","unitPrice","incomeAccountId","expenseAccountId","defaultTaxRateId","isActive","createdAt","updatedAt")
     VALUES ($1,$2,$3,'Consulting Hour','SERVICE',15000.0000,$4,$5,$6,true,NOW(),NOW())`,
    [itemId, organizationId, sku, incomeId, expenseId, taxId],
  );

  const taxCheck = await pool.query(
    `SELECT t.code, t."ratePercent"::text AS rate, p.code AS payable, r.code AS receivable
     FROM "TaxRate" t
     JOIN "Account" p ON p.id = t."payableAccountId"
     JOIN "Account" r ON r.id = t."receivableAccountId"
     WHERE t.id = $1`,
    [taxId],
  );
  assert(taxCheck.rows[0]?.payable === "Z2200", "Tax payable link missing");
  assert(taxCheck.rows[0]?.receivable === "Z1210", "Tax receivable link missing");

  const contacts = await pool.query(
    `SELECT "contactType" FROM "Contact" WHERE id = ANY($1::text[])`,
    [[contactId, vendorId]],
  );
  assert(contacts.rows.length === 2, "Expected customer + vendor");

  const itemCheck = await pool.query(
    `SELECT i.sku, inc.code AS income, exp.code AS expense, tr.code AS tax
     FROM "CatalogItem" i
     JOIN "Account" inc ON inc.id = i."incomeAccountId"
     JOIN "Account" exp ON exp.id = i."expenseAccountId"
     JOIN "TaxRate" tr ON tr.id = i."defaultTaxRateId"
     WHERE i.id = $1`,
    [itemId],
  );
  assert(itemCheck.rows[0]?.income === "Z4100", "Income GL map missing");
  assert(itemCheck.rows[0]?.expense === "Z5100", "Expense GL map missing");
  assert(itemCheck.rows[0]?.tax === taxCode, "Default tax map missing");

  // Cleanup probe rows (accounts left — harmless probe codes)
  await pool.query(`DELETE FROM "CatalogItem" WHERE id = $1`, [itemId]);
  await pool.query(`DELETE FROM "Contact" WHERE id = ANY($1::text[])`, [
    [contactId, vendorId],
  ]);
  await pool.query(`DELETE FROM "TaxRate" WHERE id = $1`, [taxId]);

  console.log("Stage 5 verify OK");
  console.log(
    JSON.stringify(
      {
        taxRate: taxCheck.rows[0],
        contacts: contacts.rows.map((r) => r.contactType),
        catalogItem: itemCheck.rows[0],
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Stage 5 verify FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

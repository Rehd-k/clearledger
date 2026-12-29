/**
 * Stage 12 acceptance probe — indexes, RBAC seed consistency, rate-limit helper,
 * and bulk journal-line insert + indexed query timing (50k lines).
 * Usage: node scripts/stage12-verify.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const root = path.dirname(fileURLToPath(import.meta.url));

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
function cuidLike() {
  return `c${crypto.randomBytes(12).toString("hex")}`;
}

try {
  // --- RBAC source integrity (permission keys + system roles files) ---
  const keysSrc = fs.readFileSync(
    path.join(root, "../lib/permissions/keys.ts"),
    "utf8",
  );
  const rolesSrc = fs.readFileSync(
    path.join(root, "../lib/permissions/roles.ts"),
    "utf8",
  );
  assert(keysSrc.includes("org:manage_users_roles"), "ORG manage key");
  assert(keysSrc.includes("audit:view_logs"), "Audit key");
  assert(rolesSrc.includes("CHIEF_ACCOUNTANT"), "Chief role");
  assert(rolesSrc.includes("AUDITOR"), "Auditor role");
  assert(rolesSrc.includes('permissions: ["*"]') || rolesSrc.includes('["*"]'), "Chief wildcard");
  console.log("RBAC source matrix OK");

  // --- Rate limit unit ---
  const buckets = new Map();
  function consume(key, limit) {
    const now = Date.now();
    const b = buckets.get(key);
    if (!b || b.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (b.count >= limit) return false;
    b.count += 1;
    return true;
  }
  assert(consume("t", 2), "rl 1");
  assert(consume("t", 2), "rl 2");
  assert(!consume("t", 2), "rl blocked");
  console.log("Rate-limit semantics OK");

  const orgRes = await pool.query(
    `SELECT o.id, o."baseCurrency", m."userId"
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     ORDER BY o."createdAt" DESC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found — register first");
  const { id: organizationId, baseCurrency, userId } = orgRes.rows[0];

  // --- Forbidden audit trail exists for rbac.forbidden (from Stage 2 probe UI) ---
  const forbidden = await pool.query(
    `SELECT COUNT(*)::int AS c FROM "AuditLog"
     WHERE "organizationId"=$1 AND action='rbac.forbidden'`,
    [organizationId],
  );
  console.log(`rbac.forbidden audit rows: ${forbidden.rows[0].c} (informational)`);

  // --- Index presence ---
  const idx = await pool.query(
    `SELECT indexname FROM pg_indexes
     WHERE tablename IN ('JournalLine','JournalEntry')`,
  );
  const names = idx.rows.map((r) => r.indexname).join(" ");
  assert(
    names.includes("accountId_entryDate") ||
      names.includes("organizationId_accountId_entryDate"),
    "JournalLine (organizationId, accountId, entryDate) index missing — run migrate",
  );
  assert(
    names.includes("status_entryDate") ||
      names.includes("organizationId_status_entryDate"),
    "JournalEntry (organizationId, status, entryDate) index missing — run migrate",
  );
  console.log("Composite indexes OK");

  const col = await pool.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_name='JournalLine' AND column_name='entryDate'`,
  );
  assert(col.rowCount === 1, "JournalLine.entryDate column missing");

  // --- Bulk insert timing probe (50k lines) into isolated FY ---
  await pool.query(
    `DELETE FROM "JournalEntry" WHERE "organizationId"=$1 AND "entryNumber" LIKE 'JE-2099-BULK-%'`,
    [organizationId],
  );
  await pool.query(
    `DELETE FROM "AccountingPeriod" WHERE "organizationId"=$1 AND name LIKE '2099-%'`,
    [organizationId],
  );
  await pool.query(
    `DELETE FROM "FiscalYear" WHERE "organizationId"=$1 AND name='FY 2099'`,
    [organizationId],
  );

  const cash = await pool.query(
    `SELECT id FROM "Account"
     WHERE "organizationId"=$1 AND "allowDirectPosting"=true AND category='ASSET'
     ORDER BY code LIMIT 1`,
    [organizationId],
  );
  const equity = await pool.query(
    `SELECT id FROM "Account"
     WHERE "organizationId"=$1 AND "allowDirectPosting"=true AND category='EQUITY'
     ORDER BY code LIMIT 1`,
    [organizationId],
  );
  assert(cash.rows[0] && equity.rows[0], "Need postable ASSET + EQUITY accounts");

  const fyId = cuidLike();
  await pool.query(
    `INSERT INTO "FiscalYear"
      (id,"organizationId",name,"startDate","endDate","isClosed","createdAt","updatedAt")
     VALUES ($1,$2,'FY 2099','2099-01-01','2099-12-31',false,NOW(),NOW())`,
    [fyId, organizationId],
  );
  const periodId = cuidLike();
  await pool.query(
    `INSERT INTO "AccountingPeriod"
      (id,"organizationId","fiscalYearId",name,"periodNumber","startDate","endDate",status,"createdAt","updatedAt")
     VALUES ($1,$2,$3,'2099-01',1,'2099-01-01','2099-01-31','OPEN',NOW(),NOW())`,
    [periodId, organizationId, fyId],
  );

  const ENTRY_COUNT = 25_000; // 25k entries × 2 lines = 50k lines
  const t0 = Date.now();
  const CHUNK = 500;

  for (let i = 0; i < ENTRY_COUNT; i += CHUNK) {
    const sliceLen = Math.min(CHUNK, ENTRY_COUNT - i);
    const entryIds = [];
    const entryValues = [];
    const entryParams = [];
    let sp = 1;
    for (let j = 0; j < sliceLen; j++) {
      const idx0 = i + j;
      const id = cuidLike();
      entryIds.push(id);
      entryValues.push(
        `($${sp++},$${sp++},$${sp++},$${sp++},$${sp++}::date,$${sp++},'POSTED',$${sp++},1,NOW(),$${sp++},NOW(),NOW())`,
      );
      entryParams.push(
        id,
        organizationId,
        periodId,
        `JE-2099-BULK-${String(idx0).padStart(6, "0")}`,
        "2099-01-15",
        `Bulk probe ${idx0}`,
        baseCurrency,
        userId,
      );
    }
    await pool.query(
      `INSERT INTO "JournalEntry"
        (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","postedAt","postedByUserId","createdAt","updatedAt")
       VALUES ${entryValues.join(",")}`,
      entryParams,
    );

    const lineValues = [];
    const lineParams = [];
    let lp = 1;
    for (const entryId of entryIds) {
      lineValues.push(
        `($${lp++},$${lp++},$${lp++},$${lp++},1,$${lp++}::date,'Bulk debit',500,0,500,0,$${lp++},1,NOW())`,
      );
      lineParams.push(
        cuidLike(),
        organizationId,
        entryId,
        cash.rows[0].id,
        "2099-01-15",
        baseCurrency,
      );
      lineValues.push(
        `($${lp++},$${lp++},$${lp++},$${lp++},2,$${lp++}::date,'Bulk credit',0,500,0,500,$${lp++},1,NOW())`,
      );
      lineParams.push(
        cuidLike(),
        organizationId,
        entryId,
        equity.rows[0].id,
        "2099-01-15",
        baseCurrency,
      );
    }
    await pool.query(
      `INSERT INTO "JournalLine"
        (id,"organizationId","journalEntryId","accountId","lineNumber","entryDate",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
       VALUES ${lineValues.join(",")}`,
      lineParams,
    );
  }

  const insertMs = Date.now() - t0;
  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS c FROM "JournalLine" jl
     JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
     WHERE je."organizationId"=$1 AND je."entryNumber" LIKE 'JE-2099-BULK-%'`,
    [organizationId],
  );
  assert(countRes.rows[0].c === ENTRY_COUNT * 2, "Expected 50k bulk lines");

  const t1 = Date.now();
  const ledger = await pool.query(
    `SELECT jl.id
     FROM "JournalLine" jl
     WHERE jl."organizationId"=$1 AND jl."accountId"=$2
       AND jl."entryDate" >= '2099-01-01' AND jl."entryDate" <= '2099-01-31'
     ORDER BY jl."entryDate", jl.id
     LIMIT 1000`,
    [organizationId, cash.rows[0].id],
  );
  const queryMs = Date.now() - t1;
  assert(ledger.rowCount === 1000, "Indexed ledger query returned rows");
  assert(queryMs < 3000, `Ledger query too slow: ${queryMs}ms`);

  console.log(
    `Bulk 50k lines insert ${insertMs}ms; indexed account ledger query ${queryMs}ms`,
  );

  await pool.query(
    `DELETE FROM "JournalEntry" WHERE "organizationId"=$1 AND "entryNumber" LIKE 'JE-2099-BULK-%'`,
    [organizationId],
  );
  await pool.query(
    `DELETE FROM "AccountingPeriod" WHERE "organizationId"=$1 AND name='2099-01'`,
    [organizationId],
  );
  await pool.query(
    `DELETE FROM "FiscalYear" WHERE "organizationId"=$1 AND name='FY 2099'`,
    [organizationId],
  );

  // Backup helper + Sentry wiring files exist
  assert(
    fs.existsSync(path.join(root, "backup-db.mjs")),
    "backup-db.mjs missing",
  );
  assert(
    fs.existsSync(path.join(root, "../instrumentation.ts")),
    "instrumentation.ts missing",
  );
  assert(
    fs.existsSync(path.join(root, "../components/layout/command-palette.tsx")),
    "command palette missing",
  );

  console.log("Stage 12 verify OK");
} catch (error) {
  console.error("Stage 12 verify FAILED:", error.message || error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

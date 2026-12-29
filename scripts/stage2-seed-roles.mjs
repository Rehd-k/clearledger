import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });

const SYSTEM_ROLES = [
  { name: "CHIEF_ACCOUNTANT", permissions: ["*"] },
  {
    name: "ACCOUNTANT",
    permissions: [
      "coa:view",
      "coa:create_edit_nest",
      "journal:create_draft",
      "journal:post_and_void",
      "sales:view",
      "sales:invoice_and_receipt",
      "purchases:view",
      "purchases:bills_and_pay",
      "banking:view",
      "banking:reconcile",
      "payroll:totals_only",
      "reports:financial_statements",
    ],
  },
  {
    name: "ASSISTANT_ACCOUNTANT",
    permissions: [
      "coa:view",
      "journal:create_draft",
      "sales:view",
      "sales:invoice_and_receipt",
      "purchases:view",
      "purchases:bills_and_pay",
      "banking:view",
      "banking:draft",
      "reports:limited",
    ],
  },
  {
    name: "PAYROLL_OFFICER",
    permissions: [
      "coa:view",
      "payroll:view",
      "payroll:view_and_process",
      "reports:payroll",
    ],
  },
  {
    name: "AR_CLERK",
    permissions: [
      "coa:view",
      "sales:view",
      "sales:invoice_and_receipt",
      "reports:aging",
    ],
  },
  {
    name: "AP_CLERK",
    permissions: [
      "coa:view",
      "purchases:view",
      "purchases:bills_and_pay",
      "reports:aging",
    ],
  },
  {
    name: "AUDITOR",
    permissions: [
      "coa:view",
      "sales:view",
      "purchases:view",
      "banking:view",
      "payroll:view",
      "reports:financial_statements",
      "reports:aging",
      "reports:export",
      "audit:view_logs",
      "audit:export",
    ],
  },
  {
    name: "VIEWER",
    permissions: [
      "coa:view",
      "sales:view",
      "purchases:view",
      "banking:view",
      "reports:limited",
    ],
  },
];

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  const orgs = await client.query(`SELECT id, name FROM "Organization"`);
  for (const org of orgs.rows) {
    for (const role of SYSTEM_ROLES) {
      await client.query(
        `INSERT INTO "Role" (id, "organizationId", name, "isSystemRole", permissions, "createdAt", "updatedAt")
         VALUES (concat('role_', substr(md5(random()::text), 1, 16)), $1, $2, true, $3, NOW(), NOW())
         ON CONFLICT ("organizationId", name)
         DO UPDATE SET permissions = EXCLUDED.permissions, "updatedAt" = NOW()`,
        [org.id, role.name, role.permissions],
      );
    }
    console.log(`seeded roles for ${org.name}`);
  }
  console.log(JSON.stringify({ ok: true, organizations: orgs.rowCount }));
} catch (error) {
  console.error(
    JSON.stringify({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}

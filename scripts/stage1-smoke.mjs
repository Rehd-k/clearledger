import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import pg from "pg";

dotenv.config({ override: true });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const stamp = Date.now();
const email = `chief_${stamp}@example.com`;
const passwordHash = await bcrypt.hash("Stage1Test!", 12);
const userId = `usr_${stamp}`;
const orgId = `org_${stamp}`;
const roleId = `role_${stamp}`;
const membershipId = `mem_${stamp}`;
const auditId = `aud_${stamp}`;

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO "User" (id, email, name, "passwordHash", "defaultViewMode", "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,'TABLE',NOW(),NOW())`,
    [userId, email, "Stage One Chief", passwordHash],
  );
  await client.query(
    `INSERT INTO "Organization" (id, name, "legalName", "baseCurrency", "fiscalYearStartMonth", "createdAt", "updatedAt")
     VALUES ($1,$2,$2,'NGN',1,NOW(),NOW())`,
    [orgId, `Org ${stamp}`],
  );
  await client.query(
    `INSERT INTO "Role" (id, "organizationId", name, "isSystemRole", permissions, "createdAt", "updatedAt")
     VALUES ($1,$2,'CHIEF_ACCOUNTANT', true, ARRAY['*'], NOW(), NOW())`,
    [roleId, orgId],
  );
  await client.query(
    `INSERT INTO "Membership" (id, "userId", "organizationId", "roleId", status, "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,'ACTIVE',NOW(),NOW())`,
    [membershipId, userId, orgId, roleId],
  );
  await client.query(
    `INSERT INTO "AuditLog" (id, "organizationId", "actorUserId", action, "entityType", "entityId", "afterState", "createdAt")
     VALUES ($1,$2,$3,'organization.create','Organization',$2,$4::jsonb,NOW())`,
    [auditId, orgId, userId, JSON.stringify({ name: `Org ${stamp}` })],
  );
  await client.query("COMMIT");

  const audit = await client.query(
    `SELECT action FROM "AuditLog" WHERE "organizationId"=$1`,
    [orgId],
  );

  console.log(
    JSON.stringify({
      ok: true,
      email,
      organizationId: orgId,
      auditCount: audit.rowCount,
      auditAction: audit.rows[0]?.action,
    }),
  );
} catch (error) {
  await client.query("ROLLBACK");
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

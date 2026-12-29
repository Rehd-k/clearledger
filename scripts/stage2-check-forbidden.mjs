import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const r = await pool.query(
  `SELECT action, "entityId", "afterState", "createdAt"
   FROM "AuditLog"
   WHERE action = 'rbac.forbidden'
   ORDER BY "createdAt" DESC
   LIMIT 5`,
);
console.log(JSON.stringify({ ok: true, count: r.rowCount, rows: r.rows }, null, 2));
await pool.end();

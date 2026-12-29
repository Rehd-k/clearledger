/**
 * Stage 0 helper — verifies DATABASE_URL reaches Postgres (pg only).
 * Usage: node scripts/check-db.mjs
 */
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is missing in .env");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString });
const started = Date.now();

try {
  const result = await pool.query("SELECT 1 AS ok");
  console.log(
    JSON.stringify({
      ok: true,
      latencyMs: Date.now() - started,
      row: result.rows[0],
    }),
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
  await pool.end();
}

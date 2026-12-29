import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ override: true });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const r = await pool.query(
  "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
);
console.log(r.rows.map((x) => x.tablename).join(","));
const c = await pool.query('SELECT COUNT(*)::int AS n FROM "User"');
console.log("users", c.rows[0].n);
await pool.end();

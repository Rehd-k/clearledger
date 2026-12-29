/**
 * Nightly / on-demand PostgreSQL dump for ClearLedger.
 * Usage:
 *   node scripts/backup-db.mjs
 *   BACKUP_DIR=./backups node scripts/backup-db.mjs
 *
 * Requires `pg_dump` on PATH. Schedule with cron / Task Scheduler, e.g.:
 *   0 2 * * * cd /path/to/clearledger && node scripts/backup-db.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ override: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const backupDir = path.resolve(process.env.BACKUP_DIR || "./backups");
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outFile = path.join(backupDir, `clearledger-${stamp}.sql`);

const result = spawnSync(
  "pg_dump",
  ["--dbname", databaseUrl, "--no-owner", "--no-acl", "--file", outFile],
  { encoding: "utf8" },
);

if (result.status !== 0) {
  console.error(result.stderr || result.stdout || "pg_dump failed");
  process.exit(result.status ?? 1);
}

console.log(`Backup written: ${outFile}`);

// Keep last 14 dumps
const keep = Number(process.env.BACKUP_KEEP || 14);
const files = fs
  .readdirSync(backupDir)
  .filter((f) => f.startsWith("clearledger-") && f.endsWith(".sql"))
  .map((f) => ({
    name: f,
    mtime: fs.statSync(path.join(backupDir, f)).mtimeMs,
  }))
  .sort((a, b) => b.mtime - a.mtime);

for (const stale of files.slice(keep)) {
  fs.unlinkSync(path.join(backupDir, stale.name));
  console.log(`Pruned old backup: ${stale.name}`);
}

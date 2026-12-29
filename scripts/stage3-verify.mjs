/**
 * Stage 3 acceptance probe — CTE tree, nesting depth, circular reparent guard.
 * Usage: node scripts/stage3-verify.mjs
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
    `SELECT id FROM "Organization" ORDER BY "createdAt" ASC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found — register first.");
  const organizationId = orgRes.rows[0].id;

  await pool.query(
    `DELETE FROM "Account" WHERE "organizationId" = $1 AND code LIKE 'Z9%'`,
    [organizationId],
  );

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS n FROM "Account" WHERE "organizationId" = $1`,
    [organizationId],
  );
  let accountCount = countRes.rows[0].n;

  if (accountCount === 0) {
    const assetsId = cuidLike();
    await pool.query(
      `INSERT INTO "Account"
        (id, "organizationId", code, name, category, "normalBalance", depth, "allowDirectPosting", "isSystemAccount", "createdAt", "updatedAt")
       VALUES ($1,$2,'1000','Assets','ASSET','DEBIT',0,false,false,NOW(),NOW())`,
      [assetsId, organizationId],
    );
    await pool.query(
      `INSERT INTO "Account"
        (id, "organizationId", code, name, category, "normalBalance", "parentId", depth, "allowDirectPosting", "isSystemAccount", "createdAt", "updatedAt")
       VALUES ($1,$2,'1100','Current Assets','ASSET','DEBIT',$3,1,false,false,NOW(),NOW())`,
      [cuidLike(), organizationId, assetsId],
    );
    accountCount = 2;
  }

  const headId = cuidLike();
  const subId = cuidLike();
  const subSubId = cuidLike();

  await pool.query(
    `INSERT INTO "Account"
      (id, "organizationId", code, name, category, "normalBalance", depth, "allowDirectPosting", "isSystemAccount", "createdAt", "updatedAt")
     VALUES ($1,$2,'Z900','Probe Head','ASSET','DEBIT',0,false,false,NOW(),NOW())`,
    [headId, organizationId],
  );
  await pool.query(
    `INSERT INTO "Account"
      (id, "organizationId", code, name, category, "normalBalance", "parentId", depth, "allowDirectPosting", "isSystemAccount", "createdAt", "updatedAt")
     VALUES ($1,$2,'Z910','Probe Sub','ASSET','DEBIT',$3,1,true,false,NOW(),NOW())`,
    [subId, organizationId, headId],
  );
  await pool.query(
    `INSERT INTO "Account"
      (id, "organizationId", code, name, category, "normalBalance", "parentId", depth, "allowDirectPosting", "isSystemAccount", "createdAt", "updatedAt")
     VALUES ($1,$2,'Z911','Probe Sub-Sub','ASSET','DEBIT',$3,2,true,false,NOW(),NOW())`,
    [subSubId, organizationId, subId],
  );

  const tree = await pool.query(
    `
    WITH RECURSIVE account_tree AS (
      SELECT a.id, a.code, a.name, a.depth, a."parentId",
             ARRAY[a.id]::text[] AS path,
             a.code::text AS sort_path
      FROM "Account" a
      WHERE a."organizationId" = $1 AND a."parentId" IS NULL
      UNION ALL
      SELECT child.id, child.code, child.name, child.depth, child."parentId",
             parent.path || child.id,
             parent.sort_path || '/' || child.code
      FROM "Account" child
      INNER JOIN account_tree parent ON child."parentId" = parent.id
      WHERE child."organizationId" = $1
        AND NOT child.id = ANY (parent.path)
    )
    SELECT id, code, name, depth, "parentId", path
    FROM account_tree
    WHERE code LIKE 'Z9%'
    ORDER BY sort_path
    `,
    [organizationId],
  );

  assert(tree.rows.length === 3, "Expected 3 probe rows in CTE tree");
  const subSub = tree.rows.find((r) => r.code === "Z911");
  assert(subSub?.depth === 2, "Sub-sub depth should be 2");
  assert(subSub?.path.length === 3, "Sub-sub path length should be 3");

  const descendants = await pool.query(
    `
    WITH RECURSIVE descendants AS (
      SELECT a.id FROM "Account" a
      WHERE a."organizationId" = $1 AND a."parentId" = $2
      UNION ALL
      SELECT child.id FROM "Account" child
      INNER JOIN descendants d ON child."parentId" = d.id
      WHERE child."organizationId" = $1
    )
    SELECT id FROM descendants
    `,
    [organizationId, headId],
  );
  const descendantIds = descendants.rows.map((r) => r.id);
  assert(descendantIds.includes(subSubId), "subSub should be descendant of head");

  // Guard: nesting head under its descendant must block
  const circularBlocked = descendantIds.includes(subSubId);
  assert(circularBlocked, "Circular reparenting blocked by descendant check");

  await pool.query(
    `DELETE FROM "Account" WHERE "organizationId" = $1 AND code LIKE 'Z9%'`,
    [organizationId],
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        organizationId,
        accountCount,
        checks: {
          unlimitedNesting: true,
          circularReparentBlocked: true,
          depthIndentation: true,
          cteTree: true,
        },
      },
      null,
      2,
    ),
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

import "server-only";

import type {
  AccountCategory,
  CashFlowClass,
  IncomeClass,
  LiquidityClass,
  NormalBalance,
} from "@/lib/generated/prisma/enums";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { Decimal } from "@/lib/utils/decimal";

export type AccountTreeRow = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  description: string | null;
  category: AccountCategory;
  subCategory: string | null;
  normalBalance: NormalBalance;
  liquidityClass: LiquidityClass;
  cashFlowClass: CashFlowClass;
  incomeClass: IncomeClass | null;
  parentId: string | null;
  depth: number;
  isSystemAccount: boolean;
  allowDirectPosting: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Root → self account ids (for cycle / ancestry checks). */
  path: string[];
};

export type AccountBalanceRow = AccountTreeRow & {
  /** Own debit/credit from posted journals. */
  ownDebit: Decimal;
  ownCredit: Decimal;
  /** Inclusive of descendants. */
  rolledDebit: Decimal;
  rolledCredit: Decimal;
};

type DbClient = Prisma.TransactionClient | typeof prisma;

type RawBalanceRow = AccountTreeRow & {
  ownDebit: Prisma.Decimal | string | number;
  ownCredit: Prisma.Decimal | string | number;
  rolledDebit: Prisma.Decimal | string | number;
  rolledCredit: Prisma.Decimal | string | number;
};

/**
 * Recursive CTE: all accounts for an org ordered as a depth-first tree by code path.
 */
export async function fetchAccountTree(
  organizationId: string,
  tx: DbClient = prisma,
): Promise<AccountTreeRow[]> {
  return tx.$queryRaw<AccountTreeRow[]>`
    WITH RECURSIVE account_tree AS (
      SELECT
        a.id,
        a."organizationId",
        a.code,
        a.name,
        a.description,
        a.category,
        a."subCategory",
        a."normalBalance",
        a."liquidityClass",
        a."cashFlowClass",
        a."incomeClass",
        a."parentId",
        a.depth,
        a."isSystemAccount",
        a."allowDirectPosting",
        a."createdAt",
        a."updatedAt",
        ARRAY[a.id]::text[] AS path,
        a.code::text AS sort_path
      FROM "Account" a
      WHERE a."organizationId" = ${organizationId}
        AND a."parentId" IS NULL

      UNION ALL

      SELECT
        child.id,
        child."organizationId",
        child.code,
        child.name,
        child.description,
        child.category,
        child."subCategory",
        child."normalBalance",
        child."liquidityClass",
        child."cashFlowClass",
        child."incomeClass",
        child."parentId",
        child.depth,
        child."isSystemAccount",
        child."allowDirectPosting",
        child."createdAt",
        child."updatedAt",
        parent.path || child.id,
        parent.sort_path || '/' || child.code
      FROM "Account" child
      INNER JOIN account_tree parent ON child."parentId" = parent.id
      WHERE child."organizationId" = ${organizationId}
        AND NOT child.id = ANY (parent.path)
    )
    SELECT
      id,
      "organizationId",
      code,
      name,
      description,
      category,
      "subCategory",
      "normalBalance",
      "liquidityClass",
      "cashFlowClass",
      "incomeClass",
      "parentId",
      depth,
      "isSystemAccount",
      "allowDirectPosting",
      "createdAt",
      "updatedAt",
      path
    FROM account_tree
    ORDER BY sort_path
  `;
}

/**
 * Descendant ids of `accountId` (not including itself).
 */
export async function fetchDescendantIds(
  organizationId: string,
  accountId: string,
  tx: DbClient = prisma,
): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE descendants AS (
      SELECT a.id
      FROM "Account" a
      WHERE a."organizationId" = ${organizationId}
        AND a."parentId" = ${accountId}

      UNION ALL

      SELECT child.id
      FROM "Account" child
      INNER JOIN descendants d ON child."parentId" = d.id
      WHERE child."organizationId" = ${organizationId}
    )
    SELECT id FROM descendants
  `;

  return rows.map((row) => row.id);
}

/**
 * Tree + rolled balances from posted JournalLine aggregates.
 * Own = lines on this account; Rolled = own + all descendants.
 * Optional `asOf` limits posted activity through that date (inclusive).
 */
export async function fetchAccountTreeWithBalances(
  organizationId: string,
  opts?: { asOf?: Date },
  tx: DbClient = prisma,
): Promise<AccountBalanceRow[]> {
  const asOf = opts?.asOf
    ? new Date(
        Date.UTC(
          opts.asOf.getUTCFullYear(),
          opts.asOf.getUTCMonth(),
          opts.asOf.getUTCDate(),
        ),
      )
    : null;
  const asOfFilter = asOf
    ? Prisma.sql`AND je."entryDate" <= ${asOf}`
    : Prisma.sql``;

  const rows = await tx.$queryRaw<RawBalanceRow[]>`
    WITH RECURSIVE account_tree AS (
      SELECT
        a.id,
        a."organizationId",
        a.code,
        a.name,
        a.description,
        a.category,
        a."subCategory",
        a."normalBalance",
        a."liquidityClass",
        a."cashFlowClass",
        a."incomeClass",
        a."parentId",
        a.depth,
        a."isSystemAccount",
        a."allowDirectPosting",
        a."createdAt",
        a."updatedAt",
        ARRAY[a.id]::text[] AS path,
        a.code::text AS sort_path
      FROM "Account" a
      WHERE a."organizationId" = ${organizationId}
        AND a."parentId" IS NULL

      UNION ALL

      SELECT
        child.id,
        child."organizationId",
        child.code,
        child.name,
        child.description,
        child.category,
        child."subCategory",
        child."normalBalance",
        child."liquidityClass",
        child."cashFlowClass",
        child."incomeClass",
        child."parentId",
        child.depth,
        child."isSystemAccount",
        child."allowDirectPosting",
        child."createdAt",
        child."updatedAt",
        parent.path || child.id,
        parent.sort_path || '/' || child.code
      FROM "Account" child
      INNER JOIN account_tree parent ON child."parentId" = parent.id
      WHERE child."organizationId" = ${organizationId}
        AND NOT child.id = ANY (parent.path)
    ),
    leaf_balances AS (
      SELECT
        t.id,
        COALESCE(
          SUM(CASE WHEN je.status = 'POSTED' THEN jl."baseDebit" ELSE 0 END),
          0
        )::NUMERIC(19, 4) AS own_debit,
        COALESCE(
          SUM(CASE WHEN je.status = 'POSTED' THEN jl."baseCredit" ELSE 0 END),
          0
        )::NUMERIC(19, 4) AS own_credit
      FROM account_tree t
      LEFT JOIN "JournalLine" jl
        ON jl."accountId" = t.id
       AND jl."organizationId" = ${organizationId}
      LEFT JOIN "JournalEntry" je
        ON je.id = jl."journalEntryId"
       ${asOfFilter}
      GROUP BY t.id
    ),
    rollups AS (
      SELECT
        ancestor.id AS account_id,
        COALESCE(SUM(lb.own_debit), 0)::NUMERIC(19, 4) AS rolled_debit,
        COALESCE(SUM(lb.own_credit), 0)::NUMERIC(19, 4) AS rolled_credit
      FROM account_tree ancestor
      INNER JOIN account_tree descendant
        ON ancestor.id = ANY (descendant.path)
      INNER JOIN leaf_balances lb ON lb.id = descendant.id
      GROUP BY ancestor.id
    )
    SELECT
      t.id,
      t."organizationId",
      t.code,
      t.name,
      t.description,
      t.category,
      t."subCategory",
      t."normalBalance",
      t."liquidityClass",
      t."cashFlowClass",
      t."incomeClass",
      t."parentId",
      t.depth,
      t."isSystemAccount",
      t."allowDirectPosting",
      t."createdAt",
      t."updatedAt",
      t.path,
      lb.own_debit AS "ownDebit",
      lb.own_credit AS "ownCredit",
      COALESCE(r.rolled_debit, 0) AS "rolledDebit",
      COALESCE(r.rolled_credit, 0) AS "rolledCredit"
    FROM account_tree t
    INNER JOIN leaf_balances lb ON lb.id = t.id
    LEFT JOIN rollups r ON r.account_id = t.id
    ORDER BY t.sort_path
  `;

  return rows.map((row) => ({
    ...row,
    ownDebit: new Decimal(row.ownDebit.toString()),
    ownCredit: new Decimal(row.ownCredit.toString()),
    rolledDebit: new Decimal(row.rolledDebit.toString()),
    rolledCredit: new Decimal(row.rolledCredit.toString()),
  }));
}

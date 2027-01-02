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

export type AccountBalanceRow = {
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
  path: string[];
  ownDebit: Decimal;
  ownCredit: Decimal;
  rolledDebit: Decimal;
  rolledCredit: Decimal;
};

export type BalanceDateFilter = {
  /** Inclusive upper bound on JournalEntry.entryDate (as-of / cumulative). */
  asOf?: Date;
  /** Inclusive lower bound (period activity). */
  from?: Date;
  /** Inclusive upper bound (period activity). Defaults to asOf when only asOf set. */
  to?: Date;
  /** When true, omit year-end closing journals (keeps historical P&L intact). */
  excludeClosingEntries?: boolean;
};

type DbClient = Prisma.TransactionClient | typeof prisma;

type RawRow = Omit<
  AccountBalanceRow,
  "ownDebit" | "ownCredit" | "rolledDebit" | "rolledCredit"
> & {
  ownDebit: Prisma.Decimal | string | number;
  ownCredit: Prisma.Decimal | string | number;
  rolledDebit: Prisma.Decimal | string | number;
  rolledCredit: Prisma.Decimal | string | number;
};

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * Tree + rolled balances from POSTED JournalLine aggregates, optionally date-filtered.
 * - asOf only → cumulative through asOf
 * - from + to → activity in range (inclusive)
 * - neither → all-time
 */
export async function fetchAccountBalances(
  organizationId: string,
  filter: BalanceDateFilter = {},
  tx: DbClient = prisma,
): Promise<AccountBalanceRow[]> {
  const fromDate = filter.from ? toUtcDate(filter.from) : null;
  const toDate = filter.to
    ? toUtcDate(filter.to)
    : filter.asOf
      ? toUtcDate(filter.asOf)
      : null;

  // When only asOf: ignore lower bound (cumulative). When from set: require >= from.
  const lowerBound = filter.from ? fromDate : null;
  const excludeClosing = Boolean(filter.excludeClosingEntries);

  const rows = await tx.$queryRaw<RawRow[]>`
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
          SUM(
            CASE
              WHEN je.status = 'POSTED'
               AND (NOT ${excludeClosing}::boolean OR je."isClosingEntry" = false)
               AND (${lowerBound}::date IS NULL OR jl."entryDate" >= ${lowerBound}::date)
               AND (${toDate}::date IS NULL OR jl."entryDate" <= ${toDate}::date)
              THEN jl."baseDebit"
              ELSE 0
            END
          ),
          0
        )::NUMERIC(19, 4) AS own_debit,
        COALESCE(
          SUM(
            CASE
              WHEN je.status = 'POSTED'
               AND (NOT ${excludeClosing}::boolean OR je."isClosingEntry" = false)
               AND (${lowerBound}::date IS NULL OR jl."entryDate" >= ${lowerBound}::date)
               AND (${toDate}::date IS NULL OR jl."entryDate" <= ${toDate}::date)
              THEN jl."baseCredit"
              ELSE 0
            END
          ),
          0
        )::NUMERIC(19, 4) AS own_credit
      FROM account_tree t
      LEFT JOIN "JournalLine" jl
        ON jl."accountId" = t.id
       AND jl."organizationId" = ${organizationId}
       AND (${lowerBound}::date IS NULL OR jl."entryDate" >= ${lowerBound}::date)
       AND (${toDate}::date IS NULL OR jl."entryDate" <= ${toDate}::date)
      LEFT JOIN "JournalEntry" je
        ON je.id = jl."journalEntryId"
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

/** Signed balance on the account's normal side (rolled). */
export function signedRolledBalance(row: {
  normalBalance: NormalBalance;
  rolledDebit: Decimal;
  rolledCredit: Decimal;
}): Decimal {
  if (row.normalBalance === "DEBIT") {
    return row.rolledDebit.minus(row.rolledCredit);
  }
  return row.rolledCredit.minus(row.rolledDebit);
}

/** Signed balance on the account's normal side (own / leaf activity). */
export function signedOwnBalance(row: {
  normalBalance: NormalBalance;
  ownDebit: Decimal;
  ownCredit: Decimal;
}): Decimal {
  if (row.normalBalance === "DEBIT") {
    return row.ownDebit.minus(row.ownCredit);
  }
  return row.ownCredit.minus(row.ownDebit);
}

/**
 * Statement presentation amount by category, independent of normalBalance.
 * Contra accounts (accum. depreciation, drawings, sales returns) therefore
 * reduce the related total instead of inflating it.
 * Assets/expenses: debit − credit. Liabilities/equity/revenue: credit − debit.
 */
export function statementOwnAmount(row: {
  category: AccountCategory;
  ownDebit: Decimal;
  ownCredit: Decimal;
}): Decimal {
  if (row.category === "ASSET" || row.category === "EXPENSE") {
    return row.ownDebit.minus(row.ownCredit);
  }
  return row.ownCredit.minus(row.ownDebit);
}

export function statementRolledAmount(row: {
  category: AccountCategory;
  rolledDebit: Decimal;
  rolledCredit: Decimal;
}): Decimal {
  if (row.category === "ASSET" || row.category === "EXPENSE") {
    return row.rolledDebit.minus(row.rolledCredit);
  }
  return row.rolledCredit.minus(row.rolledDebit);
}

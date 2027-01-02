import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import {
  fetchAccountTree,
  fetchAccountTreeWithBalances,
  fetchDescendantIds,
  type AccountBalanceRow,
} from "@/lib/db/account-tree";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { defaultClassification } from "@/lib/accounting/classification";
import type {
  AccountCategory,
  CashFlowClass,
  IncomeClass,
  LiquidityClass,
  NormalBalance,
} from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import {
  COA_TEMPLATES,
  type CoaTemplateId,
  type CoaTemplateNode,
  listCoaTemplates,
} from "@/lib/services/coa-templates";
import { formatMoney } from "@/lib/utils/decimal";

export type AccountDto = {
  id: string;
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
  ownDebit: string;
  ownCredit: string;
  rolledDebit: string;
  rolledCredit: string;
  children: AccountDto[];
};

export type CreateAccountInput = {
  code: string;
  name: string;
  description?: string | null;
  category: AccountCategory;
  subCategory?: string | null;
  normalBalance: NormalBalance;
  parentId?: string | null;
  allowDirectPosting?: boolean;
  liquidityClass?: LiquidityClass;
  cashFlowClass?: CashFlowClass;
  incomeClass?: IncomeClass | null;
};

export type UpdateAccountInput = {
  accountId: string;
  name?: string;
  description?: string | null;
  subCategory?: string | null;
  allowDirectPosting?: boolean;
  liquidityClass?: LiquidityClass;
  cashFlowClass?: CashFlowClass;
  incomeClass?: IncomeClass | null;
};

function toDto(row: AccountBalanceRow, children: AccountDto[] = []): AccountDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    category: row.category,
    subCategory: row.subCategory,
    normalBalance: row.normalBalance,
    liquidityClass: row.liquidityClass,
    cashFlowClass: row.cashFlowClass,
    incomeClass: row.incomeClass,
    parentId: row.parentId,
    depth: row.depth,
    isSystemAccount: row.isSystemAccount,
    allowDirectPosting: row.allowDirectPosting,
    path: row.path,
    ownDebit: formatMoney(row.ownDebit, 4),
    ownCredit: formatMoney(row.ownCredit, 4),
    rolledDebit: formatMoney(row.rolledDebit, 4),
    rolledCredit: formatMoney(row.rolledCredit, 4),
    children,
  };
}

/** Build nested tree DTOs from a flat CTE-ordered list. */
export function nestAccountTree(rows: AccountBalanceRow[]): AccountDto[] {
  const byId = new Map<string, AccountDto>();
  const roots: AccountDto[] = [];

  for (const row of rows) {
    byId.set(row.id, toDto(row, []));
  }

  for (const row of rows) {
    const node = byId.get(row.id)!;
    if (row.parentId && byId.has(row.parentId)) {
      byId.get(row.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

export async function listAccountsTree(
  organizationId: string,
  opts?: { asOf?: Date },
): Promise<AccountDto[]> {
  const rows = await fetchAccountTreeWithBalances(organizationId, opts);
  return nestAccountTree(rows);
}

export async function countAccounts(organizationId: string): Promise<number> {
  return prisma.account.count({ where: { organizationId } });
}

export async function createAccount(ctx: ServiceContext, input: CreateAccountInput) {
  const code = input.code.trim();
  const name = input.name.trim();

  return prisma.$transaction(async (tx) => {
    let depth = 0;
    const parentId: string | null = input.parentId ?? null;

    if (parentId) {
      const parent = await tx.account.findFirst({
        where: { id: parentId, organizationId: ctx.organizationId },
      });
      if (!parent) {
        throw new Error("PARENT_NOT_FOUND");
      }
      if (parent.category !== input.category) {
        throw new Error("CATEGORY_MISMATCH");
      }
      depth = parent.depth + 1;
    }

    const existing = await tx.account.findUnique({
      where: {
        organizationId_code: {
          organizationId: ctx.organizationId,
          code,
        },
      },
    });
    if (existing) {
      throw new Error("CODE_IN_USE");
    }

    const classification = defaultClassification({
      category: input.category,
      subCategory: input.subCategory,
      name,
      code,
    });

    const account = await tx.account.create({
      data: {
        organizationId: ctx.organizationId,
        code,
        name,
        description: input.description?.trim() || null,
        category: input.category,
        subCategory: input.subCategory?.trim() || null,
        normalBalance: input.normalBalance,
        liquidityClass: input.liquidityClass ?? classification.liquidityClass,
        cashFlowClass: input.cashFlowClass ?? classification.cashFlowClass,
        incomeClass:
          input.incomeClass === undefined
            ? classification.incomeClass
            : input.incomeClass,
        parentId,
        depth,
        allowDirectPosting: input.allowDirectPosting ?? true,
        isSystemAccount: false,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "account.create",
        entityType: "Account",
        entityId: account.id,
        afterState: {
          code: account.code,
          name: account.name,
          category: account.category,
          parentId: account.parentId,
          depth: account.depth,
        },
      },
      tx,
    );

    return account;
  });
}

export async function updateAccount(ctx: ServiceContext, input: UpdateAccountInput) {
  return prisma.$transaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: { id: input.accountId, organizationId: ctx.organizationId },
    });
    if (!account) {
      throw new Error("ACCOUNT_NOT_FOUND");
    }
    const updated = await tx.account.update({
      where: { id: account.id },
      data: {
        name: input.name?.trim() ?? undefined,
        description:
          input.description === undefined
            ? undefined
            : input.description?.trim() || null,
        subCategory:
          input.subCategory === undefined
            ? undefined
            : input.subCategory?.trim() || null,
        allowDirectPosting: input.allowDirectPosting,
        liquidityClass: input.liquidityClass,
        cashFlowClass: input.cashFlowClass,
        incomeClass:
          input.incomeClass === undefined ? undefined : input.incomeClass,
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "account.update",
        entityType: "Account",
        entityId: account.id,
        beforeState: {
          name: account.name,
          description: account.description,
          subCategory: account.subCategory,
          allowDirectPosting: account.allowDirectPosting,
        },
        afterState: {
          name: updated.name,
          description: updated.description,
          subCategory: updated.subCategory,
          allowDirectPosting: updated.allowDirectPosting,
        },
      },
      tx,
    );

    return updated;
  });
}

/**
 * Reparent an account under a new parent (or to root).
 * Guards: no self, no descendant cycle, same category only.
 * Recalculates depth for the moved subtree.
 */
export async function reparentAccount(
  ctx: ServiceContext,
  input: { accountId: string; newParentId: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: { id: input.accountId, organizationId: ctx.organizationId },
    });
    if (!account) {
      throw new Error("ACCOUNT_NOT_FOUND");
    }

    const newParentId = input.newParentId;

    if (newParentId === account.id) {
      throw new Error("CANNOT_PARENT_SELF");
    }

    if (newParentId === account.parentId) {
      return account;
    }

    let newDepth = 0;
    let newParentCategory: AccountCategory | null = null;

    if (newParentId) {
      const parent = await tx.account.findFirst({
        where: { id: newParentId, organizationId: ctx.organizationId },
      });
      if (!parent) {
        throw new Error("PARENT_NOT_FOUND");
      }
      if (parent.category !== account.category) {
        throw new Error("CATEGORY_MISMATCH");
      }
      newParentCategory = parent.category;
      newDepth = parent.depth + 1;

      const descendants = await fetchDescendantIds(
        ctx.organizationId,
        account.id,
        tx,
      );
      if (descendants.includes(newParentId)) {
        throw new Error("CIRCULAR_REPARENT");
      }
    }

    const depthDelta = newDepth - account.depth;

    const updated = await tx.account.update({
      where: { id: account.id },
      data: {
        parentId: newParentId,
        depth: newDepth,
      },
    });

    if (depthDelta !== 0) {
      const descendantIds = await fetchDescendantIds(
        ctx.organizationId,
        account.id,
        tx,
      );
      if (descendantIds.length > 0) {
        await tx.account.updateMany({
          where: {
            id: { in: descendantIds },
            organizationId: ctx.organizationId,
          },
          data: { depth: { increment: depthDelta } },
        });
      }
    }

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "account.reparent",
        entityType: "Account",
        entityId: account.id,
        beforeState: {
          parentId: account.parentId,
          depth: account.depth,
          category: account.category,
        },
        afterState: {
          parentId: updated.parentId,
          depth: updated.depth,
          category: newParentCategory ?? account.category,
        },
      },
      tx,
    );

    return updated;
  });
}

async function insertTemplateNode(
  tx: Prisma.TransactionClient,
  organizationId: string,
  node: CoaTemplateNode,
  parentId: string | null,
  depth: number,
): Promise<void> {
  const created = await tx.account.create({
    data: {
      organizationId,
      code: node.code,
      name: node.name,
      description: node.description ?? null,
      category: node.category,
      subCategory: node.subCategory ?? null,
      normalBalance: node.normalBalance,
      liquidityClass: node.liquidityClass,
      cashFlowClass: node.cashFlowClass,
      incomeClass: node.incomeClass ?? null,
      parentId,
      depth,
      isSystemAccount: node.isSystemAccount ?? false,
      allowDirectPosting: node.allowDirectPosting ?? true,
    },
  });

  for (const child of node.children ?? []) {
    await insertTemplateNode(tx, organizationId, child, created.id, depth + 1);
  }
}

export async function seedChartOfAccounts(
  ctx: ServiceContext,
  templateId: CoaTemplateId,
) {
  const template = COA_TEMPLATES[templateId];
  if (!template) {
    throw new Error("TEMPLATE_NOT_FOUND");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.account.count({
      where: { organizationId: ctx.organizationId },
    });
    if (existing > 0) {
      throw new Error("COA_ALREADY_SEEDED");
    }

    for (const root of template.roots) {
      await insertTemplateNode(tx, ctx.organizationId, root, null, 0);
    }

    const createdCount = await tx.account.count({
      where: { organizationId: ctx.organizationId },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "account.seed_template",
        entityType: "Organization",
        entityId: ctx.organizationId,
        afterState: {
          templateId: template.id,
          templateName: template.name,
          accountCount: createdCount,
        },
      },
      tx,
    );

    return { templateId: template.id, accountCount: createdCount };
  }, { timeout: 30_000 });
}

export { listCoaTemplates, fetchAccountTree };

export type { CoaTemplateId };

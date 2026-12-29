import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { CatalogItemType } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import { formatMoney, money } from "@/lib/utils/decimal";

export type CatalogItemDto = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  itemType: CatalogItemType;
  unitPrice: string;
  incomeAccountId: string | null;
  incomeAccountCode: string | null;
  incomeAccountName: string | null;
  expenseAccountId: string | null;
  expenseAccountCode: string | null;
  expenseAccountName: string | null;
  defaultTaxRateId: string | null;
  defaultTaxRateCode: string | null;
  defaultTaxRateName: string | null;
  isActive: boolean;
};

export type CreateCatalogItemInput = {
  sku: string;
  name: string;
  description?: string | null;
  itemType: CatalogItemType;
  unitPrice?: string;
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
  defaultTaxRateId?: string | null;
  isActive?: boolean;
};

export type UpdateCatalogItemInput = {
  catalogItemId: string;
  name?: string;
  description?: string | null;
  itemType?: CatalogItemType;
  unitPrice?: string;
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
  defaultTaxRateId?: string | null;
  isActive?: boolean;
};

type AccountPick = { id: string; code: string; name: string; category: string };

const accountSelect = {
  id: true,
  code: true,
  name: true,
  category: true,
  allowDirectPosting: true,
} as const;

function empty(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function toDto(row: {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  itemType: CatalogItemType;
  unitPrice: { toString(): string };
  incomeAccountId: string | null;
  expenseAccountId: string | null;
  defaultTaxRateId: string | null;
  isActive: boolean;
  incomeAccount: AccountPick | null;
  expenseAccount: AccountPick | null;
  defaultTaxRate: { id: string; code: string; name: string } | null;
}): CatalogItemDto {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    itemType: row.itemType,
    unitPrice: formatMoney(row.unitPrice.toString(), 4),
    incomeAccountId: row.incomeAccountId,
    incomeAccountCode: row.incomeAccount?.code ?? null,
    incomeAccountName: row.incomeAccount?.name ?? null,
    expenseAccountId: row.expenseAccountId,
    expenseAccountCode: row.expenseAccount?.code ?? null,
    expenseAccountName: row.expenseAccount?.name ?? null,
    defaultTaxRateId: row.defaultTaxRateId,
    defaultTaxRateCode: row.defaultTaxRate?.code ?? null,
    defaultTaxRateName: row.defaultTaxRate?.name ?? null,
    isActive: row.isActive,
  };
}

async function assertGlLeaf(
  organizationId: string,
  accountId: string | null | undefined,
  expectedCategory: "REVENUE" | "EXPENSE",
  label: string,
) {
  if (!accountId) return null;
  const account = await prisma.account.findFirst({
    where: { id: accountId, organizationId },
    select: accountSelect,
  });
  if (!account) {
    throw new Error(`${label}_ACCOUNT_NOT_FOUND`);
  }
  if (account.category !== expectedCategory) {
    throw new Error(`${label}_CATEGORY_MISMATCH`);
  }
  if (!account.allowDirectPosting) {
    throw new Error(`${label}_NO_POSTING`);
  }
  return account;
}

async function assertTaxRate(organizationId: string, taxRateId: string | null | undefined) {
  if (!taxRateId) return null;
  const rate = await prisma.taxRate.findFirst({
    where: { id: taxRateId, organizationId },
    select: { id: true, code: true, name: true },
  });
  if (!rate) {
    throw new Error("TAX_RATE_NOT_FOUND");
  }
  return rate;
}

export async function listCatalogItems(organizationId: string): Promise<CatalogItemDto[]> {
  const rows = await prisma.catalogItem.findMany({
    where: { organizationId },
    include: {
      incomeAccount: { select: { id: true, code: true, name: true, category: true } },
      expenseAccount: { select: { id: true, code: true, name: true, category: true } },
      defaultTaxRate: { select: { id: true, code: true, name: true } },
    },
    orderBy: [{ name: "asc" }, { sku: "asc" }],
  });
  return rows.map(toDto);
}

export async function createCatalogItem(ctx: ServiceContext, input: CreateCatalogItemInput) {
  const sku = input.sku.trim();
  const name = input.name.trim();
  const unitPrice = money(input.unitPrice ?? "0");
  if (unitPrice.isNeg()) {
    throw new Error("INVALID_UNIT_PRICE");
  }

  await assertGlLeaf(ctx.organizationId, input.incomeAccountId, "REVENUE", "INCOME");
  await assertGlLeaf(ctx.organizationId, input.expenseAccountId, "EXPENSE", "EXPENSE");
  await assertTaxRate(ctx.organizationId, input.defaultTaxRateId);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.catalogItem.findUnique({
      where: {
        organizationId_sku: { organizationId: ctx.organizationId, sku },
      },
    });
    if (existing) {
      throw new Error("SKU_IN_USE");
    }

    const created = await tx.catalogItem.create({
      data: {
        organizationId: ctx.organizationId,
        sku,
        name,
        description: empty(input.description ?? null),
        itemType: input.itemType,
        unitPrice: unitPrice.toFixed(4),
        incomeAccountId: input.incomeAccountId || null,
        expenseAccountId: input.expenseAccountId || null,
        defaultTaxRateId: input.defaultTaxRateId || null,
        isActive: input.isActive ?? true,
      },
      include: {
        incomeAccount: { select: { id: true, code: true, name: true, category: true } },
        expenseAccount: { select: { id: true, code: true, name: true, category: true } },
        defaultTaxRate: { select: { id: true, code: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "catalogItem.create",
        entityType: "CatalogItem",
        entityId: created.id,
        afterState: {
          sku: created.sku,
          name: created.name,
          itemType: created.itemType,
          unitPrice: created.unitPrice.toString(),
          incomeAccountId: created.incomeAccountId,
          expenseAccountId: created.expenseAccountId,
          defaultTaxRateId: created.defaultTaxRateId,
        },
      },
      tx,
    );

    return toDto(created);
  });
}

export async function updateCatalogItem(ctx: ServiceContext, input: UpdateCatalogItemInput) {
  if (input.unitPrice !== undefined && money(input.unitPrice).isNeg()) {
    throw new Error("INVALID_UNIT_PRICE");
  }
  if (input.incomeAccountId !== undefined) {
    await assertGlLeaf(ctx.organizationId, input.incomeAccountId, "REVENUE", "INCOME");
  }
  if (input.expenseAccountId !== undefined) {
    await assertGlLeaf(ctx.organizationId, input.expenseAccountId, "EXPENSE", "EXPENSE");
  }
  if (input.defaultTaxRateId !== undefined) {
    await assertTaxRate(ctx.organizationId, input.defaultTaxRateId);
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.catalogItem.findFirst({
      where: { id: input.catalogItemId, organizationId: ctx.organizationId },
    });
    if (!existing) {
      throw new Error("CATALOG_ITEM_NOT_FOUND");
    }

    const updated = await tx.catalogItem.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: empty(input.description) }
          : {}),
        ...(input.itemType !== undefined ? { itemType: input.itemType } : {}),
        ...(input.unitPrice !== undefined
          ? { unitPrice: money(input.unitPrice).toFixed(4) }
          : {}),
        ...(input.incomeAccountId !== undefined
          ? { incomeAccountId: input.incomeAccountId || null }
          : {}),
        ...(input.expenseAccountId !== undefined
          ? { expenseAccountId: input.expenseAccountId || null }
          : {}),
        ...(input.defaultTaxRateId !== undefined
          ? { defaultTaxRateId: input.defaultTaxRateId || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        incomeAccount: { select: { id: true, code: true, name: true, category: true } },
        expenseAccount: { select: { id: true, code: true, name: true, category: true } },
        defaultTaxRate: { select: { id: true, code: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "catalogItem.update",
        entityType: "CatalogItem",
        entityId: updated.id,
        beforeState: {
          name: existing.name,
          unitPrice: existing.unitPrice.toString(),
          incomeAccountId: existing.incomeAccountId,
          expenseAccountId: existing.expenseAccountId,
          defaultTaxRateId: existing.defaultTaxRateId,
          isActive: existing.isActive,
        },
        afterState: {
          name: updated.name,
          unitPrice: updated.unitPrice.toString(),
          incomeAccountId: updated.incomeAccountId,
          expenseAccountId: updated.expenseAccountId,
          defaultTaxRateId: updated.defaultTaxRateId,
          isActive: updated.isActive,
        },
      },
      tx,
    );

    return toDto(updated);
  });
}

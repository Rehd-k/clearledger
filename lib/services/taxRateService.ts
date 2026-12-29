import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { TaxType } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import { formatMoney, money } from "@/lib/utils/decimal";

export type TaxRateDto = {
  id: string;
  code: string;
  name: string;
  taxType: TaxType;
  ratePercent: string;
  payableAccountId: string | null;
  payableAccountCode: string | null;
  payableAccountName: string | null;
  receivableAccountId: string | null;
  receivableAccountCode: string | null;
  receivableAccountName: string | null;
  isActive: boolean;
};

export type CreateTaxRateInput = {
  code: string;
  name: string;
  taxType: TaxType;
  ratePercent: string;
  payableAccountId?: string | null;
  receivableAccountId?: string | null;
  isActive?: boolean;
};

export type UpdateTaxRateInput = {
  taxRateId: string;
  name?: string;
  ratePercent?: string;
  payableAccountId?: string | null;
  receivableAccountId?: string | null;
  isActive?: boolean;
};

type AccountPick = { id: string; code: string; name: string };

function toDto(
  row: {
    id: string;
    code: string;
    name: string;
    taxType: TaxType;
    ratePercent: { toString(): string };
    payableAccountId: string | null;
    receivableAccountId: string | null;
    isActive: boolean;
    payableAccount: AccountPick | null;
    receivableAccount: AccountPick | null;
  },
): TaxRateDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    taxType: row.taxType,
    ratePercent: formatMoney(row.ratePercent.toString(), 4),
    payableAccountId: row.payableAccountId,
    payableAccountCode: row.payableAccount?.code ?? null,
    payableAccountName: row.payableAccount?.name ?? null,
    receivableAccountId: row.receivableAccountId,
    receivableAccountCode: row.receivableAccount?.code ?? null,
    receivableAccountName: row.receivableAccount?.name ?? null,
    isActive: row.isActive,
  };
}

const accountSelect = { id: true, code: true, name: true } as const;

async function assertOrgAccount(
  organizationId: string,
  accountId: string | null | undefined,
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
  return account;
}

export async function listTaxRates(organizationId: string): Promise<TaxRateDto[]> {
  const rows = await prisma.taxRate.findMany({
    where: { organizationId },
    include: {
      payableAccount: { select: accountSelect },
      receivableAccount: { select: accountSelect },
    },
    orderBy: [{ taxType: "asc" }, { code: "asc" }],
  });
  return rows.map(toDto);
}

export async function createTaxRate(ctx: ServiceContext, input: CreateTaxRateInput) {
  const code = input.code.trim();
  const name = input.name.trim();
  const rate = money(input.ratePercent);
  if (rate.isNeg()) {
    throw new Error("INVALID_RATE");
  }

  await assertOrgAccount(ctx.organizationId, input.payableAccountId, "PAYABLE");
  await assertOrgAccount(ctx.organizationId, input.receivableAccountId, "RECEIVABLE");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.taxRate.findUnique({
      where: {
        organizationId_code: { organizationId: ctx.organizationId, code },
      },
    });
    if (existing) {
      throw new Error("CODE_IN_USE");
    }

    const created = await tx.taxRate.create({
      data: {
        organizationId: ctx.organizationId,
        code,
        name,
        taxType: input.taxType,
        ratePercent: rate.toFixed(4),
        payableAccountId: input.payableAccountId || null,
        receivableAccountId: input.receivableAccountId || null,
        isActive: input.isActive ?? true,
      },
      include: {
        payableAccount: { select: accountSelect },
        receivableAccount: { select: accountSelect },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "taxRate.create",
        entityType: "TaxRate",
        entityId: created.id,
        afterState: {
          code: created.code,
          name: created.name,
          taxType: created.taxType,
          ratePercent: created.ratePercent.toString(),
          payableAccountId: created.payableAccountId,
          receivableAccountId: created.receivableAccountId,
        },
      },
      tx,
    );

    return toDto(created);
  });
}

export async function updateTaxRate(ctx: ServiceContext, input: UpdateTaxRateInput) {
  if (input.ratePercent !== undefined && money(input.ratePercent).isNeg()) {
    throw new Error("INVALID_RATE");
  }
  if (input.payableAccountId !== undefined) {
    await assertOrgAccount(ctx.organizationId, input.payableAccountId, "PAYABLE");
  }
  if (input.receivableAccountId !== undefined) {
    await assertOrgAccount(ctx.organizationId, input.receivableAccountId, "RECEIVABLE");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.taxRate.findFirst({
      where: { id: input.taxRateId, organizationId: ctx.organizationId },
    });
    if (!existing) {
      throw new Error("TAX_RATE_NOT_FOUND");
    }

    const updated = await tx.taxRate.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.ratePercent !== undefined
          ? { ratePercent: money(input.ratePercent).toFixed(4) }
          : {}),
        ...(input.payableAccountId !== undefined
          ? { payableAccountId: input.payableAccountId || null }
          : {}),
        ...(input.receivableAccountId !== undefined
          ? { receivableAccountId: input.receivableAccountId || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        payableAccount: { select: accountSelect },
        receivableAccount: { select: accountSelect },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "taxRate.update",
        entityType: "TaxRate",
        entityId: updated.id,
        beforeState: {
          name: existing.name,
          ratePercent: existing.ratePercent.toString(),
          payableAccountId: existing.payableAccountId,
          receivableAccountId: existing.receivableAccountId,
          isActive: existing.isActive,
        },
        afterState: {
          name: updated.name,
          ratePercent: updated.ratePercent.toString(),
          payableAccountId: updated.payableAccountId,
          receivableAccountId: updated.receivableAccountId,
          isActive: updated.isActive,
        },
      },
      tx,
    );

    return toDto(updated);
  });
}

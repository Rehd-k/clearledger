import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { ContactType } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import { sumOpenArForContact } from "@/lib/services/invoiceService";
import { sumOpenApForContact } from "@/lib/services/vendorBillService";
import { formatMoney, money } from "@/lib/utils/decimal";

export type ContactDto = {
  id: string;
  code: string;
  name: string;
  contactType: ContactType;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  paymentTermsDays: number;
  creditLimit: string;
  defaultArAccountId: string | null;
  defaultArAccountCode: string | null;
  defaultArAccountName: string | null;
  defaultApAccountId: string | null;
  defaultApAccountCode: string | null;
  defaultApAccountName: string | null;
  taxRegistrationNo: string | null;
  isActive: boolean;
  /** Open AR (customers) or AP (vendors) balance from issued documents. */
  balanceOutstanding: string;
};

export type CreateContactInput = {
  code: string;
  name: string;
  contactType: ContactType;
  email?: string | null;
  phone?: string | null;
  billingAddress?: string | null;
  paymentTermsDays?: number;
  creditLimit?: string;
  defaultArAccountId?: string | null;
  defaultApAccountId?: string | null;
  taxRegistrationNo?: string | null;
  isActive?: boolean;
};

export type UpdateContactInput = {
  contactId: string;
  name?: string;
  contactType?: ContactType;
  email?: string | null;
  phone?: string | null;
  billingAddress?: string | null;
  paymentTermsDays?: number;
  creditLimit?: string;
  defaultArAccountId?: string | null;
  defaultApAccountId?: string | null;
  taxRegistrationNo?: string | null;
  isActive?: boolean;
};

type AccountPick = { id: string; code: string; name: string };

const accountSelect = { id: true, code: true, name: true } as const;

function empty(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function toDto(row: {
  id: string;
  code: string;
  name: string;
  contactType: ContactType;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  paymentTermsDays: number;
  creditLimit: { toString(): string };
  defaultArAccountId: string | null;
  defaultApAccountId: string | null;
  taxRegistrationNo: string | null;
  isActive: boolean;
  defaultArAccount: AccountPick | null;
  defaultApAccount: AccountPick | null;
}): ContactDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    contactType: row.contactType,
    email: row.email,
    phone: row.phone,
    billingAddress: row.billingAddress,
    paymentTermsDays: row.paymentTermsDays,
    creditLimit: formatMoney(row.creditLimit.toString(), 4),
    defaultArAccountId: row.defaultArAccountId,
    defaultArAccountCode: row.defaultArAccount?.code ?? null,
    defaultArAccountName: row.defaultArAccount?.name ?? null,
    defaultApAccountId: row.defaultApAccountId,
    defaultApAccountCode: row.defaultApAccount?.code ?? null,
    defaultApAccountName: row.defaultApAccount?.name ?? null,
    taxRegistrationNo: row.taxRegistrationNo,
    isActive: row.isActive,
    balanceOutstanding: formatMoney(0, 4),
  };
}

async function withBalance(
  organizationId: string,
  dto: ContactDto,
): Promise<ContactDto> {
  if (dto.contactType === "VENDOR") {
    return {
      ...dto,
      balanceOutstanding: await sumOpenApForContact(organizationId, dto.id),
    };
  }
  if (dto.contactType === "CUSTOMER") {
    return {
      ...dto,
      balanceOutstanding: await sumOpenArForContact(organizationId, dto.id),
    };
  }
  const ar = money(await sumOpenArForContact(organizationId, dto.id));
  const ap = money(await sumOpenApForContact(organizationId, dto.id));
  return {
    ...dto,
    balanceOutstanding: formatMoney(ar.plus(ap), 4),
  };
}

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

async function resolveDefaultControlAccount(
  organizationId: string,
  code: string,
): Promise<string | null> {
  const account = await prisma.account.findUnique({
    where: { organizationId_code: { organizationId, code } },
    select: { id: true },
  });
  return account?.id ?? null;
}

export async function listContacts(organizationId: string): Promise<ContactDto[]> {
  const rows = await prisma.contact.findMany({
    where: { organizationId },
    include: {
      defaultArAccount: { select: accountSelect },
      defaultApAccount: { select: accountSelect },
    },
    orderBy: [{ name: "asc" }, { code: "asc" }],
  });
  return Promise.all(rows.map((row) => withBalance(organizationId, toDto(row))));
}

export async function createContact(ctx: ServiceContext, input: CreateContactInput) {
  const code = input.code.trim();
  const name = input.name.trim();
  const creditLimit = money(input.creditLimit ?? "0");
  if (creditLimit.isNeg()) {
    throw new Error("INVALID_CREDIT_LIMIT");
  }

  let arId = input.defaultArAccountId || null;
  let apId = input.defaultApAccountId || null;

  if (!arId && (input.contactType === "CUSTOMER" || input.contactType === "BOTH")) {
    arId = await resolveDefaultControlAccount(ctx.organizationId, "1200");
  }
  if (!apId && (input.contactType === "VENDOR" || input.contactType === "BOTH")) {
    apId = await resolveDefaultControlAccount(ctx.organizationId, "2100");
  }

  await assertOrgAccount(ctx.organizationId, arId, "AR");
  await assertOrgAccount(ctx.organizationId, apId, "AP");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.contact.findUnique({
      where: {
        organizationId_code: { organizationId: ctx.organizationId, code },
      },
    });
    if (existing) {
      throw new Error("CODE_IN_USE");
    }

    const created = await tx.contact.create({
      data: {
        organizationId: ctx.organizationId,
        code,
        name,
        contactType: input.contactType,
        email: empty(input.email ?? null),
        phone: empty(input.phone ?? null),
        billingAddress: empty(input.billingAddress ?? null),
        paymentTermsDays: input.paymentTermsDays ?? 30,
        creditLimit: creditLimit.toFixed(4),
        defaultArAccountId: arId,
        defaultApAccountId: apId,
        taxRegistrationNo: empty(input.taxRegistrationNo ?? null),
        isActive: input.isActive ?? true,
      },
      include: {
        defaultArAccount: { select: accountSelect },
        defaultApAccount: { select: accountSelect },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "contact.create",
        entityType: "Contact",
        entityId: created.id,
        afterState: {
          code: created.code,
          name: created.name,
          contactType: created.contactType,
          creditLimit: created.creditLimit.toString(),
          defaultArAccountId: created.defaultArAccountId,
          defaultApAccountId: created.defaultApAccountId,
        },
      },
      tx,
    );

    return toDto(created);
  });
}

export async function updateContact(ctx: ServiceContext, input: UpdateContactInput) {
  if (input.creditLimit !== undefined && money(input.creditLimit).isNeg()) {
    throw new Error("INVALID_CREDIT_LIMIT");
  }
  if (input.defaultArAccountId !== undefined) {
    await assertOrgAccount(ctx.organizationId, input.defaultArAccountId, "AR");
  }
  if (input.defaultApAccountId !== undefined) {
    await assertOrgAccount(ctx.organizationId, input.defaultApAccountId, "AP");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.contact.findFirst({
      where: { id: input.contactId, organizationId: ctx.organizationId },
    });
    if (!existing) {
      throw new Error("CONTACT_NOT_FOUND");
    }

    const updated = await tx.contact.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.contactType !== undefined ? { contactType: input.contactType } : {}),
        ...(input.email !== undefined ? { email: empty(input.email) } : {}),
        ...(input.phone !== undefined ? { phone: empty(input.phone) } : {}),
        ...(input.billingAddress !== undefined
          ? { billingAddress: empty(input.billingAddress) }
          : {}),
        ...(input.paymentTermsDays !== undefined
          ? { paymentTermsDays: input.paymentTermsDays }
          : {}),
        ...(input.creditLimit !== undefined
          ? { creditLimit: money(input.creditLimit).toFixed(4) }
          : {}),
        ...(input.defaultArAccountId !== undefined
          ? { defaultArAccountId: input.defaultArAccountId || null }
          : {}),
        ...(input.defaultApAccountId !== undefined
          ? { defaultApAccountId: input.defaultApAccountId || null }
          : {}),
        ...(input.taxRegistrationNo !== undefined
          ? { taxRegistrationNo: empty(input.taxRegistrationNo) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        defaultArAccount: { select: accountSelect },
        defaultApAccount: { select: accountSelect },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "contact.update",
        entityType: "Contact",
        entityId: updated.id,
        beforeState: {
          name: existing.name,
          contactType: existing.contactType,
          creditLimit: existing.creditLimit.toString(),
          isActive: existing.isActive,
        },
        afterState: {
          name: updated.name,
          contactType: updated.contactType,
          creditLimit: updated.creditLimit.toString(),
          isActive: updated.isActive,
        },
      },
      tx,
    );

    return toDto(updated);
  });
}

import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { auditService } from "@/lib/services/auditService";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type BankAccountDto = {
  id: string;
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  currency: string;
  isActive: boolean;
  glAccountId: string;
  glAccountCode: string;
  glAccountName: string;
  /** Net posted GL balance (debits − credits) for the linked cash account. */
  glBalance: string;
};

function isCashLikeAccount(account: {
  category: string;
  allowDirectPosting: boolean;
  subCategory: string | null;
}): boolean {
  if (account.category !== "ASSET" || !account.allowDirectPosting) return false;
  // Prefer subCategory Cash when set; allow null for older/template variants.
  if (account.subCategory && account.subCategory !== "Cash") return false;
  return true;
}

export async function listBankAccounts(
  organizationId: string,
): Promise<BankAccountDto[]> {
  const accounts = await prisma.bankAccount.findMany({
    where: { organizationId },
    include: {
      glAccount: { select: { id: true, code: true, name: true } },
    },
    orderBy: { name: "asc" },
  });

  const glIds = accounts.map((a) => a.glAccountId);
  const aggregates = await prisma.journalLine.groupBy({
    by: ["accountId"],
    where: {
      organizationId,
      accountId: { in: glIds },
      journalEntry: { status: "POSTED" },
    },
    _sum: { baseDebit: true, baseCredit: true },
  });
  const balByAccount = new Map(
    aggregates.map((row) => {
      const debit = money(row._sum.baseDebit?.toString() ?? 0);
      const credit = money(row._sum.baseCredit?.toString() ?? 0);
      return [row.accountId, debit.minus(credit)] as const;
    }),
  );

  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    bankName: account.bankName,
    accountNumber: account.accountNumber,
    currency: account.currency,
    isActive: account.isActive,
    glAccountId: account.glAccountId,
    glAccountCode: account.glAccount.code,
    glAccountName: account.glAccount.name,
    glBalance: formatMoney(balByAccount.get(account.glAccountId) ?? money(0), 4),
  }));
}

export async function listUnlinkedCashGlOptions(organizationId: string) {
  const linked = await prisma.bankAccount.findMany({
    where: { organizationId },
    select: { glAccountId: true },
  });
  const linkedIds = new Set(linked.map((l) => l.glAccountId));

  const accounts = await prisma.account.findMany({
    where: {
      organizationId,
      category: "ASSET",
      allowDirectPosting: true,
      OR: [{ subCategory: "Cash" }, { subCategory: null }],
    },
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      subCategory: true,
      allowDirectPosting: true,
    },
    orderBy: { code: "asc" },
  });

  return accounts
    .filter((a) => isCashLikeAccount(a) && !linkedIds.has(a.id))
    .map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      category: a.category,
      allowDirectPosting: a.allowDirectPosting,
    }));
}

export async function createBankAccount(
  ctx: ServiceContext,
  input: {
    glAccountId: string;
    name: string;
    bankName?: string | null;
    accountNumber?: string | null;
  },
): Promise<BankAccountDto> {
  const gl = await prisma.account.findFirst({
    where: { id: input.glAccountId, organizationId: ctx.organizationId },
  });
  if (!gl || !isCashLikeAccount(gl)) {
    throw new Error("GL_ACCOUNT_INVALID");
  }

  const existing = await prisma.bankAccount.findUnique({
    where: { glAccountId: gl.id },
  });
  if (existing) {
    throw new Error("GL_ACCOUNT_ALREADY_LINKED");
  }

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
    select: { baseCurrency: true },
  });

  const created = await prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.create({
      data: {
        organizationId: ctx.organizationId,
        glAccountId: gl.id,
        name: input.name.trim(),
        bankName: input.bankName?.trim() || null,
        accountNumber: input.accountNumber?.trim() || null,
        currency: org.baseCurrency,
      },
      include: {
        glAccount: { select: { id: true, code: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "banking.account.create",
        entityType: "BankAccount",
        entityId: account.id,
        afterState: {
          name: account.name,
          glAccountId: account.glAccountId,
          glAccountCode: account.glAccount.code,
        },
      },
      tx,
    );

    return account;
  });

  return {
    id: created.id,
    name: created.name,
    bankName: created.bankName,
    accountNumber: created.accountNumber,
    currency: created.currency,
    isActive: created.isActive,
    glAccountId: created.glAccountId,
    glAccountCode: created.glAccount.code,
    glAccountName: created.glAccount.name,
    glBalance: formatMoney(0, 4),
  };
}

export async function getBankGlBalance(
  organizationId: string,
  glAccountId: string,
  asOfDate?: Date,
) {
  const lines = await prisma.journalLine.findMany({
    where: {
      organizationId,
      accountId: glAccountId,
      journalEntry: {
        status: "POSTED",
        ...(asOfDate ? { entryDate: { lte: asOfDate } } : {}),
      },
    },
    select: { baseDebit: true, baseCredit: true },
  });

  return sumMoney(
    lines.map((l) => money(l.baseDebit.toString()).minus(l.baseCredit.toString())),
  );
}

import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

export type PayrollGlAccounts = {
  wageExpenseAccountId: string;
  taxPayableAccountId: string;
  pensionPayableAccountId: string;
  netPayableAccountId: string;
  wageExpenseCode: string;
  taxPayableCode: string;
  pensionPayableCode: string;
  netPayableCode: string;
};

const WAGE_CODES = ["5210"] as const;
const TAX_CODES = ["2200"] as const;
const PENSION_CODES = ["2410"] as const;
const NET_CODES = ["2400"] as const;

/**
 * Resolve (and lazily create if missing) the four payroll GL accounts.
 * Existing orgs seeded before Stage 9 may lack 2400/2410.
 */
export async function resolvePayrollGlAccounts(
  organizationId: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<PayrollGlAccounts> {
  const accounts = await tx.account.findMany({
    where: {
      organizationId,
      code: {
        in: [...WAGE_CODES, ...TAX_CODES, ...PENSION_CODES, ...NET_CODES],
      },
    },
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      allowDirectPosting: true,
      parentId: true,
      depth: true,
    },
  });

  const byCode = new Map(accounts.map((a) => [a.code, a]));

  let wage = byCode.get("5210");
  let tax = byCode.get("2200");
  let pension = byCode.get("2410");
  let net = byCode.get("2400");

  if (!wage || !tax) {
    throw new Error("PAYROLL_GL_MISSING");
  }

  if (!net) {
    const liabilityParent = await tx.account.findFirst({
      where: {
        organizationId,
        category: "LIABILITY",
        OR: [{ code: "2005" }, { code: "2000" }],
      },
      orderBy: { code: "asc" },
      select: { id: true, depth: true },
    });
    net = await tx.account.create({
      data: {
        organizationId,
        code: "2400",
        name: "Net Salaries Payable",
        description: "System payroll net pay clearing.",
        category: "LIABILITY",
        subCategory: "Payroll",
        normalBalance: "CREDIT",
        parentId: liabilityParent?.id ?? null,
        depth: liabilityParent ? liabilityParent.depth + 1 : 0,
        isSystemAccount: true,
        allowDirectPosting: false,
      },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        allowDirectPosting: true,
        parentId: true,
        depth: true,
      },
    });
  }

  if (!pension) {
    const liabilityParent = await tx.account.findFirst({
      where: {
        organizationId,
        category: "LIABILITY",
        OR: [{ code: "2005" }, { code: "2000" }],
      },
      orderBy: { code: "asc" },
      select: { id: true, depth: true },
    });
    pension = await tx.account.create({
      data: {
        organizationId,
        code: "2410",
        name: "Pension Payable",
        description: "System pension/statutory clearing.",
        category: "LIABILITY",
        subCategory: "Payroll",
        normalBalance: "CREDIT",
        parentId: liabilityParent?.id ?? null,
        depth: liabilityParent ? liabilityParent.depth + 1 : 0,
        isSystemAccount: true,
        allowDirectPosting: true,
      },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        allowDirectPosting: true,
        parentId: true,
        depth: true,
      },
    });
  }

  return {
    wageExpenseAccountId: wage.id,
    taxPayableAccountId: tax.id,
    pensionPayableAccountId: pension.id,
    netPayableAccountId: net.id,
    wageExpenseCode: wage.code,
    taxPayableCode: tax.code,
    pensionPayableCode: pension.code,
    netPayableCode: net.code,
  };
}

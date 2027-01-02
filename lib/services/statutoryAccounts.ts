import "server-only";

import { defaultClassification } from "@/lib/accounting/classification";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

type DbClient = Prisma.TransactionClient | typeof prisma;

type StatutoryLeaf = {
  code: string;
  name: string;
  category: "ASSET" | "LIABILITY" | "EXPENSE";
  subCategory: string;
  parentCodes: string[];
  description: string;
};

const STATUTORY_LEAVES: StatutoryLeaf[] = [
  {
    code: "1220",
    name: "WHT Receivable",
    category: "ASSET",
    subCategory: "Tax",
    parentCodes: ["1100", "1000"],
    description: "Withholding tax suffered / receivable.",
  },
  {
    code: "2210",
    name: "WHT Payable",
    category: "LIABILITY",
    subCategory: "Tax",
    parentCodes: ["2005", "2000"],
    description: "Withholding tax deducted and payable to FIRS.",
  },
  {
    code: "2220",
    name: "Income Tax Payable",
    category: "LIABILITY",
    subCategory: "Tax",
    parentCodes: ["2005", "2000"],
    description: "Current income tax payable.",
  },
  {
    code: "5260",
    name: "Finance Costs",
    category: "EXPENSE",
    subCategory: "Operating",
    parentCodes: ["5200", "5000"],
    description: "Interest and other finance costs.",
  },
  {
    code: "5900",
    name: "Income Tax Expense",
    category: "EXPENSE",
    subCategory: "Tax",
    parentCodes: ["5000"],
    description: "Current income tax expense.",
  },
];

/**
 * Ensure IFRS / Nigerian statutory control accounts exist for orgs seeded
 * before the IFRS for SMEs chart update.
 */
export async function ensureStatutoryAccounts(
  organizationId: string,
  tx: DbClient = prisma,
): Promise<void> {
  const existing = await tx.account.findMany({
    where: {
      organizationId,
      code: { in: STATUTORY_LEAVES.map((leaf) => leaf.code) },
    },
    select: { code: true },
  });
  const have = new Set(existing.map((row) => row.code));

  for (const leaf of STATUTORY_LEAVES) {
    if (have.has(leaf.code)) continue;
    const parent = await tx.account.findFirst({
      where: {
        organizationId,
        code: { in: leaf.parentCodes },
      },
      orderBy: { code: "asc" },
      select: { id: true, depth: true },
    });
    const classification = defaultClassification(leaf);
    await tx.account.create({
      data: {
        organizationId,
        code: leaf.code,
        name: leaf.name,
        description: leaf.description,
        category: leaf.category,
        subCategory: leaf.subCategory,
        normalBalance:
          leaf.category === "ASSET" || leaf.category === "EXPENSE"
            ? "DEBIT"
            : "CREDIT",
        liquidityClass: classification.liquidityClass,
        cashFlowClass: classification.cashFlowClass,
        incomeClass: classification.incomeClass,
        parentId: parent?.id ?? null,
        depth: parent ? parent.depth + 1 : 0,
        isSystemAccount: true,
        allowDirectPosting: true,
      },
    });
  }
}

export async function resolveWhtAccounts(
  organizationId: string,
  tx: DbClient = prisma,
) {
  await ensureStatutoryAccounts(organizationId, tx);
  const receivable = await tx.account.findUnique({
    where: { organizationId_code: { organizationId, code: "1220" } },
    select: { id: true },
  });
  const payable = await tx.account.findUnique({
    where: { organizationId_code: { organizationId, code: "2210" } },
    select: { id: true },
  });
  if (!receivable || !payable) {
    throw new Error("WHT_ACCOUNTS_MISSING");
  }
  return { whtReceivableId: receivable.id, whtPayableId: payable.id };
}

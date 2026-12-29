import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { AccountCategory } from "@/lib/generated/prisma/enums";

export type AccountOption = {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  allowDirectPosting: boolean;
};

export async function listAccountOptions(
  organizationId: string,
  opts?: {
    categories?: AccountCategory[];
    postableOnly?: boolean;
  },
): Promise<AccountOption[]> {
  return prisma.account.findMany({
    where: {
      organizationId,
      ...(opts?.categories?.length
        ? { category: { in: opts.categories } }
        : {}),
      ...(opts?.postableOnly ? { allowDirectPosting: true } : {}),
    },
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      allowDirectPosting: true,
    },
    orderBy: { code: "asc" },
  });
}

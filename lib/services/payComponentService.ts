import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { PayComponentKind } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";

export type PayComponentDto = {
  id: string;
  code: string;
  name: string;
  kind: PayComponentKind;
  isSystem: boolean;
  isTaxable: boolean;
  glAccountId: string | null;
};

const SYSTEM_COMPONENTS: Array<{
  code: string;
  name: string;
  kind: PayComponentKind;
  isTaxable: boolean;
}> = [
  { code: "BASIC", name: "Basic Salary", kind: "EARNING", isTaxable: true },
  {
    code: "TAX",
    name: "Income Tax Withholding",
    kind: "DEDUCTION",
    isTaxable: false,
  },
  {
    code: "PENSION",
    name: "Employee Pension",
    kind: "DEDUCTION",
    isTaxable: false,
  },
  {
    code: "ER_PENSION",
    name: "Employer Pension",
    kind: "EMPLOYER_CONTRIBUTION",
    isTaxable: false,
  },
];

function mapComponent(row: {
  id: string;
  code: string;
  name: string;
  kind: PayComponentKind;
  isSystem: boolean;
  isTaxable: boolean;
  glAccountId: string | null;
}): PayComponentDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    kind: row.kind,
    isSystem: row.isSystem,
    isTaxable: row.isTaxable,
    glAccountId: row.glAccountId,
  };
}

/** Ensure BASIC / TAX / PENSION / ER_PENSION exist for the org. */
export async function ensureSystemPayComponents(
  organizationId: string,
): Promise<PayComponentDto[]> {
  for (const component of SYSTEM_COMPONENTS) {
    await prisma.payComponent.upsert({
      where: {
        organizationId_code: {
          organizationId,
          code: component.code,
        },
      },
      create: {
        organizationId,
        code: component.code,
        name: component.name,
        kind: component.kind,
        isSystem: true,
        isTaxable: component.isTaxable,
      },
      update: {},
    });
  }

  return listPayComponents(organizationId);
}

export async function listPayComponents(
  organizationId: string,
): Promise<PayComponentDto[]> {
  const rows = await prisma.payComponent.findMany({
    where: { organizationId },
    orderBy: [{ kind: "asc" }, { code: "asc" }],
  });
  return rows.map(mapComponent);
}

export async function createPayComponent(
  ctx: ServiceContext,
  input: {
    code: string;
    name: string;
    kind: PayComponentKind;
    isTaxable?: boolean;
    glAccountId?: string | null;
  },
): Promise<PayComponentDto> {
  if (input.glAccountId) {
    const account = await prisma.account.findFirst({
      where: {
        id: input.glAccountId,
        organizationId: ctx.organizationId,
        allowDirectPosting: true,
      },
    });
    if (!account) {
      throw new Error("GL_ACCOUNT_INVALID");
    }
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.payComponent.create({
        data: {
          organizationId: ctx.organizationId,
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          kind: input.kind,
          isSystem: false,
          isTaxable: input.isTaxable ?? input.kind === "EARNING",
          glAccountId: input.glAccountId || null,
        },
      });

      await auditService.log(
        {
          organizationId: ctx.organizationId,
          actorUserId: ctx.userId,
          action: "pay_component.create",
          entityType: "PayComponent",
          entityId: row.id,
          afterState: {
            code: row.code,
            name: row.name,
            kind: row.kind,
          },
        },
        tx,
      );

      return row;
    });

    return mapComponent(created);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new Error("COMPONENT_CODE_TAKEN");
    }
    throw error;
  }
}

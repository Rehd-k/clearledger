import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  SYSTEM_ROLE_DEFINITIONS,
  type SystemRoleName,
} from "@/lib/permissions/roles";

type DbClient = Prisma.TransactionClient | typeof prisma;

/** Ensure all system roles exist for an organization (idempotent). */
export async function ensureSystemRoles(
  organizationId: string,
  tx: DbClient = prisma,
) {
  const existing = await tx.role.findMany({
    where: { organizationId, isSystemRole: true },
    select: { id: true, name: true, permissions: true },
  });

  const byName = new Map(existing.map((role) => [role.name, role]));
  const results = [];

  for (const definition of SYSTEM_ROLE_DEFINITIONS) {
    const current = byName.get(definition.name);
    if (!current) {
      const created = await tx.role.create({
        data: {
          organizationId,
          name: definition.name,
          isSystemRole: true,
          permissions: [...definition.permissions],
        },
      });
      results.push(created);
      continue;
    }

    const same =
      current.permissions.length === definition.permissions.length &&
      definition.permissions.every((p) => current.permissions.includes(p));

    if (!same) {
      const updated = await tx.role.update({
        where: { id: current.id },
        data: { permissions: [...definition.permissions] },
      });
      results.push(updated);
    } else {
      results.push(current);
    }
  }

  return results;
}

export async function listOrganizationRoles(organizationId: string) {
  await ensureSystemRoles(organizationId);
  return prisma.role.findMany({
    where: { organizationId },
    orderBy: [{ isSystemRole: "desc" }, { name: "asc" }],
  });
}

export async function getSystemRole(
  organizationId: string,
  name: SystemRoleName,
  tx: DbClient = prisma,
) {
  await ensureSystemRoles(organizationId, tx);
  return tx.role.findUniqueOrThrow({
    where: {
      organizationId_name: { organizationId, name },
    },
  });
}

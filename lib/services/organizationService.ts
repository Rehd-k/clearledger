import "server-only";

import { prisma } from "@/lib/db/prisma";
import { INTERACTIVE_TX } from "@/lib/db/tx";
import { auditService } from "@/lib/services/auditService";
import { hashPassword } from "@/lib/auth/password";
import { ensureSystemRoles, getSystemRole } from "@/lib/services/roleService";
import type { RegisterInput } from "@/lib/validators/auth";

/**
 * Registers a user, creates their first Organization, seeds system roles,
 * assigns CHIEF_ACCOUNTANT, and writes an AuditLog — all in one transaction.
 */
export async function registerWithOrganization(input: RegisterInput) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new Error("EMAIL_IN_USE");
  }

  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
      },
    });

    const organization = await tx.organization.create({
      data: {
        name: input.organizationName,
        legalName: input.organizationName,
        baseCurrency: input.baseCurrency,
      },
    });

    await ensureSystemRoles(organization.id, tx);
    const role = await getSystemRole(organization.id, "CHIEF_ACCOUNTANT", tx);

    const membership = await tx.membership.create({
      data: {
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
        status: "ACTIVE",
      },
    });

    await auditService.log(
      {
        organizationId: organization.id,
        actorUserId: user.id,
        action: "organization.create",
        entityType: "Organization",
        entityId: organization.id,
        afterState: {
          name: organization.name,
          baseCurrency: organization.baseCurrency,
          roleAssigned: "CHIEF_ACCOUNTANT",
          membershipId: membership.id,
        },
      },
      tx,
    );

    return { user, organization, role, membership };
  }, INTERACTIVE_TX);
}

export async function getActiveMembershipForUser(userId: string) {
  const membership = await prisma.membership.findFirst({
    where: { userId, status: "ACTIVE" },
    include: {
      role: true,
      organization: true,
    },
    orderBy: { createdAt: "asc" },
  });

  if (membership) {
    await ensureSystemRoles(membership.organizationId);
    return prisma.membership.findFirst({
      where: { id: membership.id, status: "ACTIVE" },
      include: {
        role: true,
        organization: true,
      },
    });
  }

  return null;
}

import "server-only";

import { hashPassword } from "@/lib/auth/password";
import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { auditService } from "@/lib/services/auditService";
import { ensureSystemRoles } from "@/lib/services/roleService";
import type { SystemRoleName } from "@/lib/permissions/roles";

export async function listTeamMembers(organizationId: string) {
  await ensureSystemRoles(organizationId);
  return prisma.membership.findMany({
    where: { organizationId },
    include: {
      user: { select: { id: true, email: true, name: true } },
      role: { select: { id: true, name: true, permissions: true, isSystemRole: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function inviteMember(
  ctx: ServiceContext,
  input: {
    email: string;
    name: string;
    roleName: SystemRoleName;
    temporaryPassword: string;
  },
) {
  await ensureSystemRoles(ctx.organizationId);

  const role = await prisma.role.findUnique({
    where: {
      organizationId_name: {
        organizationId: ctx.organizationId,
        name: input.roleName,
      },
    },
  });

  if (!role) {
    throw new Error("ROLE_NOT_FOUND");
  }

  const email = input.email.trim().toLowerCase();
  let user = await prisma.user.findUnique({ where: { email } });

  return prisma.$transaction(async (tx) => {
    if (!user) {
      const passwordHash = await hashPassword(input.temporaryPassword);
      user = await tx.user.create({
        data: {
          email,
          name: input.name.trim(),
          passwordHash,
        },
      });
    }

    const existingMembership = await tx.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: ctx.organizationId,
        },
      },
    });

    if (existingMembership) {
      throw new Error("ALREADY_MEMBER");
    }

    const membership = await tx.membership.create({
      data: {
        userId: user.id,
        organizationId: ctx.organizationId,
        roleId: role.id,
        status: "ACTIVE",
      },
      include: {
        user: { select: { id: true, email: true, name: true } },
        role: { select: { id: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "membership.invite",
        entityType: "Membership",
        entityId: membership.id,
        afterState: {
          email: membership.user.email,
          roleName: membership.role.name,
          status: membership.status,
        },
      },
      tx,
    );

    return membership;
  });
}

export async function changeMemberRole(
  ctx: ServiceContext,
  input: { membershipId: string; roleName: SystemRoleName },
) {
  await ensureSystemRoles(ctx.organizationId);

  const membership = await prisma.membership.findFirst({
    where: { id: input.membershipId, organizationId: ctx.organizationId },
    include: { role: true, user: { select: { email: true } } },
  });

  if (!membership) {
    throw new Error("MEMBERSHIP_NOT_FOUND");
  }

  if (membership.userId === ctx.userId && membership.role.name === "CHIEF_ACCOUNTANT") {
    throw new Error("CANNOT_DEMOTE_SELF");
  }

  const role = await prisma.role.findUnique({
    where: {
      organizationId_name: {
        organizationId: ctx.organizationId,
        name: input.roleName,
      },
    },
  });

  if (!role) {
    throw new Error("ROLE_NOT_FOUND");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.membership.update({
      where: { id: membership.id },
      data: { roleId: role.id },
      include: {
        user: { select: { id: true, email: true, name: true } },
        role: { select: { id: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "membership.role_change",
        entityType: "Membership",
        entityId: membership.id,
        beforeState: { roleName: membership.role.name },
        afterState: { roleName: updated.role.name, email: updated.user.email },
      },
      tx,
    );

    return updated;
  });
}

export async function setMemberStatus(
  ctx: ServiceContext,
  input: { membershipId: string; status: "ACTIVE" | "SUSPENDED" },
) {
  const membership = await prisma.membership.findFirst({
    where: { id: input.membershipId, organizationId: ctx.organizationId },
    include: { role: true, user: { select: { email: true } } },
  });

  if (!membership) {
    throw new Error("MEMBERSHIP_NOT_FOUND");
  }

  if (membership.userId === ctx.userId) {
    throw new Error("CANNOT_SUSPEND_SELF");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.membership.update({
      where: { id: membership.id },
      data: { status: input.status },
      include: {
        user: { select: { id: true, email: true, name: true } },
        role: { select: { id: true, name: true } },
      },
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action:
          input.status === "SUSPENDED"
            ? "membership.suspend"
            : "membership.reactivate",
        entityType: "Membership",
        entityId: membership.id,
        beforeState: { status: membership.status },
        afterState: { status: updated.status, email: updated.user.email },
      },
      tx,
    );

    return updated;
  });
}

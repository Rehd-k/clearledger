import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

export type AuditLogInput = {
  organizationId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Prisma.InputJsonValue | null;
  afterState?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
};

/**
 * Append-only audit trail. Prefer calling inside the same prisma.$transaction
 * as the mutation when possible (pass `tx`).
 */
export async function log(
  input: AuditLogInput,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return tx.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeState: input.beforeState ?? undefined,
      afterState: input.afterState ?? undefined,
      ipAddress: input.ipAddress ?? undefined,
    },
  });
}

export const auditService = { log };

import "server-only";

import { auditService } from "@/lib/services/auditService";
import type { ServiceContext } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/check";
import type { PermissionKey } from "@/lib/permissions/keys";

export class ForbiddenError extends Error {
  readonly code = "FORBIDDEN" as const;
  readonly permission: PermissionKey;

  constructor(permission: PermissionKey) {
    super(`FORBIDDEN: missing permission ${permission}`);
    this.name = "ForbiddenError";
    this.permission = permission;
  }
}

export type ForbiddenResult = {
  ok: false;
  code: "FORBIDDEN";
  permission: PermissionKey;
  message: string;
};

/**
 * Enforce RBAC at the Server Action boundary.
 * On failure: writes AuditLog and throws ForbiddenError.
 */
export async function requirePermission(
  ctx: ServiceContext,
  permission: PermissionKey,
): Promise<void> {
  if (hasPermission(ctx.permissions, permission)) {
    return;
  }

  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "rbac.forbidden",
    entityType: "Permission",
    entityId: permission,
    afterState: {
      code: "FORBIDDEN",
      permission,
      roleName: ctx.roleName,
      membershipId: ctx.membershipId,
    },
  });

  throw new ForbiddenError(permission);
}

export function toForbiddenResult(error: unknown): ForbiddenResult | null {
  if (error instanceof ForbiddenError) {
    return {
      ok: false,
      code: "FORBIDDEN",
      permission: error.permission,
      message: error.message,
    };
  }
  return null;
}

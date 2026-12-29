"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  ForbiddenError,
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { auditService } from "@/lib/services/auditService";
import {
  deleteCustomEdge,
  saveNodePositions,
  saveViewport,
  setNodeExpanded,
  upsertCustomEdge,
} from "@/lib/services/canvasService";
import {
  deleteCustomEdgeSchema,
  saveNodePositionsSchema,
  saveViewportSchema,
  setNodeExpandedSchema,
  upsertCustomEdgeSchema,
} from "@/lib/validators/canvas";

export type CanvasActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
};

function forbiddenOrThrow(error: unknown): CanvasActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function mapError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong.";
  switch (error.message) {
    case "VIEW_NOT_FOUND":
      return "Canvas view was not found.";
    case "SELF_EDGE":
      return "Cannot connect an account to itself.";
    case "EDGE_NOT_FOUND":
      return "That allocation link was not found.";
    default:
      return error.message || "Request failed.";
  }
}

function revalidateCanvas() {
  revalidatePath("/canvas");
  revalidatePath("/accounts");
}

async function requireCoaAccess(
  ctx: Awaited<ReturnType<typeof requireTenantContext>>,
) {
  const allowed = [
    PERMISSIONS.COA_VIEW,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  ] as const;
  if (hasAnyPermission(ctx.permissions, [...allowed])) return;
  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "rbac.forbidden",
    entityType: "Permission",
    entityId: PERMISSIONS.COA_VIEW,
    afterState: {
      code: "FORBIDDEN",
      permission: PERMISSIONS.COA_VIEW,
      roleName: ctx.roleName,
    },
  });
  throw new ForbiddenError(PERMISSIONS.COA_VIEW);
}

export async function saveCanvasPositionsAction(
  input: unknown,
): Promise<CanvasActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireCoaAccess(ctx);

    const parsed = saveNodePositionsSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: "Invalid node positions." };
    }

    await saveNodePositions(ctx, parsed.data);
    return { ok: true, message: "Layout saved." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function saveCanvasViewportAction(
  input: unknown,
): Promise<CanvasActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireCoaAccess(ctx);

    const parsed = saveViewportSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: "Invalid viewport." };
    }

    await saveViewport(ctx, parsed.data);
    return { ok: true };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function setCanvasNodeExpandedAction(
  input: unknown,
): Promise<CanvasActionState> {
  try {
    const ctx = await requireTenantContext();
    await requireCoaAccess(ctx);

    const parsed = setNodeExpandedSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: "Invalid expand request." };
    }

    await setNodeExpanded(ctx, parsed.data);
    revalidateCanvas();
    return { ok: true };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function upsertCustomCanvasEdgeAction(
  _prev: CanvasActionState,
  formData: FormData,
): Promise<CanvasActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);

    const parsed = upsertCustomEdgeSchema.safeParse({
      viewId: formData.get("viewId"),
      sourceAccountId: formData.get("sourceAccountId"),
      targetAccountId: formData.get("targetAccountId"),
      label: formData.get("label") || null,
      weight: formData.get("weight") || null,
    });
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: "Invalid edge." };
    }

    await upsertCustomEdge(ctx, parsed.data);
    revalidateCanvas();
    return { ok: true, message: "Custom allocation edge saved." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

export async function deleteCustomCanvasEdgeAction(
  input: unknown,
): Promise<CanvasActionState> {
  try {
    const ctx = await requireTenantContext();
    await requirePermission(ctx, PERMISSIONS.COA_CREATE_EDIT_NEST);

    const parsed = deleteCustomEdgeSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, code: "ERROR", error: "Invalid unlink request." };
    }

    await deleteCustomEdge(ctx, parsed.data);
    revalidateCanvas();
    return { ok: true, message: "Allocation unlinked." };
  } catch (error) {
    try {
      return forbiddenOrThrow(error);
    } catch (e) {
      return { ok: false, code: "ERROR", error: mapError(e) };
    }
  }
}

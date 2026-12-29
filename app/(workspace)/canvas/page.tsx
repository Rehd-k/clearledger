import { redirect } from "next/navigation";

import { CanvasWorkspace } from "@/components/canvas/canvas-workspace";
import { requireTenantContext } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getCanvasWorkspace } from "@/lib/services/canvasService";
import type { CanvasPreset } from "@/lib/generated/prisma/enums";

export const instant = false;

type PageProps = {
  searchParams: Promise<{ preset?: string; focus?: string }>;
};

export default async function CanvasPage({ searchParams }: PageProps) {
  const ctx = await requireTenantContext();
  const params = await searchParams;

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.COA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.COA_CREATE_EDIT_NEST);

  if (!canView) {
    redirect("/dashboard");
  }

  const canEdit = hasPermission(
    ctx.permissions,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  );

  const preset: CanvasPreset =
    params.preset === "CASH_FLOW" ? "CASH_FLOW" : "COA_TREE";

  const { view, accounts, visibleNodes, displayEdges } =
    await getCanvasWorkspace(ctx, preset);

  if (accounts.length === 0) {
    redirect("/accounts");
  }

  return (
    <div data-canvas-shell className="h-full w-full">
      <CanvasWorkspace
        organizationId={ctx.organizationId}
        view={view}
        accounts={accounts}
        initialNodes={visibleNodes}
        initialEdges={displayEdges}
        canEdit={canEdit}
        focusAccountId={params.focus ?? null}
      />
    </div>
  );
}

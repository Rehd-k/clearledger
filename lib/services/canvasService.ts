import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import type {
  CanvasEdgeDto,
  CanvasNodeDto,
  CanvasViewDto,
} from "@/lib/canvas/types";
import { prisma } from "@/lib/db/prisma";
import {
  balanceAsOfForFiscalYear,
  resolveWorkspaceFiscalYear,
} from "@/lib/fiscal-year/workspace";
import type { CanvasEdgeKind, CanvasPreset } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import {
  listAccountsTree,
  type AccountDto,
} from "@/lib/services/accountService";
import { formatMoney, money } from "@/lib/utils/decimal";

export type { CanvasEdgeDto, CanvasNodeDto, CanvasViewDto };

const NODE_W = 280;
const NODE_H = 88;
const COL_GAP = 340;
const ROW_GAP = 24;

function flattenAccounts(roots: AccountDto[]): AccountDto[] {
  const out: AccountDto[] = [];
  const walk = (nodes: AccountDto[]) => {
    for (const n of nodes) {
      out.push(n);
      if (n.children.length) walk(n.children);
    }
  };
  walk(roots);
  return out;
}

function defaultName(preset: CanvasPreset): string {
  return preset === "CASH_FLOW" ? "Cash Flow Topology" : "Chart of Accounts Tree";
}

function hierarchyShare(child: AccountDto, parent: AccountDto | null): string | null {
  if (!parent) return null;
  const parentTotal = money(parent.rolledDebit).plus(parent.rolledCredit);
  if (parentTotal.isZero()) return null;
  const childTotal = money(child.rolledDebit).plus(child.rolledCredit);
  return formatMoney(childTotal.div(parentTotal).times(100), 2);
}

function isNodeExpanded(
  accountId: string,
  expandedIds: Set<string>,
  saved: Map<string, CanvasNodeDto>,
): boolean {
  if (expandedIds.has(accountId)) return true;
  return saved.get(accountId)?.expanded === true;
}

/** Rightward column layout for progressive expansion (no ELK). */
export function layoutRightward(
  accounts: AccountDto[],
  expandedIds: Set<string>,
  saved: Map<string, CanvasNodeDto>,
): CanvasNodeDto[] {
  const byParent = new Map<string | null, AccountDto[]>();
  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const a of accounts) {
    const key = a.parentId;
    const list = byParent.get(key) ?? [];
    list.push(a);
    byParent.set(key, list);
  }

  const positions: CanvasNodeDto[] = [];
  const placed = new Set<string>();

  const placeColumn = (
    nodes: AccountDto[],
    depth: number,
    startY: number,
  ): number => {
    let y = startY;
    for (const node of nodes) {
      const savedPos = saved.get(node.id);
      const expanded = isNodeExpanded(node.id, expandedIds, saved);
      const x = savedPos?.positionX ?? depth * COL_GAP;
      const py = savedPos?.positionY ?? y;

      positions.push({
        accountId: node.id,
        positionX: x,
        positionY: py,
        expanded,
      });
      placed.add(node.id);
      y = Math.max(y, py) + NODE_H + ROW_GAP;

      if (expanded) {
        const children = byParent.get(node.id) ?? [];
        if (children.length) {
          placeColumn(children, depth + 1, py);
        }
      }
    }
    return y;
  };

  // Roots only initially (depth 0). Children appear only when an ancestor is expanded.
  const roots = byParent.get(null) ?? accounts.filter((a) => !a.parentId);
  placeColumn(roots, 0, 0);

  // Re-home orphaned saved positions only when every ancestor is expanded.
  // Never keep children visible after their parent was collapsed.
  for (const [id, pos] of saved) {
    if (placed.has(id)) continue;
    const account = byId.get(id);
    if (!account?.parentId) continue;

    let ancestorId: string | null = account.parentId;
    let reachable = true;
    while (ancestorId) {
      if (!isNodeExpanded(ancestorId, expandedIds, saved)) {
        reachable = false;
        break;
      }
      ancestorId = byId.get(ancestorId)?.parentId ?? null;
    }
    if (!reachable) continue;

    positions.push({
      ...pos,
      expanded: isNodeExpanded(id, expandedIds, saved),
    });
    placed.add(id);
  }

  return positions;
}

export async function ensureCanvasView(
  ctx: ServiceContext,
  preset: CanvasPreset,
  name?: string,
): Promise<CanvasViewDto> {
  const viewName = name?.trim() || defaultName(preset);

  let view = await prisma.savedCanvasView.findFirst({
    where: { organizationId: ctx.organizationId, name: viewName },
    include: {
      nodes: true,
      edges: true,
    },
  });

  if (!view) {
    view = await prisma.$transaction(async (tx) => {
      const created = await tx.savedCanvasView.create({
        data: {
          organizationId: ctx.organizationId,
          name: viewName,
          preset,
          isDefault: true,
        },
        include: { nodes: true, edges: true },
      });

      await auditService.log(
        {
          organizationId: ctx.organizationId,
          actorUserId: ctx.userId,
          action: "canvas.view.create",
          entityType: "SavedCanvasView",
          entityId: created.id,
          afterState: { name: created.name, preset },
        },
        tx,
      );

      return created;
    });
  }

  return mapView(view);
}

function mapView(view: {
  id: string;
  name: string;
  preset: CanvasPreset;
  viewportX: number;
  viewportY: number;
  viewportZoom: number;
  nodes: Array<{
    accountId: string;
    positionX: number;
    positionY: number;
    expanded: boolean;
  }>;
  edges: Array<{
    id: string;
    sourceAccountId: string;
    targetAccountId: string;
    kind: CanvasEdgeKind;
    label: string | null;
    weight: { toString(): string } | null;
  }>;
}): CanvasViewDto {
  return {
    id: view.id,
    name: view.name,
    preset: view.preset,
    viewportX: view.viewportX,
    viewportY: view.viewportY,
    viewportZoom: view.viewportZoom,
    nodes: view.nodes.map((n) => ({
      accountId: n.accountId,
      positionX: n.positionX,
      positionY: n.positionY,
      expanded: n.expanded,
    })),
    edges: view.edges.map((e) => ({
      id: e.id,
      sourceAccountId: e.sourceAccountId,
      targetAccountId: e.targetAccountId,
      kind: e.kind,
      label: e.label,
      weight: e.weight ? formatMoney(e.weight.toString(), 4) : null,
    })),
  };
}

export async function getCanvasWorkspace(
  ctx: ServiceContext,
  preset: CanvasPreset,
): Promise<{
  view: CanvasViewDto;
  accounts: AccountDto[];
  visibleNodes: CanvasNodeDto[];
  displayEdges: CanvasEdgeDto[];
}> {
  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const accounts = await listAccountsTree(ctx.organizationId, {
    asOf: balanceAsOfForFiscalYear(fiscalYear),
  });
  const flat = flattenAccounts(accounts);
  const view = await ensureCanvasView(ctx, preset);

  const saved = new Map(view.nodes.map((n) => [n.accountId, n]));
  const expandedIds = new Set(
    view.nodes.filter((n) => n.expanded).map((n) => n.accountId),
  );

  // Roots visible collapsed until click-to-expand (progressive rightward).
  let visibleNodes = layoutRightward(flat, expandedIds, saved);

  // Filter cash-flow preset to Cash/Bank ASSET leaves + ancestors
  if (preset === "CASH_FLOW") {
    const cashIds = new Set(
      flat
        .filter(
          (a) =>
            a.category === "ASSET" &&
            (a.subCategory === "Cash" ||
              /cash|bank|undeposited/i.test(a.name)),
        )
        .map((a) => a.id),
    );
    // Include ancestors
    const keep = new Set<string>();
    for (const a of flat) {
      if (!cashIds.has(a.id)) continue;
      keep.add(a.id);
      for (const p of a.path) keep.add(p);
      keep.add(a.id);
    }
    // path may be codes not ids — also walk parents
    const byId = new Map(flat.map((a) => [a.id, a]));
    for (const id of [...cashIds]) {
      let cur = byId.get(id);
      while (cur) {
        keep.add(cur.id);
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      }
    }
    visibleNodes = visibleNodes.filter((n) => keep.has(n.accountId));
  }

  const displayEdges = buildDisplayEdges(flat, visibleNodes, view.edges, preset);

  return { view, accounts, visibleNodes, displayEdges };
}

function buildDisplayEdges(
  flat: AccountDto[],
  visible: CanvasNodeDto[],
  stored: CanvasEdgeDto[],
  preset: CanvasPreset,
): CanvasEdgeDto[] {
  const visibleIds = new Set(visible.map((n) => n.accountId));
  const byId = new Map(flat.map((a) => [a.id, a]));
  const edges: CanvasEdgeDto[] = [];

  if (preset === "COA_TREE" || preset === "CASH_FLOW") {
    for (const node of visible) {
      const account = byId.get(node.accountId);
      if (!account?.parentId || !visibleIds.has(account.parentId)) continue;
      if (!node.expanded && account.parentId) {
        // still draw edge to parent if both visible
      }
      const parent = byId.get(account.parentId);
      const share = hierarchyShare(account, parent ?? null);
      const kind: CanvasEdgeKind =
        preset === "CASH_FLOW" ? "CASH_FLOW" : "HIERARCHY";
      const volume = money(account.rolledDebit).plus(account.rolledCredit);
      edges.push({
        id: `auto-${kind}-${account.parentId}-${account.id}`,
        sourceAccountId: account.parentId,
        targetAccountId: account.id,
        kind,
        label:
          kind === "HIERARCHY"
            ? share
              ? `${share}%`
              : null
            : formatMoney(volume, 2),
        weight:
          kind === "HIERARCHY"
            ? share
            : formatMoney(volume, 4),
      });
    }
  }

  for (const edge of stored.filter((e) => e.kind === "CUSTOM_ALLOCATION")) {
    if (
      visibleIds.has(edge.sourceAccountId) &&
      visibleIds.has(edge.targetAccountId)
    ) {
      edges.push(edge);
    }
  }

  return edges;
}

export async function saveNodePositions(
  ctx: ServiceContext,
  input: {
    viewId: string;
    nodes: Array<{
      accountId: string;
      positionX: number;
      positionY: number;
      expanded?: boolean;
    }>;
  },
) {
  const view = await prisma.savedCanvasView.findFirst({
    where: { id: input.viewId, organizationId: ctx.organizationId },
  });
  if (!view) throw new Error("VIEW_NOT_FOUND");

  await prisma.$transaction(async (tx) => {
    for (const node of input.nodes) {
      await tx.canvasNodeState.upsert({
        where: {
          viewId_accountId: {
            viewId: view.id,
            accountId: node.accountId,
          },
        },
        create: {
          organizationId: ctx.organizationId,
          viewId: view.id,
          accountId: node.accountId,
          positionX: node.positionX,
          positionY: node.positionY,
          expanded: node.expanded ?? false,
          width: NODE_W,
          height: NODE_H,
        },
        update: {
          positionX: node.positionX,
          positionY: node.positionY,
          ...(node.expanded !== undefined ? { expanded: node.expanded } : {}),
        },
      });
    }
  });
}

export async function setNodeExpanded(
  ctx: ServiceContext,
  input: { viewId: string; accountId: string; expanded: boolean },
) {
  const view = await prisma.savedCanvasView.findFirst({
    where: { id: input.viewId, organizationId: ctx.organizationId },
  });
  if (!view) throw new Error("VIEW_NOT_FOUND");

  const existing = await prisma.canvasNodeState.findUnique({
    where: {
      viewId_accountId: { viewId: view.id, accountId: input.accountId },
    },
  });

  if (existing) {
    await prisma.canvasNodeState.update({
      where: { id: existing.id },
      data: { expanded: input.expanded },
    });
  } else {
    // Place at computed default when first expanded
    await prisma.canvasNodeState.create({
      data: {
        organizationId: ctx.organizationId,
        viewId: view.id,
        accountId: input.accountId,
        positionX: 0,
        positionY: 0,
        expanded: input.expanded,
        width: NODE_W,
        height: NODE_H,
      },
    });
  }
}

export async function saveViewport(
  ctx: ServiceContext,
  input: {
    viewId: string;
    viewportX: number;
    viewportY: number;
    viewportZoom: number;
  },
) {
  const result = await prisma.savedCanvasView.updateMany({
    where: { id: input.viewId, organizationId: ctx.organizationId },
    data: {
      viewportX: input.viewportX,
      viewportY: input.viewportY,
      viewportZoom: input.viewportZoom,
    },
  });
  if (result.count === 0) throw new Error("VIEW_NOT_FOUND");
}

export async function upsertCustomEdge(
  ctx: ServiceContext,
  input: {
    viewId: string;
    sourceAccountId: string;
    targetAccountId: string;
    label?: string | null;
    weight?: string | null;
  },
) {
  if (input.sourceAccountId === input.targetAccountId) {
    throw new Error("SELF_EDGE");
  }

  const view = await prisma.savedCanvasView.findFirst({
    where: { id: input.viewId, organizationId: ctx.organizationId },
  });
  if (!view) throw new Error("VIEW_NOT_FOUND");

  const edge = await prisma.canvasEdge.upsert({
    where: {
      viewId_sourceAccountId_targetAccountId_kind: {
        viewId: view.id,
        sourceAccountId: input.sourceAccountId,
        targetAccountId: input.targetAccountId,
        kind: "CUSTOM_ALLOCATION",
      },
    },
    create: {
      organizationId: ctx.organizationId,
      viewId: view.id,
      sourceAccountId: input.sourceAccountId,
      targetAccountId: input.targetAccountId,
      kind: "CUSTOM_ALLOCATION",
      label: input.label?.trim() || null,
      weight: input.weight ? money(input.weight) : null,
    },
    update: {
      label: input.label?.trim() || null,
      weight: input.weight ? money(input.weight) : null,
    },
  });

  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "canvas.edge.upsert",
    entityType: "CanvasEdge",
    entityId: edge.id,
    afterState: {
      sourceAccountId: edge.sourceAccountId,
      targetAccountId: edge.targetAccountId,
      kind: edge.kind,
    },
  });

  return edge.id;
}

export async function deleteCustomEdge(
  ctx: ServiceContext,
  input: { viewId: string; edgeId: string },
) {
  const view = await prisma.savedCanvasView.findFirst({
    where: { id: input.viewId, organizationId: ctx.organizationId },
  });
  if (!view) throw new Error("VIEW_NOT_FOUND");

  const edge = await prisma.canvasEdge.findFirst({
    where: {
      id: input.edgeId,
      viewId: view.id,
      organizationId: ctx.organizationId,
      kind: "CUSTOM_ALLOCATION",
    },
  });
  if (!edge) throw new Error("EDGE_NOT_FOUND");

  await prisma.canvasEdge.delete({ where: { id: edge.id } });

  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "canvas.edge.delete",
    entityType: "CanvasEdge",
    entityId: edge.id,
    beforeState: {
      sourceAccountId: edge.sourceAccountId,
      targetAccountId: edge.targetAccountId,
      kind: edge.kind,
    },
  });

  return edge.id;
}

export const CANVAS_NODE_SIZE = { width: NODE_W, height: NODE_H, colGap: COL_GAP };

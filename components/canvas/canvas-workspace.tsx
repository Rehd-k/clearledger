"use client";

import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnBeforeDelete,
  type OnEdgesDelete,
  type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { reparentAccountAction } from "@/app/actions/accounts";
import {
  deleteCustomCanvasEdgeAction,
  saveCanvasPositionsAction,
  saveCanvasViewportAction,
  setCanvasNodeExpandedAction,
  upsertCustomCanvasEdgeAction,
} from "@/app/actions/canvas";
import {
  AccountNode,
  type AccountFlowNode,
  type AccountNodeData,
} from "@/components/canvas/account-node";
import { CanvasInspector } from "@/components/canvas/canvas-inspector";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { queryKeys } from "@/lib/query/keys";
import type { AccountDto } from "@/lib/services/accountService";
import { CANVAS_NODE_SIZE, computeElkLayout } from "@/lib/canvas/layout";
import type {
  CanvasEdgeDto,
  CanvasNodeDto,
  CanvasViewDto,
} from "@/lib/canvas/types";
import {
  useWorkspaceViewStore,
  type CanvasPresetId,
} from "@/lib/stores/workspace-view";

const nodeTypes = { account: AccountNode };

type Props = {
  organizationId: string;
  view: CanvasViewDto;
  accounts: AccountDto[];
  initialNodes: CanvasNodeDto[];
  initialEdges: CanvasEdgeDto[];
  canEdit: boolean;
  focusAccountId?: string | null;
};

function flattenAccounts(roots: AccountDto[]): Map<string, AccountDto> {
  const map = new Map<string, AccountDto>();
  const walk = (nodes: AccountDto[]) => {
    for (const n of nodes) {
      map.set(n.id, n);
      if (n.children.length) walk(n.children);
    }
  };
  walk(roots);
  return map;
}

function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  return !(
    a.x + a.w < b.x ||
    b.x + b.w < a.x ||
    a.y + a.h < b.y ||
    b.y + b.h < a.y
  );
}

function CanvasFlowInner({
  organizationId,
  view,
  accounts,
  initialNodes,
  initialEdges,
  canEdit,
  focusAccountId,
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { fitView, setCenter, getNodes } = useReactFlow();
  const [, startTransition] = useTransition();
  const preset = useWorkspaceViewStore((s) => s.filters.preset);
  const setPreset = useWorkspaceViewStore((s) => s.setPreset);
  const search = useWorkspaceViewStore((s) => s.filters.search);
  const setSearch = useWorkspaceViewStore((s) => s.setSearch);
  const setFocusedAccountId = useWorkspaceViewStore(
    (s) => s.setFocusedAccountId,
  );

  const accountById = useMemo(() => flattenAccounts(accounts), [accounts]);
  const [selectedId, setSelectedId] = useState<string | null>(
    focusAccountId ?? null,
  );
  const [inspectorOpen, setInspectorOpen] = useState(Boolean(focusAccountId));
  const [status, setStatus] = useState<string | null>(null);
  const [pendingParent, setPendingParent] = useState<AccountDto | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const centeredFocusRef = useRef<string | null>(null);
  const didInitialFitRef = useRef(false);
  const layoutKey = useMemo(
    () =>
      JSON.stringify({
        nodes: initialNodes.map((n) => [
          n.accountId,
          n.positionX,
          n.positionY,
          n.expanded,
        ]),
        edges: initialEdges.map((e) => [
          e.id,
          e.sourceAccountId,
          e.targetAccountId,
          e.kind,
        ]),
        search,
        balances: [...accountById.values()].map((a) => [
          a.id,
          a.rolledDebit,
          a.rolledCredit,
          a.children.length,
        ]),
      }),
    [accountById, initialNodes, initialEdges, search],
  );

  const buildFlowNodes = useCallback(
    (
      layoutNodes: CanvasNodeDto[],
      onToggleExpand: (id: string) => void,
    ): AccountFlowNode[] => {
      const q = search.trim().toLowerCase();
      return layoutNodes
        .map((n) => {
          const account = accountById.get(n.accountId);
          if (!account) return null;
          if (
            q &&
            !account.name.toLowerCase().includes(q) &&
            !account.code.toLowerCase().includes(q)
          ) {
            return null;
          }
          return {
            id: account.id,
            type: "account" as const,
            position: { x: n.positionX, y: n.positionY },
            deletable: false,
            data: {
              code: account.code,
              name: account.name,
              category: account.category,
              rolledDebit: account.rolledDebit,
              rolledCredit: account.rolledCredit,
              childCount: account.children.length,
              expanded: n.expanded,
              allowDirectPosting: account.allowDirectPosting,
              onToggleExpand,
            } satisfies AccountNodeData,
          };
        })
        .filter(Boolean) as AccountFlowNode[];
    },
    [accountById, search],
  );

  const buildFlowEdges = useCallback(
    (edgeDtos: CanvasEdgeDto[]): Edge[] =>
      edgeDtos.map((e) => {
        const stroke =
          e.kind === "CASH_FLOW"
            ? "#0d9488"
            : e.kind === "CUSTOM_ALLOCATION"
              ? "#7c3aed"
              : "#64748b";
        const width =
          e.kind === "CASH_FLOW" && e.weight
            ? Math.min(6, 1 + Number(e.weight) / 100000)
            : 1.5;
        const isCustom = e.kind === "CUSTOM_ALLOCATION";
        return {
          id: e.id,
          source: e.sourceAccountId,
          target: e.targetAccountId,
          type: "default",
          animated: e.kind === "CASH_FLOW",
          label: e.label ?? undefined,
          style: { stroke, strokeWidth: isCustom ? 2 : width },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
          data: { kind: e.kind },
          deletable: isCustom,
          selectable: true,
          interactionWidth: isCustom ? 28 : 16,
        };
      }),
    [],
  );

  const handleToggleExpandRef = useRef<(id: string) => void>(() => undefined);

  const [nodes, setNodes, onNodesChange] = useNodesState<AccountFlowNode>(
    buildFlowNodes(initialNodes, (id) => handleToggleExpandRef.current(id)),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(
    buildFlowEdges(initialEdges),
  );

  const handleToggleExpand = useCallback(
    async (accountId: string) => {
      const current = nodes.find((n) => n.id === accountId);
      const nextExpanded = !(current?.data.expanded ?? false);

      // Optimistic local flag so the +/- control updates immediately.
      setNodes((nds) =>
        nds.map((n) =>
          n.id === accountId
            ? { ...n, data: { ...n.data, expanded: nextExpanded } }
            : n,
        ),
      );
      setStatus(nextExpanded ? "Expanding…" : "Collapsing…");

      const result = await setCanvasNodeExpandedAction({
        viewId: view.id,
        accountId,
        expanded: nextExpanded,
      });
      if (!result.ok) {
        setNodes((nds) =>
          nds.map((n) =>
            n.id === accountId
              ? { ...n, data: { ...n.data, expanded: !nextExpanded } }
              : n,
          ),
        );
        setStatus(result.error ?? "Could not toggle expand");
        return;
      }

      startTransition(() => {
        router.refresh();
      });
      setStatus(null);
    },
    [nodes, router, setNodes, view.id],
  );

  handleToggleExpandRef.current = handleToggleExpand;

  useEffect(() => {
    const next = view.preset === "CASH_FLOW" ? "CASH_FLOW" : "COA_TREE";
    if (preset !== next) setPreset(next);
  }, [view.preset, preset, setPreset]);

  useEffect(() => {
    setNodes(
      buildFlowNodes(initialNodes, (id) => handleToggleExpandRef.current(id)),
    );
    setEdges(buildFlowEdges(initialEdges));
    // layoutKey captures node/edge/search content; builders read latest closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional content key
  }, [layoutKey, setNodes, setEdges]);

  useEffect(() => {
    if (!focusAccountId) {
      centeredFocusRef.current = null;
      return;
    }
    // Only center once per focus id — setCenter updates RF internals and must
    // not re-run whenever `nodes` identity changes.
    if (centeredFocusRef.current === focusAccountId) return;
    const node = nodes.find((n) => n.id === focusAccountId);
    if (!node) return;
    centeredFocusRef.current = focusAccountId;
    didInitialFitRef.current = true;
    setCenter(
      node.position.x + CANVAS_NODE_SIZE.width / 2,
      node.position.y + CANVAS_NODE_SIZE.height / 2,
      { zoom: 1.1, duration: 400 },
    );
    setSelectedId(focusAccountId);
    setInspectorOpen(true);
  }, [focusAccountId, nodes, setCenter]);

  // Same graph as before — just fill the larger shell once height is real.
  useEffect(() => {
    if (didInitialFitRef.current || nodes.length === 0) return;
    didInitialFitRef.current = true;
    const frame = requestAnimationFrame(() => {
      fitView({ padding: 0.18, duration: 200 });
    });
    return () => cancelAnimationFrame(frame);
  }, [nodes.length, fitView]);

  const persistPositions = useCallback(
    (nextNodes: Node[]) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void saveCanvasPositionsAction({
          viewId: view.id,
          nodes: nextNodes.map((n) => ({
            accountId: n.id,
            positionX: n.position.x,
            positionY: n.position.y,
            expanded: Boolean(
              (n.data as AccountNodeData | undefined)?.expanded,
            ),
          })),
        });
      }, 500);
    },
    [view.id],
  );

  const onNodeDragStop: OnNodeDrag<AccountFlowNode> = useCallback(
    async (_event, dragged) => {
      persistPositions(getNodes());

      if (!canEdit) return;

      const w = CANVAS_NODE_SIZE.width;
      const h = CANVAS_NODE_SIZE.height;
      const draggedBox = {
        x: dragged.position.x,
        y: dragged.position.y,
        w,
        h,
      };

      const target = getNodes().find((n) => {
        if (n.id === dragged.id) return false;
        return boxesOverlap(draggedBox, {
          x: n.position.x,
          y: n.position.y,
          w,
          h,
        });
      });

      if (!target) return;

      const form = new FormData();
      form.set("accountId", dragged.id);
      form.set("newParentId", target.id);
      setStatus(`Reparenting under ${target.data.name}…`);
      const result = await reparentAccountAction(
        { ok: false },
        form,
      );
      if (!result.ok) {
        setStatus(result.error ?? "Reparent failed");
        return;
      }
      setFocusedAccountId(dragged.id);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.accounts(organizationId),
      });
      setStatus("Hierarchy updated — refreshing both views…");
      startTransition(() => router.refresh());
    },
    [
      canEdit,
      getNodes,
      organizationId,
      persistPositions,
      queryClient,
      router,
      setFocusedAccountId,
    ],
  );

  const onConnect = useCallback(
    async (connection: Connection) => {
      if (!canEdit || !connection.source || !connection.target) return;
      const form = new FormData();
      form.set("viewId", view.id);
      form.set("sourceAccountId", connection.source);
      form.set("targetAccountId", connection.target);
      form.set("label", "Allocation");
      const result = await upsertCustomCanvasEdgeAction({ ok: false }, form);
      setStatus(
        result.ok
          ? "Allocation linked. Click the purple line, then Unlink to remove it."
          : result.error ?? null,
      );
      startTransition(() => router.refresh());
    },
    [canEdit, router, view.id],
  );

  const unlinkAllocation = useCallback(
    async (edgeId: string) => {
      if (!canEdit) return;
      const edge = edges.find((e) => e.id === edgeId);
      if (edge?.data?.kind !== "CUSTOM_ALLOCATION") return;

      setStatus("Unlinking allocation…");
      setEdges((eds) => eds.filter((e) => e.id !== edgeId));
      const result = await deleteCustomCanvasEdgeAction({
        viewId: view.id,
        edgeId,
      });
      if (!result.ok) {
        setStatus(result.error ?? "Could not unlink allocation.");
        startTransition(() => router.refresh());
        return;
      }
      setStatus("Allocation unlinked.");
      startTransition(() => router.refresh());
    },
    [canEdit, edges, router, setEdges, view.id],
  );

  const onBeforeDelete: OnBeforeDelete<AccountFlowNode> = useCallback(
    async ({ edges: edgesToDelete }) => {
      if (!canEdit) return false;
      const custom = edgesToDelete.filter(
        (e) => e.data?.kind === "CUSTOM_ALLOCATION",
      );
      if (custom.length === 0) return false;
      return { nodes: [], edges: custom };
    },
    [canEdit],
  );

  const onEdgesDelete: OnEdgesDelete = useCallback(
    async (deleted) => {
      const custom = deleted.filter((e) => e.data?.kind === "CUSTOM_ALLOCATION");
      for (const edge of custom) {
        const result = await deleteCustomCanvasEdgeAction({
          viewId: view.id,
          edgeId: edge.id,
        });
        if (!result.ok) {
          setStatus(result.error ?? "Could not unlink allocation.");
          startTransition(() => router.refresh());
          return;
        }
      }
      if (custom.length > 0) {
        setStatus("Allocation unlinked.");
        startTransition(() => router.refresh());
      }
    },
    [router, view.id],
  );

  const runElk = useCallback(async () => {
    setStatus("Running ELK layout…");
    const layout = await computeElkLayout(
      nodes.map((n) => ({ id: n.id })),
      edges.map((e) => ({ source: e.source, target: e.target })),
    );
    setNodes((nds) =>
      nds.map((n) => {
        const pos = layout.get(n.id);
        return pos ? { ...n, position: pos } : n;
      }),
    );
    const next = getNodes().map((n) => {
      const pos = layout.get(n.id);
      return pos ? { ...n, position: pos } : n;
    });
    // Use freshly mapped positions
    const mapped = nodes.map((n) => {
      const pos = layout.get(n.id);
      return pos ? { ...n, position: pos } : n;
    });
    persistPositions(mapped);
    void next;
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
    setStatus("ELK layout applied.");
  }, [edges, fitView, getNodes, nodes, persistPositions, setNodes]);

  const switchPreset = (next: CanvasPresetId) => {
    setPreset(next);
    router.push(`/canvas?preset=${next}`);
  };

  const selectedAccount = selectedId
    ? accountById.get(selectedId) ?? null
    : null;

  const selectedAllocation = edges.find(
    (e) => e.selected && e.data?.kind === "CUSTOM_ALLOCATION",
  );

  const selectedAllocations = selectedId
    ? edges
        .filter(
          (e) =>
            e.data?.kind === "CUSTOM_ALLOCATION" &&
            (e.source === selectedId || e.target === selectedId),
        )
        .map((e) => {
          const source = accountById.get(e.source);
          const target = accountById.get(e.target);
          return {
            id: e.id,
            label: `${source?.code ?? e.source} → ${target?.code ?? e.target}`,
          };
        })
    : [];

  return (
    <div className="flex h-full w-full flex-col gap-2 p-3 md:p-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="font-heading text-xl font-semibold tracking-tight">
            Canvas
          </h1>
          <p className="text-xs text-muted-foreground">
            Click +/− to expand. Drag a card onto another to nest. Drag a handle
            to link an allocation, then click the purple line and Unlink.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="canvas-search">Search</Label>
            <input
              id="canvas-search"
              className={fieldClassName}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Code or name…"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="canvas-preset">Preset</Label>
            <select
              id="canvas-preset"
              className={fieldClassName}
              value={preset}
              onChange={(e) =>
                switchPreset(e.target.value as CanvasPresetId)
              }
            >
              <option value="COA_TREE">Chart of Accounts Tree</option>
              <option value="CASH_FLOW">Cash Flow Topology</option>
            </select>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={runElk}>
            Auto-layout (ELK)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fitView({ padding: 0.2, duration: 300 })}
          >
            Fit
          </Button>
        </div>
      </div>

      {status ? (
        <p className="px-1 text-sm text-muted-foreground" role="status">
          {status}
        </p>
      ) : null}

      {canEdit && selectedAllocation ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <span>Allocation link selected.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void unlinkAllocation(selectedAllocation.id)}
          >
            Unlink
          </Button>
        </div>
      ) : null}

      {pendingParent ? (
        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          Create sub-head under <strong>{pendingParent.code}</strong> on the{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setFocusedAccountId(pendingParent.id);
              router.push(
                `/accounts?focus=${pendingParent.id}&createChild=1`,
              );
            }}
          >
            Accounts table
          </button>
          .{" "}
          <button
            type="button"
            className="text-muted-foreground underline"
            onClick={() => setPendingParent(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="relative min-h-0 w-full flex-1 overflow-hidden rounded-xl border border-border/70 bg-canvas-bg shadow-sm ring-1 ring-foreground/5">
        <div className="absolute inset-0">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onBeforeDelete={onBeforeDelete}
            onEdgesDelete={onEdgesDelete}
            deleteKeyCode={canEdit ? ["Backspace", "Delete"] : null}
            nodeTypes={nodeTypes}
            minZoom={0.2}
            maxZoom={1.75}
            defaultViewport={{
              x: view.viewportX,
              y: view.viewportY,
              zoom: view.viewportZoom || 1,
            }}
            onMoveEnd={(_e, viewport) => {
              void saveCanvasViewportAction({
                viewId: view.id,
                viewportX: viewport.x,
                viewportY: viewport.y,
                viewportZoom: viewport.zoom,
              });
            }}
            onNodeClick={(_e, node) => {
              setSelectedId(node.id);
              setFocusedAccountId(node.id);
              setInspectorOpen(true);
            }}
            onEdgeClick={(_e, edge) => {
              if (edge.data?.kind !== "CUSTOM_ALLOCATION") return;
              setStatus(
                canEdit
                  ? "Allocation selected. Click Unlink or press Delete."
                  : "Allocation link.",
              );
            }}
            nodesConnectable={canEdit}
            edgesFocusable
            proOptions={{ hideAttribution: true }}
            className="!bg-transparent"
            style={{ width: "100%", height: "100%" }}
          >
            <Background
              gap={18}
              size={1}
              color="var(--grid-dot)"
              className="opacity-90"
            />
            <Controls className="overflow-hidden rounded-lg border border-border/70 bg-card/90 shadow-sm" />
            <MiniMap
              pannable
              zoomable
              className="!shadow-sm overflow-hidden rounded-lg border border-border/70 bg-card/90"
              maskColor="color-mix(in oklch, var(--foreground) 8%, transparent)"
            />
          </ReactFlow>
        </div>
      </div>

      <CanvasInspector
        account={selectedAccount}
        open={inspectorOpen}
        onOpenChange={setInspectorOpen}
        canEdit={canEdit}
        allocations={selectedAllocations}
        onUnlink={(edgeId) => void unlinkAllocation(edgeId)}
        onAddSubHead={(parent) => setPendingParent(parent)}
      />
    </div>
  );
}

export function CanvasWorkspace(props: Props) {
  return (
    <ReactFlowProvider>
      <CanvasFlowInner {...props} />
    </ReactFlowProvider>
  );
}

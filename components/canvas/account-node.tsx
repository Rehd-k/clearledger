"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";

export type AccountNodeData = {
  code: string;
  name: string;
  category: string;
  rolledDebit: string;
  rolledCredit: string;
  childCount: number;
  expanded: boolean;
  allowDirectPosting: boolean;
  onToggleExpand?: (accountId: string) => void;
};

export type AccountFlowNode = Node<AccountNodeData, "account">;

const categoryAccent: Record<string, string> = {
  ASSET: "border-l-pillar-asset",
  LIABILITY: "border-l-pillar-liability",
  EQUITY: "border-l-pillar-equity",
  REVENUE: "border-l-pillar-revenue",
  EXPENSE: "border-l-pillar-expense",
};

function AccountNodeComponent({ id, data, selected }: NodeProps<AccountFlowNode>) {
  const accent = categoryAccent[data.category] ?? "border-l-border";

  return (
    <div
      className={`w-[280px] rounded-xl border border-border/80 bg-surface-elevated/95 shadow-sm backdrop-blur-sm border-l-4 ${accent} transition-shadow ${
        selected ? "ring-2 ring-ring shadow-md" : "hover:shadow-md"
      }`}
    >
      <Handle type="target" position={Position.Left} className="!bg-muted-foreground" />
      <div className="space-y-1.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[11px] text-muted-foreground">{data.code}</p>
            <p className="truncate text-sm font-medium leading-tight">{data.name}</p>
          </div>
          {data.childCount > 0 ? (
            <button
              type="button"
              className="nodrag nopan shrink-0 rounded-md border border-border bg-background/80 px-1.5 py-0.5 text-xs transition-colors hover:bg-muted"
              aria-label={data.expanded ? "Collapse children" : "Expand children"}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                data.onToggleExpand?.(id);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {data.expanded ? "−" : `+${data.childCount}`}
            </button>
          ) : null}
        </div>
        <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
          {data.category}
        </p>
        <div className="flex justify-between tabular-money text-[11px] text-foreground/90">
          <span>Dr {data.rolledDebit}</span>
          <span>Cr {data.rolledCredit}</span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-muted-foreground" />
    </div>
  );
}

export const AccountNode = memo(AccountNodeComponent);

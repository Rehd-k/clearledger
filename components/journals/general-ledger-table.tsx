"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";

import type { LedgerLineDto } from "@/lib/services/journalService";

type Props = {
  lines: LedgerLineDto[];
};

const ROW_HEIGHT = 36;

export function GeneralLedgerTable({ lines }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 16,
  });

  if (lines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No posted ledger lines yet. Post a balanced journal to populate the GL.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl bg-card/80 shadow-sm ring-1 ring-foreground/8">
      <div className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="sticky top-0 z-10 grid grid-cols-[110px_110px_minmax(180px,1.4fr)_minmax(200px,1.6fr)_110px_110px] border-b border-border/70 bg-muted/55 text-left text-sm font-medium backdrop-blur-sm">
            <div className="px-3 py-2.5">Date</div>
            <div className="px-3 py-2.5">Entry</div>
            <div className="px-3 py-2.5">Account</div>
            <div className="px-3 py-2.5">Description</div>
            <div className="px-3 py-2.5 text-right">Debit</div>
            <div className="px-3 py-2.5 text-right">Credit</div>
          </div>

          <div
            ref={parentRef}
            className="max-h-[560px] overflow-auto text-sm"
            role="table"
            aria-label="General ledger"
          >
            <div
              style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const line = lines[virtualRow.index];
                return (
                  <div
                    key={line.id}
                    role="row"
                    className="absolute left-0 grid w-full grid-cols-[110px_110px_minmax(180px,1.4fr)_minmax(200px,1.6fr)_110px_110px] border-b border-border/40 transition-colors hover:bg-accent/40 odd:bg-muted/20"
                    style={{
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div className="truncate px-3 py-2">{line.entryDate}</div>
                    <div className="truncate px-3 py-2 font-mono text-xs">
                      {line.entryNumber}
                    </div>
                    <div className="truncate px-3 py-2">
                      <span className="text-muted-foreground">{line.accountCode}</span>{" "}
                      {line.accountName}
                    </div>
                    <div className="truncate px-3 py-2">
                      {line.lineDescription || line.entryDescription}
                    </div>
                    <div className="px-3 py-2 text-right tabular-money text-xs">
                      {line.baseDebit}
                    </div>
                    <div className="px-3 py-2 text-right tabular-money text-xs">
                      {line.baseCredit}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <p className="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
        {lines.length.toLocaleString()} ledger lines (virtualized)
      </p>
    </div>
  );
}

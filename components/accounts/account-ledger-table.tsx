"use client";

import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";

import type { AccountLedgerLineDto } from "@/lib/services/accountDashboardService";

type Props = {
  lines: AccountLedgerLineDto[];
  showPostedAccount: boolean;
};

const ROW_HEIGHT = 36;

export function AccountLedgerTable({ lines, showPostedAccount }: Props) {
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
        No posted activity in this date range. Opening and closing balances still
        reflect earlier journals.
      </p>
    );
  }

  const gridClass = showPostedAccount
    ? "grid-cols-[110px_110px_minmax(160px,1.2fr)_minmax(180px,1.5fr)_100px_100px_110px]"
    : "grid-cols-[110px_110px_minmax(220px,1.8fr)_100px_100px_110px]";

  return (
    <div className="overflow-hidden rounded-xl bg-card/80 shadow-sm ring-1 ring-foreground/8">
      <div className="overflow-x-auto">
        <div className={showPostedAccount ? "min-w-[980px]" : "min-w-[820px]"}>
          <div
            className={`sticky top-0 z-10 grid ${gridClass} border-b border-border/70 bg-muted/55 text-left text-sm font-medium backdrop-blur-sm`}
          >
            <div className="px-3 py-2.5">Date</div>
            <div className="px-3 py-2.5">Entry</div>
            {showPostedAccount ? (
              <div className="px-3 py-2.5">Posted to</div>
            ) : null}
            <div className="px-3 py-2.5">Description</div>
            <div className="px-3 py-2.5 text-right">Debit</div>
            <div className="px-3 py-2.5 text-right">Credit</div>
            <div className="px-3 py-2.5 text-right">Balance</div>
          </div>

          <div
            ref={parentRef}
            className="max-h-[560px] overflow-auto text-sm"
            role="table"
            aria-label="Account ledger"
          >
            <div
              style={{
                height: `${virtualizer.getTotalSize()}px`,
                position: "relative",
              }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const line = lines[virtualRow.index];
                return (
                  <div
                    key={line.id}
                    role="row"
                    className={`absolute left-0 grid w-full ${gridClass} border-b border-border/40 transition-colors hover:bg-accent/40 odd:bg-muted/20`}
                    style={{
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div className="truncate px-3 py-2">{line.entryDate}</div>
                    <div className="truncate px-3 py-2 font-mono text-xs">
                      {line.entryNumber}
                    </div>
                    {showPostedAccount ? (
                      <div className="truncate px-3 py-2">
                        <Link
                          href={`/accounts/${line.accountId}`}
                          className="underline-offset-2 hover:underline"
                        >
                          <span className="text-muted-foreground">
                            {line.accountCode}
                          </span>{" "}
                          {line.accountName}
                        </Link>
                      </div>
                    ) : null}
                    <div className="truncate px-3 py-2">{line.description}</div>
                    <div className="px-3 py-2 text-right tabular-money text-xs">
                      {line.baseDebit}
                    </div>
                    <div className="px-3 py-2 text-right tabular-money text-xs">
                      {line.baseCredit}
                    </div>
                    <div className="px-3 py-2 text-right tabular-money text-xs">
                      {line.runningBalance}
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

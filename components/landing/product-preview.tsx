const CANVAS_NODES = [
  {
    title: "Assets",
    code: "1000",
    amount: "4,820,400.00",
    tone: "var(--pillar-asset)",
    x: "4%",
    y: "14%",
  },
  {
    title: "Cash at bank",
    code: "1100",
    amount: "1,246,880.50",
    tone: "var(--pillar-asset)",
    x: "52%",
    y: "6%",
  },
  {
    title: "Trade receivables",
    code: "1200",
    amount: "638,210.00",
    tone: "var(--pillar-asset)",
    x: "50%",
    y: "50%",
  },
  {
    title: "Revenue",
    code: "4000",
    amount: "2,194,050.00",
    tone: "var(--pillar-revenue)",
    x: "6%",
    y: "64%",
  },
] as const;

const LEDGER_ROWS = [
  { code: "1100", name: "Cash at bank", debit: "1,246,880.50", credit: "" },
  { code: "1200", name: "Trade receivables", debit: "638,210.00", credit: "" },
  { code: "2100", name: "Trade payables", debit: "", credit: "412,640.00" },
  { code: "3100", name: "Share capital", debit: "", credit: "486,000.50" },
  { code: "4000", name: "Sales revenue", debit: "", credit: "2,194,050.00" },
  { code: "5100", name: "Cost of sales", debit: "986,400.00", credit: "" },
  { code: "6100", name: "Operating expenses", debit: "221,200.00", credit: "" },
] as const;

export function ProductPreview() {
  return (
    <div className="surface-panel-tint landing-preview overflow-hidden shadow-lg">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-warm" />
          <span className="size-2.5 rounded-full bg-cool" />
          <span className="size-2.5 rounded-full bg-primary" />
          <p className="ml-2 text-xs font-medium text-muted-foreground">
            Northwind Trading · FY 2026
          </p>
        </div>
        <div className="flex rounded-lg bg-muted p-0.5 text-[11px] font-medium">
          <span className="rounded-md bg-card px-2 py-1 text-foreground shadow-sm">
            Canvas
          </span>
          <span className="px-2 py-1 text-muted-foreground">Tables</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
        <div className="dot-grid relative min-h-[280px] overflow-hidden sm:min-h-[340px]">
          <svg
            aria-hidden
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 520 340"
            fill="none"
          >
            <path
              d="M118 92 C 170 92, 190 58, 248 58"
              stroke="color-mix(in oklch, var(--primary) 55%, transparent)"
              strokeWidth="1.6"
            />
            <path
              d="M118 108 C 180 120, 196 186, 250 196"
              stroke="color-mix(in oklch, var(--cool) 55%, transparent)"
              strokeWidth="1.6"
            />
            <path
              d="M130 230 C 168 210, 188 140, 248 92"
              stroke="color-mix(in oklch, var(--warm) 55%, transparent)"
              strokeWidth="1.6"
            />
          </svg>

          {CANVAS_NODES.map((node) => (
            <article
              key={node.code}
              className="absolute w-[44%] max-w-[11.5rem] rounded-xl bg-card/95 p-3 shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm"
              style={{ left: node.x, top: node.y }}
            >
              <div
                className="mb-2 h-1 w-10 rounded-full"
                style={{ background: node.tone }}
              />
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground">
                {node.code}
              </p>
              <p className="truncate text-sm font-medium">{node.title}</p>
              <p className="tabular-money mt-1 text-xs text-foreground">
                {node.amount}
              </p>
            </article>
          ))}
        </div>

        <div className="border-t border-border/70 bg-card/70 p-4 lg:border-t-0 lg:border-l">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium tracking-wide text-primary uppercase">
                Trial balance
              </p>
              <p className="font-heading text-lg font-semibold tracking-tight">
                Period to 31 Dec
              </p>
            </div>
            <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary ring-1 ring-primary/20">
              In balance
            </span>
          </div>

          <div className="overflow-hidden rounded-lg ring-1 ring-foreground/8">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/70 text-muted-foreground">
                <tr>
                  <th className="px-2.5 py-2 font-medium">Account</th>
                  <th className="px-2.5 py-2 text-right font-medium">Debit</th>
                  <th className="px-2.5 py-2 text-right font-medium">Credit</th>
                </tr>
              </thead>
              <tbody>
                {LEDGER_ROWS.map((row) => (
                  <tr key={row.code} className="border-t border-border/60">
                    <td className="px-2.5 py-2">
                      <span className="block font-medium">{row.name}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {row.code}
                      </span>
                    </td>
                    <td className="tabular-money px-2.5 py-2 text-right">
                      {row.debit}
                    </td>
                    <td className="tabular-money px-2.5 py-2 text-right">
                      {row.credit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-muted/70 px-3 py-2">
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">
                Debits
              </p>
              <p className="tabular-money text-sm font-medium">3,092,690.50</p>
            </div>
            <div className="rounded-lg bg-muted/70 px-3 py-2">
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">
                Credits
              </p>
              <p className="tabular-money text-sm font-medium">3,092,690.50</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

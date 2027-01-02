import Link from "next/link";

export function MarketingFooter() {
  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="brand-mark flex size-8 items-center justify-center rounded-lg text-[11px] font-semibold text-primary-foreground">
            CL
          </span>
          <div>
            <p className="font-heading text-base font-semibold">ClearLedger</p>
            <p className="text-xs text-muted-foreground">
              Double-entry accounting for growing businesses.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <Link href="/pricing" className="hover:text-foreground">
            Pricing
          </Link>
          <Link href="/login" className="hover:text-foreground">
            Sign in
          </Link>
          <p>Canvas for exploration. Tables for the work. One ledger underneath.</p>
        </div>
      </div>
    </footer>
  );
}

import Link from "next/link";

import { WorkspaceNav } from "@/components/layout/workspace-nav";
import { Badge } from "@/components/ui/badge";

type WorkspaceSidebarProps = {
  permissions: string[];
  organizationName: string;
  baseCurrency: string;
};

export function WorkspaceSidebar({
  permissions,
  organizationName,
  baseCurrency,
}: WorkspaceSidebarProps) {
  return (
    <aside className="sticky top-0 hidden h-svh w-64 self-start shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar/90 text-sidebar-foreground backdrop-blur-md lg:flex">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-40 opacity-80"
        style={{
          background:
            "radial-gradient(ellipse 90% 80% at 0% 0%, color-mix(in oklch, var(--primary) 28%, transparent), transparent 70%), radial-gradient(ellipse 70% 60% at 100% 20%, color-mix(in oklch, var(--warm) 22%, transparent), transparent 65%)",
        }}
      />

      <div className="relative flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border px-4">
        <Link href="/dashboard" className="group flex min-w-0 items-center gap-2.5">
          <span className="brand-mark motion-brand-pulse flex size-8 items-center justify-center rounded-lg text-xs font-semibold tracking-tight text-primary-foreground">
            CL
          </span>
          <span className="font-heading truncate text-lg font-semibold tracking-tight transition-colors group-hover:text-primary">
            ClearLedger
          </span>
        </Link>
      </div>

      <div className="relative min-h-0 flex-1">
        <WorkspaceNav permissions={permissions} />
      </div>

      <div className="relative shrink-0 border-t border-sidebar-border p-3">
        <div className="rounded-xl bg-gradient-to-br from-sidebar-accent/80 via-card/40 to-secondary/40 px-3 py-2.5 ring-1 ring-sidebar-border/80">
          <p className="truncate text-sm font-medium">{organizationName}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge className="bg-primary/15 text-primary ring-1 ring-primary/25 hover:bg-primary/20">
              {baseCurrency}
            </Badge>
            <span className="chip-warm">Books live</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

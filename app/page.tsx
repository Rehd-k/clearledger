import { Suspense } from "react";

import { HomeAuthLinks } from "@/app/home-auth-links";
import { HomeHealthCard } from "@/app/home-health-card";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="relative mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-10 px-6 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-10 left-1/2 h-56 w-[min(100%,42rem)] -translate-x-1/2 rounded-full opacity-80 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in oklch, var(--primary) 35%, transparent), color-mix(in oklch, var(--warm) 25%, transparent), transparent 70%)",
        }}
      />

      <div className="motion-safe-fade relative space-y-4">
        <div className="flex items-center gap-3">
          <span className="brand-mark motion-brand-pulse flex size-12 items-center justify-center rounded-2xl text-sm font-semibold text-primary-foreground">
            CL
          </span>
          <p className="text-sm font-semibold tracking-[0.2em] text-primary uppercase">
            ClearLedger
          </p>
        </div>
        <h1 className="font-heading max-w-2xl text-5xl font-semibold tracking-tight text-foreground">
          Accounting with{" "}
          <span
            className="bg-clip-text text-transparent"
            style={{
              backgroundImage:
                "linear-gradient(110deg, var(--primary), var(--cool), var(--warm))",
            }}
          >
            real color
          </span>
          .
        </h1>
        <p className="max-w-2xl text-base leading-7 text-muted-foreground">
          Multi-tenant double-entry workspace — canvas exploration, precision
          tables, and books that stay in balance.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="chip-warm">Copper accents</span>
          <span className="chip-cool">Sky cool</span>
          <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary ring-1 ring-primary/25">
            Teal forge
          </span>
        </div>
      </div>

      <div className="relative flex flex-wrap gap-3">
        <Suspense fallback={<span className="text-sm text-muted-foreground">Loading…</span>}>
          <HomeAuthLinks />
        </Suspense>
      </div>

      <Suspense
        fallback={
          <Card className="surface-panel-tint border-0">
            <CardHeader>
              <CardTitle>Database health check</CardTitle>
              <CardDescription>Checking PostgreSQL…</CardDescription>
            </CardHeader>
          </Card>
        }
      >
        <div className="relative">
          <HomeHealthCard />
        </div>
      </Suspense>
    </main>
  );
}

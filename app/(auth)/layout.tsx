import Link from "next/link";

import { ThemeToggle } from "@/components/layout/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-full flex-1">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle />
      </div>

      <section className="relative hidden w-[48%] overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="dot-grid absolute inset-0 opacity-80" />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 15% 15%, color-mix(in oklch, var(--primary) 42%, transparent), transparent 58%), radial-gradient(ellipse 55% 45% at 90% 20%, color-mix(in oklch, var(--warm) 35%, transparent), transparent 55%), radial-gradient(ellipse 50% 40% at 70% 90%, color-mix(in oklch, var(--cool) 28%, transparent), transparent 60%)",
          }}
        />
        <div className="relative z-10 space-y-6">
          <Link href="/login" className="inline-flex items-center gap-3">
            <span className="brand-mark flex size-11 items-center justify-center rounded-xl text-sm font-semibold text-primary-foreground">
              CL
            </span>
            <span className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              ClearLedger
            </span>
          </Link>
          <p className="max-w-sm text-base leading-relaxed text-muted-foreground">
            Double-entry books with a spatial canvas and precision tables — one
            source of truth for every balance.
          </p>
          <div className="flex flex-wrap gap-2">
            <span className="chip-warm">Teal primary</span>
            <span className="chip-cool">Copper accents</span>
          </div>
        </div>
        <div className="relative z-10 max-w-sm space-y-3 rounded-2xl bg-card/55 p-5 ring-1 ring-foreground/10 backdrop-blur-md">
          <p className="font-heading text-2xl font-medium tracking-tight text-foreground">
            Colorful books. Calm control.
          </p>
          <p className="text-sm text-muted-foreground">
            Switch between canvas exploration and dense operational grids without
            losing context.
          </p>
        </div>
      </section>

      <main className="relative flex flex-1 flex-col justify-center px-6 py-16 lg:px-16">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-70 lg:hidden"
          style={{
            background:
              "radial-gradient(ellipse 80% 40% at 50% 0%, color-mix(in oklch, var(--primary) 22%, transparent), transparent 70%)",
          }}
        />
        <div className="relative mb-8 space-y-2 lg:hidden">
          <Link href="/login" className="inline-flex items-center gap-2.5">
            <span className="brand-mark flex size-9 items-center justify-center rounded-lg text-xs font-semibold text-primary-foreground">
              CL
            </span>
            <span className="font-heading text-2xl font-semibold tracking-tight">
              ClearLedger
            </span>
          </Link>
          <p className="text-sm text-muted-foreground">
            Double-entry accounting for growing businesses.
          </p>
        </div>
        <div className="relative mx-auto w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

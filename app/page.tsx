import {
  BookOpenIcon,
  Building2Icon,
  FileBarChartIcon,
  GitBranchIcon,
  LandmarkIcon,
  LockIcon,
  ReceiptIcon,
  ScaleIcon,
  ShieldCheckIcon,
  Table2Icon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  LandingAuthFallback,
  LandingAuthLinks,
} from "@/components/landing/landing-auth-links";
import { LandingHeader } from "@/components/landing/landing-header";
import { MarketingFooter } from "@/components/landing/marketing-footer";
import { ProductPreview } from "@/components/landing/product-preview";
import { buttonVariants } from "@/components/ui/button";
import { formatNaira, PRICING_PLANS } from "@/lib/marketing/pricing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Double-entry accounting for growing businesses",
  description:
    "Multi-tenant double-entry books with a spatial canvas, precision tables, banking, payroll, and statutory reports on one ledger.",
};

const INVARIANTS = [
  {
    title: "Debits equal credits",
    body: "Every financial event posts a balanced journal. Unbalanced writes are rejected.",
    icon: ScaleIcon,
  },
  {
    title: "Exact money",
    body: "Amounts stay in fixed-point decimals. The ledger never rounds through floating point.",
    icon: LandmarkIcon,
  },
  {
    title: "Immutable postings",
    body: "Issued documents are voided, reversed, or credited. Posted history stays intact.",
    icon: LockIcon,
  },
  {
    title: "Append-only audit",
    body: "State-changing actions record actor, role, timestamp, and before-and-after detail.",
    icon: ShieldCheckIcon,
  },
] as const;

const FEATURES = [
  {
    title: "Chart of accounts",
    body: "Hierarchical accounts with templates, nesting, and live rolled balances.",
    icon: BookOpenIcon,
    tone: "text-primary",
  },
  {
    title: "Journals and the GL",
    body: "Draft, post, and void entries, then drill from the general ledger to the source.",
    icon: ScaleIcon,
    tone: "text-cool",
  },
  {
    title: "Sales and purchases",
    body: "Invoices, receipts, bills, payments, and credit notes with print-ready PDFs.",
    icon: ReceiptIcon,
    tone: "text-warm",
  },
  {
    title: "Banking and reconciliation",
    body: "Import CSV, OFX, or PDF statements, then match lines against the books.",
    icon: Building2Icon,
    tone: "text-primary",
  },
  {
    title: "Payroll",
    body: "Role-isolated pay runs that post a summarised journal into the same ledger.",
    icon: WalletIcon,
    tone: "text-cool",
  },
  {
    title: "Statutory reports",
    body: "Trial balance, income, financial position, cash flows, aging, and export packs.",
    icon: FileBarChartIcon,
    tone: "text-warm",
  },
] as const;

const ROLES = [
  "Chief Accountant",
  "Accountant",
  "AR Clerk",
  "AP Clerk",
  "Payroll Officer",
  "Auditor",
  "Viewer",
] as const;

const WORKFLOW = [
  {
    step: "01",
    title: "Open the books",
    body: "Create the organization, seed a chart of accounts, and invite the team with the right roles.",
  },
  {
    step: "02",
    title: "Post the day",
    body: "Issue invoices, record bills, run payroll, and reconcile the bank. Each event lands as a balanced journal.",
  },
  {
    step: "03",
    title: "Review in either view",
    body: "Explore accounts on the canvas, or work the same figures in dense, keyboard-friendly tables.",
  },
  {
    step: "04",
    title: "Close and report",
    body: "Lock the period, close the year into retained earnings, and export the statement pack.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <LandingHeader
        actions={
          <Suspense fallback={<LandingAuthFallback placement="header" />}>
            <LandingAuthLinks placement="header" />
          </Suspense>
        }
      />

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-[32rem] opacity-90"
            style={{
              background:
                "radial-gradient(ellipse 70% 55% at 12% 0%, color-mix(in oklch, var(--primary) 28%, transparent), transparent 62%), radial-gradient(ellipse 50% 40% at 88% 8%, color-mix(in oklch, var(--warm) 24%, transparent), transparent 58%), radial-gradient(ellipse 45% 35% at 70% 70%, color-mix(in oklch, var(--cool) 18%, transparent), transparent 60%)",
            }}
          />

          <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-4 pt-14 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-14 lg:pt-20 lg:pb-24">
            <div className="motion-safe-fade space-y-6">
              <p className="text-sm font-semibold tracking-[0.22em] text-primary uppercase">
                Double-entry for SMEs
              </p>
              <h1 className="font-heading max-w-xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
                Books that stay in balance.{" "}
                <span
                  className="bg-clip-text text-transparent"
                  style={{
                    backgroundImage:
                      "linear-gradient(110deg, var(--primary), var(--cool), var(--warm))",
                  }}
                >
                  Work that stays in view.
                </span>
              </h1>
              <p className="max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
                ClearLedger is a multi-tenant accounting workspace for growing
                businesses — journals, sales, purchases, banking, payroll, and
                statutory reports on one ledger, with a spatial canvas and
                precision tables.
              </p>
              <Suspense fallback={<LandingAuthFallback placement="hero" />}>
                <LandingAuthLinks placement="hero" />
              </Suspense>
              <p className="text-sm text-muted-foreground">
                Seed a chart of accounts and start posting against books that
                stay in balance.
              </p>
            </div>

            <div className="motion-safe-fade lg:translate-y-2">
              <ProductPreview />
            </div>
          </div>
        </section>

        <section
          id="product"
          className="border-y border-border/60 bg-card/40"
        >
          <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {INVARIANTS.map((item) => (
              <div key={item.title} className="space-y-2">
                <item.icon className="size-5 text-primary" />
                <h2 className="font-heading text-lg font-semibold tracking-tight">
                  {item.title}
                </h2>
                <p className="text-sm leading-6 text-muted-foreground">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
              The full operating ledger
            </p>
            <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
              From chart of accounts to year-end close.
            </h2>
            <p className="text-base leading-7 text-muted-foreground">
              One tenant, one set of books. Operational modules post through the
              same double-entry core, so reports stay tied to the journals that
              created them.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article
                key={feature.title}
                className="surface-panel p-5 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <feature.icon className={`size-5 ${feature.tone}`} />
                <h3 className="font-heading mt-4 text-xl font-semibold tracking-tight">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {feature.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section id="workspace" className="border-y border-border/60 bg-card/35">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-20">
            <div className="space-y-4">
              <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
                Two views, one truth
              </p>
              <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
                Explore on the canvas. Operate in tables.
              </h2>
              <p className="text-base leading-7 text-muted-foreground">
                Spatial layout is separate from financial truth. Moving a card
                changes the workspace. Posting a journal changes the books.
              </p>
            </div>

            <div className="grid gap-4">
              <article className="surface-panel-tint p-5">
                <GitBranchIcon className="size-5 text-primary" />
                <h3 className="font-heading mt-3 text-xl font-semibold">
                  Spatial node canvas
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Accounts and cash flows sit as connected cards. Expand a
                  branch, follow the strings, and nest the chart without losing
                  the rolled balance.
                </p>
              </article>
              <article className="surface-panel-tint p-5">
                <Table2Icon className="size-5 text-cool" />
                <h3 className="font-heading mt-3 text-xl font-semibold">
                  Precision tables
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  High-density grids for rapid entry, reconciliation, and audit.
                  The same figures, arranged for people who work line by line.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
              A working month
            </p>
            <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
              Open, post, review, close.
            </h2>
          </div>
          <ol className="mt-10 grid gap-4 md:grid-cols-2">
            {WORKFLOW.map((item) => (
              <li key={item.step} className="surface-panel flex gap-4 p-5">
                <span className="font-heading text-2xl font-semibold text-primary/80">
                  {item.step}
                </span>
                <div>
                  <h3 className="font-heading text-xl font-semibold tracking-tight">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {item.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="controls"
          className="border-y border-border/60 bg-card/35"
        >
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-20">
            <div className="space-y-4">
              <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
                Team controls
              </p>
              <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
                Give each role the books they need.
              </h2>
              <p className="text-base leading-7 text-muted-foreground">
                Permissions are tenant-scoped. Payroll stays isolated, auditors
                can inspect without posting, and viewers see reports without
                changing a line.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {ROLES.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-background/80 px-3 py-1 text-xs font-medium ring-1 ring-foreground/10"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>

            <article className="surface-panel-tint p-6">
              <UsersIcon className="size-5 text-primary" />
              <h3 className="font-heading mt-4 text-2xl font-semibold tracking-tight">
                Periods you can lock.
              </h3>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
                <li>Open, soft-close, or lock a period before the next post.</li>
                <li>Year-end close moves profit into retained earnings.</li>
                <li>Search the workspace with the command palette.</li>
                <li>Export a JSON or CSV backup of the organization.</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
                Pricing in naira
              </p>
              <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
                Plans at the retainers Nigerian firms already quote.
              </h2>
            </div>
            <Link
              href="/pricing"
              className={cn(buttonVariants({ size: "lg" }), "px-4")}
            >
              See pricing
            </Link>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PRICING_PLANS.slice(0, 3).map((plan) => (
              <article key={plan.id} className="surface-panel p-5">
                <p className="text-sm font-medium text-primary">{plan.name}</p>
                <p className="font-heading mt-2 text-3xl font-semibold tracking-tight">
                  {formatNaira(plan.monthly ?? 0)}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">per month</p>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {plan.audience}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-20">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-primary px-6 py-12 text-primary-foreground sm:px-10">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-80"
              style={{
                background:
                  "radial-gradient(ellipse 60% 80% at 100% 0%, color-mix(in oklch, var(--warm) 45%, transparent), transparent 55%), radial-gradient(ellipse 50% 70% at 0% 100%, color-mix(in oklch, var(--cool) 40%, transparent), transparent 55%)",
              }}
            />
            <div className="relative mx-auto max-w-2xl space-y-5 text-center">
              <h2 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
                Put the next period on a ledger you can see.
              </h2>
              <p className="text-base leading-7 text-primary-foreground/80">
                Seed the chart of accounts and start posting against books that
                refuse to go out of balance.
              </p>
              <Suspense fallback={<LandingAuthFallback placement="cta" />}>
                <LandingAuthLinks placement="cta" />
              </Suspense>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}

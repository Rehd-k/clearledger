import type { Metadata } from "next";
import { Suspense } from "react";

import {
  LandingAuthFallback,
  LandingAuthLinks,
} from "@/components/landing/landing-auth-links";
import { LandingHeader } from "@/components/landing/landing-header";
import { MarketingFooter } from "@/components/landing/marketing-footer";
import {
  PricingPlansFallback,
  PricingPlansGate,
} from "@/components/landing/pricing-plans-gate";
import { MARKET_ADDONS } from "@/lib/marketing/pricing";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "ClearLedger packages in Nigerian naira, set at the monthly retainer levels accounting firms typically quote for SME books, payroll, and year-end work.",
};

const FAQS = [
  {
    q: "Why are the prices in this range?",
    a: "Nigerian practices commonly quote about ₦50,000 a month for starter bookkeeping, ₦150,000 for fuller SME books and payroll, and ₦250,000 when reporting, tax postings, and close work sit on the same retainer. These packages follow those levels.",
  },
  {
    q: "Are the figures inclusive of VAT?",
    a: "No. Amounts are exclusive of VAT at 7.5%. Annual billing is ten months for the price of twelve.",
  },
  {
    q: "Does a plan include a dedicated accountant?",
    a: "ClearLedger is the ledger workspace. You or your firm keep the books, post the journals, and close the period. Firm pricing is for practices that keep more than one client organization.",
  },
  {
    q: "Can I change plan later?",
    a: "Yes. Move up when payroll, reporting, or close work grows. Firm pricing is quoted against the number of client organizations.",
  },
] as const;

export default function PricingPage() {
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
            className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-90"
            style={{
              background:
                "radial-gradient(ellipse 70% 55% at 12% 0%, color-mix(in oklch, var(--primary) 28%, transparent), transparent 62%), radial-gradient(ellipse 50% 40% at 88% 8%, color-mix(in oklch, var(--warm) 24%, transparent), transparent 58%)",
            }}
          />
          <div className="relative mx-auto w-full max-w-6xl px-4 pt-14 pb-10 sm:px-6 lg:pt-20">
            <p className="text-sm font-semibold tracking-[0.22em] text-primary uppercase">
              Pricing in naira
            </p>
            <h1 className="font-heading mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Packages at the levels Nigerian firms already quote.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              Starter books, growing SME retainers, and full professional
              close — priced in the same monthly bands practices use for
              bookkeeping, payroll, and year-end work.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
          <Suspense fallback={<PricingPlansFallback />}>
            <PricingPlansGate />
          </Suspense>
          <p className="mt-6 text-sm text-muted-foreground">
            Prices exclude VAT. Market levels reflect typical published SME
            retainers in Nigeria; they are package prices for ClearLedger, not a
            quote from any named firm.
          </p>
        </section>

        <section className="border-y border-border/60 bg-card/35">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
                Add-on work
              </p>
              <h2 className="font-heading text-3xl font-semibold tracking-tight">
                One-off jobs firms usually bill beside the retainer.
              </h2>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {MARKET_ADDONS.map((item) => (
                <article key={item.name} className="surface-panel p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-heading text-xl font-semibold tracking-tight">
                      {item.name}
                    </h3>
                    <p className="tabular-money text-sm font-medium text-primary">
                      {item.price}
                    </p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {item.detail}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">
            Questions firms and finance teams ask first.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {FAQS.map((item) => (
              <article key={item.q} className="surface-panel p-5">
                <h3 className="font-heading text-xl font-semibold tracking-tight">
                  {item.q}
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {item.a}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6">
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
                Open the books on a plan that matches the work.
              </h2>
              <p className="text-base leading-7 text-primary-foreground/80">
                Create the organization, seed the chart of accounts, and keep
                every posting in balance.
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

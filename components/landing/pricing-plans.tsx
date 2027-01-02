"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import {
  formatNaira,
  PRICING_PLANS,
  type BillingCycle,
} from "@/lib/marketing/pricing";
import { cn } from "@/lib/utils";

export function PricingPlans({ signedIn }: { signedIn: boolean }) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");

  return (
    <div className="space-y-8">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-muted-foreground">
          Monthly retainers in naira. Annual billing is two months free.
        </p>
        <div
          role="group"
          aria-label="Billing cycle"
          className="flex rounded-lg bg-muted p-1 text-sm font-medium"
        >
          <button
            type="button"
            className={cn(
              "rounded-md px-3 py-1.5 transition-colors",
              cycle === "monthly"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-pressed={cycle === "monthly"}
            onClick={() => setCycle("monthly")}
          >
            Monthly
          </button>
          <button
            type="button"
            className={cn(
              "rounded-md px-3 py-1.5 transition-colors",
              cycle === "annual"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-pressed={cycle === "annual"}
            onClick={() => setCycle("annual")}
          >
            Annual
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        {PRICING_PLANS.map((plan) => {
          const amount =
            cycle === "annual" ? plan.annualMonthly : plan.monthly;
          const href = signedIn ? "/dashboard" : "/register";
          const label = signedIn ? "Open workspace" : plan.cta;

          return (
            <article
              key={plan.id}
              className={cn(
                "surface-panel flex flex-col p-5",
                plan.featured && "surface-panel-tint ring-primary/30",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-heading text-2xl font-semibold tracking-tight">
                  {plan.name}
                </h2>
                {plan.featured ? (
                  <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary ring-1 ring-primary/20">
                    Most chosen
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {plan.audience}
              </p>
              <div className="mt-5">
                {amount ? (
                  <>
                    <p className="font-heading text-4xl font-semibold tracking-tight">
                      {formatNaira(amount)}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      per month
                      {cycle === "annual" ? ", billed annually" : ""}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-heading text-4xl font-semibold tracking-tight">
                      From ₦400,000
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      per month, scoped to the practice
                    </p>
                  </>
                )}
              </div>
              <ul className="mt-5 flex-1 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2 text-sm leading-6">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={href}
                className={cn(
                  buttonVariants({
                    variant: plan.featured ? "default" : "outline",
                    size: "lg",
                  }),
                  "mt-6 w-full",
                )}
              >
                {label}
              </Link>
            </article>
          );
        })}
      </div>
    </div>
  );
}

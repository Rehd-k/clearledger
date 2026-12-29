"use client";

import { useActionState } from "react";

import {
  seedDemoCompanyAction,
  type OpsActionState,
} from "@/app/actions/ops";
import { Button } from "@/components/ui/button";

const initial: OpsActionState = { ok: false };

export function DemoSeedForm() {
  const [state, action, pending] = useActionState(
    seedDemoCompanyAction,
    initial,
  );

  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Seeds STANDARD_SME CoA (if empty), demo VAT, customer/vendor, catalog
        item, opening/rent journals, and a sample invoice via existing services.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Seeding…" : "Seed demo company"}
      </Button>
      {state.message ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">
          {state.message}
        </p>
      ) : null}
      {state.error ? (
        <p className="text-sm text-destructive">{state.error}</p>
      ) : null}
    </form>
  );
}

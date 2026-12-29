"use client";

import { useActionState } from "react";

import {
  createTaxRateAction,
  type MasterDataActionState,
} from "@/app/actions/master-data";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";

const initialState: MasterDataActionState = { ok: false };

type Props = {
  liabilityAccounts: AccountOption[];
  assetAccounts: AccountOption[];
};

export function CreateTaxRateForm({ liabilityAccounts, assetAccounts }: Props) {
  const [state, formAction, pending] = useActionState(
    createTaxRateAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="code">Code</Label>
          <input id="code" name="code" required className={fieldClassName} placeholder="VAT-7.5" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <input id="name" name="name" required className={fieldClassName} placeholder="VAT 7.5%" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxType">Type</Label>
          <select id="taxType" name="taxType" required className={fieldClassName} defaultValue="VAT">
            <option value="VAT">VAT</option>
            <option value="WHT">WHT</option>
            <option value="OTHER">OTHER</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ratePercent">Rate %</Label>
          <input
            id="ratePercent"
            name="ratePercent"
            required
            className={fieldClassName}
            placeholder="7.5000"
            defaultValue="7.5000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payableAccountId">Tax payable account</Label>
          <select id="payableAccountId" name="payableAccountId" className={fieldClassName} defaultValue="">
            <option value="">— optional —</option>
            {liabilityAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="receivableAccountId">Tax receivable account</Label>
          <select
            id="receivableAccountId"
            name="receivableAccountId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">— optional —</option>
            {assetAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked />
        Active
      </label>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.code === "FORBIDDEN"
            ? `FORBIDDEN (${state.permission})`
            : state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Add tax rate"}
      </Button>
    </form>
  );
}

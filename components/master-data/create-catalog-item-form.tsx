"use client";

import { useActionState } from "react";

import {
  createCatalogItemAction,
  type MasterDataActionState,
} from "@/app/actions/master-data";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";
import type { TaxRateDto } from "@/lib/services/taxRateService";

const initialState: MasterDataActionState = { ok: false };

type Props = {
  incomeAccounts: AccountOption[];
  expenseAccounts: AccountOption[];
  taxRates: TaxRateDto[];
};

export function CreateCatalogItemForm({
  incomeAccounts,
  expenseAccounts,
  taxRates,
}: Props) {
  const [state, formAction, pending] = useActionState(
    createCatalogItemAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sku">SKU</Label>
          <input id="sku" name="sku" required className={fieldClassName} placeholder="SVC-001" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <input id="name" name="name" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="itemType">Type</Label>
          <select id="itemType" name="itemType" required className={fieldClassName} defaultValue="SERVICE">
            <option value="SERVICE">SERVICE</option>
            <option value="PRODUCT">PRODUCT</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="unitPrice">Unit price</Label>
          <input
            id="unitPrice"
            name="unitPrice"
            className={fieldClassName}
            defaultValue="0.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="incomeAccountId">Income account (REVENUE)</Label>
          <select id="incomeAccountId" name="incomeAccountId" className={fieldClassName} defaultValue="">
            <option value="">— optional —</option>
            {incomeAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="expenseAccountId">Expense account (EXPENSE)</Label>
          <select
            id="expenseAccountId"
            name="expenseAccountId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">— optional —</option>
            {expenseAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultTaxRateId">Default tax</Label>
          <select
            id="defaultTaxRateId"
            name="defaultTaxRateId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">— none —</option>
            {taxRates
              .filter((rate) => rate.isActive)
              .map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.code} · {rate.name} ({rate.ratePercent}%)
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <textarea
            id="description"
            name="description"
            rows={2}
            className={`${fieldClassName} h-auto py-2`}
          />
        </div>
      </div>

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
        {pending ? "Saving…" : "Add catalog item"}
      </Button>
    </form>
  );
}

"use client";

import { useActionState } from "react";

import {
  createContactAction,
  type MasterDataActionState,
} from "@/app/actions/master-data";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";

const initialState: MasterDataActionState = { ok: false };

type Props = {
  arAccounts: AccountOption[];
  apAccounts: AccountOption[];
};

export function CreateContactForm({ arAccounts, apAccounts }: Props) {
  const [state, formAction, pending] = useActionState(
    createContactAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="code">Code</Label>
          <input id="code" name="code" required className={fieldClassName} placeholder="C-001" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <input id="name" name="name" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contactType">Type</Label>
          <select
            id="contactType"
            name="contactType"
            required
            className={fieldClassName}
            defaultValue="CUSTOMER"
          >
            <option value="CUSTOMER">CUSTOMER</option>
            <option value="VENDOR">VENDOR</option>
            <option value="BOTH">BOTH</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentTermsDays">Payment terms (days)</Label>
          <input
            id="paymentTermsDays"
            name="paymentTermsDays"
            type="number"
            min={0}
            max={365}
            defaultValue={30}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <input id="email" name="email" type="email" className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone</Label>
          <input id="phone" name="phone" className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="creditLimit">Credit limit</Label>
          <input
            id="creditLimit"
            name="creditLimit"
            className={fieldClassName}
            defaultValue="0.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxRegistrationNo">Tax registration</Label>
          <input id="taxRegistrationNo" name="taxRegistrationNo" className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultArAccountId">Default AR account</Label>
          <select
            id="defaultArAccountId"
            name="defaultArAccountId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">— auto 1200 if present —</option>
            {arAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultApAccountId">Default AP account</Label>
          <select
            id="defaultApAccountId"
            name="defaultApAccountId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">— auto 2100 if present —</option>
            {apAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="billingAddress">Billing address</Label>
          <textarea
            id="billingAddress"
            name="billingAddress"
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
        {pending ? "Saving…" : "Add contact"}
      </Button>
    </form>
  );
}

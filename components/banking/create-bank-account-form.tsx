"use client";

import { useActionState } from "react";

import {
  createBankAccountAction,
  type BankingActionState,
} from "@/app/actions/banking";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";

const initialState: BankingActionState = { ok: false };

type Props = {
  glOptions: AccountOption[];
};

export function CreateBankAccountForm({ glOptions }: Props) {
  const [state, formAction, pending] = useActionState(
    createBankAccountAction,
    initialState,
  );

  if (glOptions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        All postable cash/bank GL accounts are already linked, or none exist in
        the chart of accounts.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="glAccountId">Cash / bank GL</Label>
          <select
            id="glAccountId"
            name="glAccountId"
            required
            className={fieldClassName}
            defaultValue=""
          >
            <option value="" disabled>
              Select GL account…
            </option>
            {glOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Display name</Label>
          <input
            id="name"
            name="name"
            required
            maxLength={120}
            className={fieldClassName}
            placeholder="Operating cheque account"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="bankName">Bank name</Label>
          <input
            id="bankName"
            name="bankName"
            maxLength={120}
            className={fieldClassName}
            placeholder="Optional"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="accountNumber">Account number</Label>
          <input
            id="accountNumber"
            name="accountNumber"
            maxLength={64}
            className={fieldClassName}
            placeholder="Optional"
          />
        </div>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Linking…" : "Link bank account"}
      </Button>
    </form>
  );
}

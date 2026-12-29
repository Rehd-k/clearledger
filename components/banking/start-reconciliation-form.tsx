"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import {
  startReconciliationAction,
  type BankingActionState,
} from "@/app/actions/banking";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { BankAccountDto } from "@/lib/services/bankAccountService";

const initialState: BankingActionState = { ok: false };

type Props = {
  bankAccounts: BankAccountDto[];
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function StartReconciliationForm({ bankAccounts }: Props) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    startReconciliationAction,
    initialState,
  );

  useEffect(() => {
    if (state.ok && state.id) {
      router.push(`/banking?recon=${state.id}`);
    }
  }, [state.ok, state.id, router]);

  if (bankAccounts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Link a bank account to a cash GL first.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="bankAccountId">Bank account</Label>
          <select
            id="bankAccountId"
            name="bankAccountId"
            required
            className={fieldClassName}
            defaultValue=""
          >
            <option value="" disabled>
              Select…
            </option>
            {bankAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.glAccountCode} · bal {a.glBalance}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="statementDate">Statement date</Label>
          <input
            id="statementDate"
            name="statementDate"
            type="date"
            required
            className={fieldClassName}
            defaultValue={todayIso()}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="startingBalance">Starting balance</Label>
          <input
            id="startingBalance"
            name="startingBalance"
            required
            inputMode="decimal"
            className={fieldClassName}
            placeholder="0.0000"
            defaultValue="0.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="endingBalance">Statement ending balance</Label>
          <input
            id="endingBalance"
            name="endingBalance"
            required
            inputMode="decimal"
            className={fieldClassName}
            placeholder="0.0000"
          />
        </div>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Starting…" : "Start reconciliation"}
      </Button>
    </form>
  );
}

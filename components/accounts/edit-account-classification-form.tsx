"use client";

import { useActionState } from "react";

import {
  updateAccountAction,
  type AccountActionState,
} from "@/app/actions/accounts";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const initialState: AccountActionState = { ok: false };

type Props = {
  account: {
    id: string;
    name: string;
    description: string | null;
    subCategory: string | null;
    allowDirectPosting: boolean;
    liquidityClass: string;
    cashFlowClass: string;
    incomeClass: string | null;
  };
};

export function EditAccountClassificationForm({ account }: Props) {
  const [state, formAction, pending] = useActionState(
    updateAccountAction,
    initialState,
  );

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="accountId" value={account.id} />
      <input type="hidden" name="name" value={account.name} />
      <input type="hidden" name="description" value={account.description ?? ""} />
      <input
        type="hidden"
        name="subCategory"
        value={account.subCategory ?? ""}
      />
      {account.allowDirectPosting ? (
        <input type="hidden" name="allowDirectPosting" value="on" />
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="liquidityClass">Current / non-current</Label>
        <select
          id="liquidityClass"
          name="liquidityClass"
          className={fieldClassName}
          defaultValue={account.liquidityClass}
        >
          <option value="CURRENT">Current</option>
          <option value="NON_CURRENT">Non-current</option>
          <option value="NOT_APPLICABLE">Not applicable</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="cashFlowClass">Cash flow class</Label>
        <select
          id="cashFlowClass"
          name="cashFlowClass"
          className={fieldClassName}
          defaultValue={account.cashFlowClass}
        >
          <option value="CASH_EQUIVALENT">Cash and cash equivalents</option>
          <option value="OPERATING">Operating</option>
          <option value="INVESTING">Investing</option>
          <option value="FINANCING">Financing</option>
          <option value="NON_CASH">Non-cash</option>
        </select>
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="incomeClass">Income statement class</Label>
        <select
          id="incomeClass"
          name="incomeClass"
          className={fieldClassName}
          defaultValue={account.incomeClass ?? ""}
        >
          <option value="">—</option>
          <option value="REVENUE">Revenue</option>
          <option value="OTHER_INCOME">Other income</option>
          <option value="COST_OF_SALES">Cost of sales</option>
          <option value="OPERATING_EXPENSE">Operating expense</option>
          <option value="FINANCE_COST">Finance cost</option>
          <option value="TAX_EXPENSE">Income tax expense</option>
          <option value="OTHER_EXPENSE">Other expense</option>
        </select>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive sm:col-span-2" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground sm:col-span-2">
          {state.message}
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save classification"}
        </Button>
      </div>
    </form>
  );
}

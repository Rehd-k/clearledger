"use client";

import { useActionState, useMemo, useState } from "react";

import { createAccountAction, type AccountActionState } from "@/app/actions/accounts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountDto } from "@/lib/services/accountService";

const initialState: AccountActionState = { ok: false };

const fieldClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const CATEGORIES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;

function flattenAccounts(nodes: AccountDto[]): AccountDto[] {
  const out: AccountDto[] = [];
  const walk = (list: AccountDto[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function defaultNormal(category: string): "DEBIT" | "CREDIT" {
  return category === "ASSET" || category === "EXPENSE" ? "DEBIT" : "CREDIT";
}

export function CreateAccountForm({ accounts }: { accounts: AccountDto[] }) {
  const [state, formAction, pending] = useActionState(createAccountAction, initialState);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("ASSET");
  const flat = useMemo(() => flattenAccounts(accounts), [accounts]);
  const parents = flat.filter((account) => account.category === category);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="code">Code</Label>
          <input id="code" name="code" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <input id="name" name="name" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="category">Category</Label>
          <select
            id="category"
            name="category"
            required
            className={fieldClassName}
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as (typeof CATEGORIES)[number])
            }
          >
            {CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="normalBalance">Normal balance</Label>
          <select
            id="normalBalance"
            name="normalBalance"
            required
            className={fieldClassName}
            key={category}
            defaultValue={defaultNormal(category)}
          >
            <option value="DEBIT">DEBIT</option>
            <option value="CREDIT">CREDIT</option>
          </select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="parentId">Parent (same category)</Label>
          <select id="parentId" name="parentId" className={fieldClassName} defaultValue="">
            <option value="">— Root account —</option>
            {parents.map((account) => (
              <option key={account.id} value={account.id}>
                {"· ".repeat(account.depth)}
                {account.code} — {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="subCategory">Sub-category</Label>
          <input id="subCategory" name="subCategory" className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="liquidityClass">Current / non-current</Label>
          <select
            id="liquidityClass"
            name="liquidityClass"
            className={fieldClassName}
            defaultValue={
              category === "ASSET" || category === "LIABILITY"
                ? "CURRENT"
                : "NOT_APPLICABLE"
            }
            key={`liq-${category}`}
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
            defaultValue="OPERATING"
          >
            <option value="CASH_EQUIVALENT">Cash and cash equivalents</option>
            <option value="OPERATING">Operating</option>
            <option value="INVESTING">Investing</option>
            <option value="FINANCING">Financing</option>
            <option value="NON_CASH">Non-cash</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="incomeClass">Income statement class</Label>
          <select
            id="incomeClass"
            name="incomeClass"
            className={fieldClassName}
            defaultValue=""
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
        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <input id="description" name="description" className={fieldClassName} />
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="allowDirectPosting"
            defaultChecked
            className="size-4 rounded border"
          />
          Allow direct posting
        </label>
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
        {pending ? "Creating…" : "Add account"}
      </Button>
    </form>
  );
}

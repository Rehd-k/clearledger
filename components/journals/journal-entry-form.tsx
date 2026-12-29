"use client";

import { useActionState, useMemo, useState } from "react";

import {
  createAndPostJournalAction,
  type JournalActionState,
} from "@/app/actions/journals";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatMoney, money } from "@/lib/utils/decimal";

const initialState: JournalActionState = { ok: false };

const fieldClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export type PostableAccountOption = {
  id: string;
  code: string;
  name: string;
  category: string;
};

type LineDraft = {
  key: string;
  accountId: string;
  description: string;
  baseDebit: string;
  baseCredit: string;
};

function newLine(): LineDraft {
  return {
    key: `line-${Math.random().toString(36).slice(2, 10)}`,
    accountId: "",
    description: "",
    baseDebit: "",
    baseCredit: "",
  };
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type Props = {
  accounts: PostableAccountOption[];
};

export function JournalEntryForm({ accounts }: Props) {
  const [state, formAction, pending] = useActionState(
    createAndPostJournalAction,
    initialState,
  );
  const [lines, setLines] = useState<LineDraft[]>([newLine(), newLine()]);
  const [idempotencyKey] = useState(
    () => `je-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  const totals = useMemo(() => {
    const debit = lines.reduce(
      (acc, line) => acc.plus(money(line.baseDebit || 0)),
      money(0),
    );
    const credit = lines.reduce(
      (acc, line) => acc.plus(money(line.baseCredit || 0)),
      money(0),
    );
    return {
      debit,
      credit,
      balanced: debit.equals(credit) && !debit.isZero(),
      difference: debit.minus(credit),
    };
  }, [lines]);

  function updateLine(key: string, patch: Partial<LineDraft>) {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function onKeyDownRow(
    event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    index: number,
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (index === lines.length - 1) {
        setLines((prev) => [...prev, newLine()]);
      }
    }
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input
        type="hidden"
        name="linesJson"
        value={JSON.stringify(
          lines.map(({ accountId, description, baseDebit, baseCredit }) => ({
            accountId,
            description: description || null,
            baseDebit,
            baseCredit,
          })),
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="entryDate">Entry date</Label>
          <input
            id="entryDate"
            name="entryDate"
            type="date"
            required
            defaultValue={todayIso()}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <input
            id="description"
            name="description"
            required
            minLength={2}
            placeholder="e.g. Record cash sale"
            className={fieldClassName}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left">
              <th className="px-2 py-2 font-medium">Account</th>
              <th className="px-2 py-2 font-medium">Memo</th>
              <th className="px-2 py-2 font-medium">Debit</th>
              <th className="px-2 py-2 font-medium">Credit</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={line.key} className="border-b border-border/50">
                <td className="px-2 py-1.5">
                  <select
                    required
                    value={line.accountId}
                    onChange={(event) =>
                      updateLine(line.key, { accountId: event.target.value })
                    }
                    onKeyDown={(event) => onKeyDownRow(event, index)}
                    className={fieldClassName}
                    aria-label={`Account line ${index + 1}`}
                  >
                    <option value="">Select account…</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.code} — {account.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-1.5">
                  <input
                    value={line.description}
                    onChange={(event) =>
                      updateLine(line.key, { description: event.target.value })
                    }
                    onKeyDown={(event) => onKeyDownRow(event, index)}
                    className={fieldClassName}
                    placeholder="Optional"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    inputMode="decimal"
                    value={line.baseDebit}
                    onChange={(event) =>
                      updateLine(line.key, {
                        baseDebit: event.target.value,
                        baseCredit: event.target.value ? "" : line.baseCredit,
                      })
                    }
                    onKeyDown={(event) => onKeyDownRow(event, index)}
                    className={`${fieldClassName} font-mono`}
                    placeholder="0.00"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    inputMode="decimal"
                    value={line.baseCredit}
                    onChange={(event) =>
                      updateLine(line.key, {
                        baseCredit: event.target.value,
                        baseDebit: event.target.value ? "" : line.baseDebit,
                      })
                    }
                    onKeyDown={(event) => onKeyDownRow(event, index)}
                    className={`${fieldClassName} font-mono`}
                    placeholder="0.00"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={lines.length <= 2}
                    onClick={() =>
                      setLines((prev) => prev.filter((l) => l.key !== line.key))
                    }
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((prev) => [...prev, newLine()])}
          >
            Add line
          </Button>
          <p className="text-xs text-muted-foreground self-center">
            Press Enter on the last row to add a line.
          </p>
        </div>
        <div className="space-y-1 text-sm tabular-nums">
          <p>
            Debits{" "}
            <span className="font-mono">{formatMoney(totals.debit, 4)}</span>
            {" · "}
            Credits{" "}
            <span className="font-mono">{formatMoney(totals.credit, 4)}</span>
          </p>
          <p
            className={
              totals.balanced ? "text-muted-foreground" : "text-destructive"
            }
          >
            {totals.balanced
              ? "Balanced"
              : `Out of balance by ${formatMoney(totals.difference.abs(), 4)}`}
          </p>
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

      <Button type="submit" disabled={pending || !totals.balanced}>
        {pending ? "Posting…" : "Post journal entry"}
      </Button>
    </form>
  );
}

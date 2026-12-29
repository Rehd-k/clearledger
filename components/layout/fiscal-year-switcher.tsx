"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import {
  setWorkspaceFiscalYearAction,
  type FiscalYearActionState,
} from "@/app/actions/fiscal-year";
import { Badge } from "@/components/ui/badge";
import type { WorkspaceFiscalYearOption } from "@/lib/fiscal-year/types";

const initialState: FiscalYearActionState = { ok: false };

type Props = {
  selectedId: string;
  options: WorkspaceFiscalYearOption[];
};

export function FiscalYearSwitcher({ selectedId, options }: Props) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    setWorkspaceFiscalYearAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const selected = options.find((o) => o.id === selectedId) ?? options[0];

  useEffect(() => {
    if (state.ok) {
      router.refresh();
    }
  }, [state.ok, router]);

  if (!selected || options.length === 0) {
    return null;
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className="flex items-center gap-2"
    >
      <label className="sr-only" htmlFor="workspace-fiscal-year">
        Fiscal year
      </label>
      <select
        key={selectedId}
        id="workspace-fiscal-year"
        name="fiscalYearId"
        defaultValue={selectedId}
        disabled={pending || options.length < 2}
        onChange={() => formRef.current?.requestSubmit()}
        className="h-8 max-w-[9.5rem] rounded-lg border border-input bg-transparent px-2 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
            {option.isLocked ? " · Locked" : ""}
          </option>
        ))}
      </select>
      <Badge
        variant="outline"
        className={
          selected.isLocked
            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
        }
      >
        {selected.isLocked ? "Locked" : "Open"}
      </Badge>
      {state.error ? (
        <span className="sr-only" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

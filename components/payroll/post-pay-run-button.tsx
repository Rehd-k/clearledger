"use client";

import { useActionState } from "react";

import {
  postPayRunAction,
  type PayrollActionState,
} from "@/app/actions/payroll";
import { Button } from "@/components/ui/button";

const initialState: PayrollActionState = { ok: false };

type Props = {
  payRunId: string;
  runNumber: string;
};

export function PostPayRunButton({ payRunId, runNumber }: Props) {
  const [state, formAction, pending] = useActionState(
    postPayRunAction,
    initialState,
  );

  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="payRunId" value={payRunId} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Posting…" : `Post ${runNumber}`}
      </Button>
      {state.error ? (
        <p className="text-xs text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-xs text-muted-foreground">{state.message}</p>
      ) : null}
    </form>
  );
}

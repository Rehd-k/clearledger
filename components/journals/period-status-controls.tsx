"use client";

import { useActionState } from "react";

import {
  setPeriodStatusAction,
  type JournalActionState,
} from "@/app/actions/journals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const initialState: JournalActionState = { ok: false };

type PeriodRow = {
  id: string;
  name: string;
  status: "OPEN" | "SOFT_CLOSED" | "LOCKED";
  fiscalYearName: string;
};

type Props = {
  periods: PeriodRow[];
  canManage: boolean;
};

export function PeriodStatusControls({ periods, canManage }: Props) {
  const [state, formAction, pending] = useActionState(
    setPeriodStatusAction,
    initialState,
  );

  if (periods.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Periods are created automatically on first journal post.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border border-border/70">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left">
              <th className="px-3 py-2 font-medium">Period</th>
              <th className="px-3 py-2 font-medium">FY</th>
              <th className="px-3 py-2 font-medium">Status</th>
              {canManage ? (
                <th className="px-3 py-2 font-medium">Actions</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {periods.map((period) => (
              <tr key={period.id} className="border-b border-border/50">
                <td className="px-3 py-2">{period.name}</td>
                <td className="px-3 py-2">{period.fiscalYearName}</td>
                <td className="px-3 py-2">
                  <Badge
                    variant={
                      period.status === "OPEN"
                        ? "default"
                        : period.status === "LOCKED"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {period.status}
                  </Badge>
                </td>
                {canManage ? (
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {period.status === "LOCKED" ? (
                        <span className="text-xs text-muted-foreground">
                          Final
                        </span>
                      ) : (
                        (period.status === "OPEN"
                          ? (["SOFT_CLOSED", "LOCKED"] as const)
                          : (["OPEN", "LOCKED"] as const)
                        ).map((status) => (
                          <form key={status} action={formAction}>
                            <input
                              type="hidden"
                              name="periodId"
                              value={period.id}
                            />
                            <input type="hidden" name="status" value={status} />
                            <Button
                              type="submit"
                              size="xs"
                              variant="outline"
                              disabled={pending}
                            >
                              Set {status}
                            </Button>
                          </form>
                        ))
                      )}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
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
    </div>
  );
}

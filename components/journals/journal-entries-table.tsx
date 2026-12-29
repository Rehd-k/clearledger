"use client";

import { useActionState } from "react";

import {
  voidJournalAction,
  type JournalActionState,
} from "@/app/actions/journals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { JournalEntryDto } from "@/lib/services/journalService";

const initialState: JournalActionState = { ok: false };

type Props = {
  entries: JournalEntryDto[];
  canVoid: boolean;
};

function VoidButton({ entryId }: { entryId: string }) {
  const [state, formAction, pending] = useActionState(
    voidJournalAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-1">
      <input type="hidden" name="entryId" value={entryId} />
      <input type="hidden" name="reason" value="User void from journals grid" />
      <Button type="submit" variant="outline" size="xs" disabled={pending}>
        {pending ? "Voiding…" : "Void"}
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

export function JournalEntriesTable({ entries, canVoid }: Props) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No journal entries yet.</p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <table className="w-full min-w-[880px] text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left">
            <th className="px-3 py-2 font-medium">Number</th>
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2 font-medium">Description</th>
            <th className="px-3 py-2 font-medium">Period</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Debit</th>
            <th className="px-3 py-2 font-medium">Credit</th>
            {canVoid ? <th className="px-3 py-2 font-medium" /> : null}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-b border-border/50 align-top">
              <td className="px-3 py-2 font-mono text-xs">{entry.entryNumber}</td>
              <td className="px-3 py-2">{entry.entryDate}</td>
              <td className="px-3 py-2">
                <p>{entry.description}</p>
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {entry.lines.map((line) => (
                    <li key={line.id}>
                      {line.accountCode} {line.accountName}: Dr{" "}
                      {line.baseDebit} / Cr {line.baseCredit}
                    </li>
                  ))}
                </ul>
                {entry.reversedEntryId ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reversed by linked entry
                  </p>
                ) : null}
                {entry.reversesEntryId ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reverses linked entry
                  </p>
                ) : null}
              </td>
              <td className="px-3 py-2">
                {entry.periodName}
                <div className="text-xs text-muted-foreground">
                  {entry.periodStatus}
                </div>
              </td>
              <td className="px-3 py-2">
                <Badge
                  variant={
                    entry.status === "POSTED"
                      ? "default"
                      : entry.status === "VOIDED"
                        ? "destructive"
                        : "secondary"
                  }
                >
                  {entry.status}
                </Badge>
              </td>
              <td className="px-3 py-2 font-mono text-xs tabular-nums">
                {entry.totalDebit}
              </td>
              <td className="px-3 py-2 font-mono text-xs tabular-nums">
                {entry.totalCredit}
              </td>
              {canVoid ? (
                <td className="px-3 py-2">
                  {entry.status === "POSTED" && !entry.reversedEntryId ? (
                    <VoidButton entryId={entry.id} />
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

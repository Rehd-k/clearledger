"use client";

import { useActionState, useMemo, useState } from "react";

import {
  bookStatementLineAction,
  completeReconciliationAction,
  matchStatementLineAction,
  unmatchStatementLineAction,
  type BankingActionState,
} from "@/app/actions/banking";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";
import type {
  ReconciliationDto,
  UnreconciledJournalLineDto,
} from "@/lib/services/reconciliationService";

const initialState: BankingActionState = { ok: false };

type Props = {
  reconciliation: ReconciliationDto;
  unreconciledLines: UnreconciledJournalLineDto[];
  offsetAccounts: AccountOption[];
  canReconcile: boolean;
};

export function ReconciliationWorkspace({
  reconciliation,
  unreconciledLines,
  offsetAccounts,
  canReconcile,
}: Props) {
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(
    null,
  );
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(
    null,
  );
  const [matchState, matchAction, matchPending] = useActionState(
    matchStatementLineAction,
    initialState,
  );
  const [unmatchState, unmatchAction, unmatchPending] = useActionState(
    unmatchStatementLineAction,
    initialState,
  );
  const [adjState, adjAction, adjPending] = useActionState(
    bookStatementLineAction,
    initialState,
  );
  const [completeState, completeAction, completePending] = useActionState(
    completeReconciliationAction,
    initialState,
  );

  const selectedStatement = useMemo(
    () =>
      reconciliation.statementLines.find((l) => l.id === selectedStatementId) ??
      null,
    [reconciliation.statementLines, selectedStatementId],
  );

  const suggestedJournals = useMemo(() => {
    if (!selectedStatement || selectedStatement.status === "MATCHED") {
      return unreconciledLines;
    }
    const amt = selectedStatement.amount;
    const exact = unreconciledLines.filter((l) => l.amount === amt);
    const rest = unreconciledLines.filter((l) => l.amount !== amt);
    return [...exact, ...rest];
  }, [selectedStatement, unreconciledLines]);

  const varianceZero = Number(reconciliation.variance) === 0;
  const unmatchedCount = reconciliation.statementLines.filter(
    (l) => l.status === "UNMATCHED",
  ).length;
  const isOpen = reconciliation.status === "OPEN";

  const feedback =
    matchState.error ||
    unmatchState.error ||
    adjState.error ||
    completeState.error ||
    (matchState.ok ? matchState.message : null) ||
    (unmatchState.ok ? unmatchState.message : null) ||
    (adjState.ok ? adjState.message : null) ||
    (completeState.ok ? completeState.message : null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border p-4">
        <div className="space-y-1">
          <p className="text-sm font-medium">{reconciliation.bankAccountName}</p>
          <p className="text-sm text-muted-foreground">
            Statement {reconciliation.statementDate} · status{" "}
            {reconciliation.status}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <div>
            <p className="text-muted-foreground">Starting</p>
            <p className="font-mono tabular-nums">
              {reconciliation.startingBalance}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Ending</p>
            <p className="font-mono tabular-nums">
              {reconciliation.endingBalance}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Cleared</p>
            <p className="font-mono tabular-nums">
              {reconciliation.clearedBalance}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Variance</p>
            <p
              className={`font-mono tabular-nums ${
                varianceZero ? "text-foreground" : "text-destructive"
              }`}
            >
              {reconciliation.variance}
            </p>
          </div>
        </div>
        {canReconcile && isOpen ? (
          <form action={completeAction}>
            <input
              type="hidden"
              name="reconciliationId"
              value={reconciliation.id}
            />
            <Button
              type="submit"
              disabled={
                completePending || !varianceZero || unmatchedCount > 0
              }
            >
              {completePending ? "Completing…" : "Complete ($0 variance)"}
            </Button>
          </form>
        ) : null}
      </div>

      {feedback ? (
        <p
          className={`text-sm ${
            matchState.error ||
            unmatchState.error ||
            adjState.error ||
            completeState.error
              ? "text-destructive"
              : "text-muted-foreground"
          }`}
          role="status"
        >
          {feedback}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            Statement lines ({reconciliation.statementLines.length})
          </h3>
          <div className="max-h-[28rem] overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2 font-medium">Date</th>
                  <th className="p-2 font-medium">Description</th>
                  <th className="p-2 text-right font-medium">Amount</th>
                  <th className="p-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.statementLines.map((line) => (
                  <tr
                    key={line.id}
                    className={`cursor-pointer border-b last:border-0 ${
                      selectedStatementId === line.id
                        ? "bg-muted/60"
                        : "hover:bg-muted/30"
                    }`}
                    onClick={() => {
                      setSelectedStatementId(line.id);
                      setSelectedJournalId(null);
                    }}
                  >
                    <td className="p-2 whitespace-nowrap">
                      {line.transactionDate}
                    </td>
                    <td className="p-2">
                      <div>{line.description}</div>
                      {line.matchedEntryNumber ? (
                        <div className="text-xs text-muted-foreground">
                          → {line.matchedEntryNumber} (locked)
                        </div>
                      ) : null}
                    </td>
                    <td className="p-2 text-right font-mono tabular-nums">
                      {line.amount}
                    </td>
                    <td className="p-2">{line.status}</td>
                  </tr>
                ))}
                {reconciliation.statementLines.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-4 text-muted-foreground"
                    >
                      Import a statement to begin matching.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {canReconcile &&
          selectedStatement &&
          selectedStatement.status === "MATCHED" &&
          isOpen ? (
            <form action={unmatchAction}>
              <input
                type="hidden"
                name="statementLineId"
                value={selectedStatement.id}
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={unmatchPending}
              >
                {unmatchPending ? "Unlocking…" : "Unmatch / unlock"}
              </Button>
            </form>
          ) : null}

          {canReconcile &&
          selectedStatement &&
          selectedStatement.status === "UNMATCHED" &&
          isOpen ? (
            <div className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-medium">Book to account</p>
              <form action={adjAction} className="space-y-3">
                <input
                  type="hidden"
                  name="statementLineId"
                  value={selectedStatement.id}
                />
                <div className="space-y-2">
                  <Label htmlFor="offsetAccountId">Offset account</Label>
                  <select
                    id="offsetAccountId"
                    name="offsetAccountId"
                    required
                    className={fieldClassName}
                    defaultValue=""
                  >
                    <option value="" disabled>
                      Select…
                    </option>
                    {offsetAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button type="submit" size="sm" disabled={adjPending}>
                  {adjPending
                    ? "Posting…"
                    : "Post to accounts + match"}
                </Button>
              </form>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            Unreconciled GL lines ({unreconciledLines.length})
          </h3>
          <div className="max-h-[28rem] overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2 font-medium">Date</th>
                  <th className="p-2 font-medium">Entry</th>
                  <th className="p-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {suggestedJournals.map((line) => (
                  <tr
                    key={line.id}
                    className={`cursor-pointer border-b last:border-0 ${
                      selectedJournalId === line.id
                        ? "bg-muted/60"
                        : "hover:bg-muted/30"
                    }`}
                    onClick={() => setSelectedJournalId(line.id)}
                  >
                    <td className="p-2 whitespace-nowrap">{line.entryDate}</td>
                    <td className="p-2">
                      <div className="font-medium">{line.entryNumber}</div>
                      <div className="text-xs text-muted-foreground">
                        {line.description || line.entryDescription}
                      </div>
                    </td>
                    <td className="p-2 text-right font-mono tabular-nums">
                      {line.amount}
                    </td>
                  </tr>
                ))}
                {suggestedJournals.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="p-4 text-muted-foreground"
                    >
                      No unreconciled posted lines on this bank GL.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {canReconcile &&
          isOpen &&
          selectedStatement &&
          selectedStatement.status === "UNMATCHED" &&
          selectedJournalId ? (
            <form action={matchAction}>
              <input
                type="hidden"
                name="statementLineId"
                value={selectedStatement.id}
              />
              <input
                type="hidden"
                name="journalLineId"
                value={selectedJournalId}
              />
              <Button type="submit" disabled={matchPending}>
                {matchPending ? "Matching…" : "Match selected + lock"}
              </Button>
            </form>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select one statement line and one GL line with the same signed
              amount, then match.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

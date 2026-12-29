"use client";

import { useActionState, useMemo, useState } from "react";

import {
  closeFiscalYearAction,
  type JournalActionState,
} from "@/app/actions/journals";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { ClosingPreviewDto } from "@/lib/services/yearEndCloseService";

const initialState: JournalActionState = { ok: false };

type FiscalYearOption = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
};

type Props = {
  fiscalYears: FiscalYearOption[];
  previews: Record<string, ClosingPreviewDto>;
  canManage: boolean;
};

export function YearEndCloseWizard({
  fiscalYears,
  previews,
  canManage,
}: Props) {
  const openYears = useMemo(
    () => fiscalYears.filter((fy) => !fy.isClosed),
    [fiscalYears],
  );
  const [selectedId, setSelectedId] = useState(openYears[0]?.id ?? "");
  const [state, formAction, pending] = useActionState(
    closeFiscalYearAction,
    initialState,
  );

  const preview = selectedId ? previews[selectedId] : null;
  const selected = fiscalYears.find((fy) => fy.id === selectedId);

  if (fiscalYears.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No fiscal years yet — post a journal to create the calendar.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="fiscalYearSelect">Fiscal year</Label>
        <select
          id="fiscalYearSelect"
          className={fieldClassName}
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {fiscalYears.map((fy) => (
            <option key={fy.id} value={fy.id}>
              {fy.name} ({fy.startDate} → {fy.endDate})
              {fy.isClosed ? " · CLOSED" : ""}
            </option>
          ))}
        </select>
      </div>

      {preview ? (
        <div className="space-y-4 rounded-xl border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{preview.fiscalYearName} closing preview</h3>
            <Badge variant={preview.isClosed ? "destructive" : "secondary"}>
              {preview.isClosed ? "CLOSED" : "OPEN"}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Revenue {preview.totalRevenue} − Expenses {preview.totalExpenses} = Net
            income {preview.netIncome} →{" "}
            {preview.retainedEarningsCode ?? "Retained Earnings"}
          </p>

          <div className="grid gap-4 lg:grid-cols-2">
            <PreviewTable title="Revenue sub-heads" lines={preview.revenueLines} />
            <PreviewTable title="Expense sub-heads" lines={preview.expenseLines} />
          </div>

          {canManage && !preview.isClosed ? (
            <form action={formAction} className="space-y-3 border-t pt-4">
              <input type="hidden" name="fiscalYearId" value={preview.fiscalYearId} />
              <input type="hidden" name="expectedName" value={preview.fiscalYearName} />
              <div className="space-y-2">
                <Label htmlFor="confirmName">
                  Type <span className="font-medium">{preview.fiscalYearName}</span> to
                  confirm
                </Label>
                <input
                  id="confirmName"
                  name="confirmName"
                  required
                  className={fieldClassName}
                  placeholder={preview.fiscalYearName}
                  autoComplete="off"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Posts one closing journal on {preview.endDate}, locks all{" "}
                {preview.periodCount} periods, marks the FY closed, and opens the next
                FY calendar. Historical P&amp;L for this year remains intact (closing
                entries are excluded from P&amp;L reports).
              </p>
              <Button type="submit" disabled={pending}>
                {pending ? "Closing…" : `Close ${preview.fiscalYearName}`}
              </Button>
            </form>
          ) : null}

          {selected?.isClosed ? (
            <p className="text-sm text-muted-foreground">
              This fiscal year is closed. Periods are LOCKED; new posts into these
              dates are blocked.
            </p>
          ) : null}
        </div>
      ) : null}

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

function PreviewTable({
  title,
  lines,
}: {
  title: string;
  lines: ClosingPreviewDto["revenueLines"];
}) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-medium">{title}</h4>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">None</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th className="py-1 pr-2 font-medium">Code</th>
                <th className="py-1 pr-2 font-medium">Account</th>
                <th className="py-1 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.accountId} className="border-b last:border-0">
                  <td className="py-1 pr-2">{line.code}</td>
                  <td className="py-1 pr-2">{line.name}</td>
                  <td className="py-1 text-right tabular-nums">{line.balance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

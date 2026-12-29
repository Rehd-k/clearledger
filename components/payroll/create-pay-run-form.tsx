"use client";

import { useActionState, useMemo, useState } from "react";

import {
  createPayRunAction,
  type PayrollActionState,
} from "@/app/actions/payroll";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { EmployeeDto } from "@/lib/services/employeeService";

const initialState: PayrollActionState = { ok: false };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
}

function monthEndIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);
}

type Props = {
  employees: EmployeeDto[];
};

export function CreatePayRunForm({ employees }: Props) {
  const [state, formAction, pending] = useActionState(
    createPayRunAction,
    initialState,
  );
  const [selected, setSelected] = useState<string[]>(() =>
    employees.map((e) => e.id),
  );

  const employeeIdsJson = useMemo(() => JSON.stringify(selected), [selected]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="employeeIdsJson" value={employeeIdsJson} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="periodStart">Period start</Label>
          <input
            id="periodStart"
            name="periodStart"
            type="date"
            required
            className={fieldClassName}
            defaultValue={monthStartIso()}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="periodEnd">Period end</Label>
          <input
            id="periodEnd"
            name="periodEnd"
            type="date"
            required
            className={fieldClassName}
            defaultValue={monthEndIso()}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payDate">Pay date</Label>
          <input
            id="payDate"
            name="payDate"
            type="date"
            required
            className={fieldClassName}
            defaultValue={todayIso()}
          />
        </div>
        <div className="space-y-2 sm:col-span-3">
          <Label htmlFor="description">Description</Label>
          <input
            id="description"
            name="description"
            className={fieldClassName}
            placeholder="March 2026 payroll"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Employees</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setSelected(
                selected.length === employees.length
                  ? []
                  : employees.map((e) => e.id),
              )
            }
          >
            {selected.length === employees.length ? "Clear all" : "Select all"}
          </Button>
        </div>
        <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border p-3">
          {employees.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active employees yet.
            </p>
          ) : (
            employees.map((employee) => (
              <label
                key={employee.id}
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(employee.id)}
                  onChange={(event) => {
                    setSelected((prev) =>
                      event.target.checked
                        ? [...prev, employee.id]
                        : prev.filter((id) => id !== employee.id),
                    );
                  }}
                />
                <span>
                  {employee.employeeNumber} · {employee.fullName}
                </span>
                <span className="text-muted-foreground">
                  ({employee.basicSalary})
                </span>
              </label>
            ))
          )}
        </div>
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={pending || selected.length === 0}>
        {pending ? "Calculating…" : "Calculate pay run"}
      </Button>
    </form>
  );
}

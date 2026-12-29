"use client";

import { useActionState } from "react";

import {
  createEmployeeAction,
  type PayrollActionState,
} from "@/app/actions/payroll";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const initialState: PayrollActionState = { ok: false };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function CreateEmployeeForm() {
  const [state, formAction, pending] = useActionState(
    createEmployeeAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="employeeNumber">Employee number</Label>
          <input
            id="employeeNumber"
            name="employeeNumber"
            required
            className={fieldClassName}
            placeholder="EMP-001"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hireDate">Hire date</Label>
          <input
            id="hireDate"
            name="hireDate"
            type="date"
            required
            className={fieldClassName}
            defaultValue={todayIso()}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="firstName">First name</Label>
          <input id="firstName" name="firstName" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="lastName">Last name</Label>
          <input id="lastName" name="lastName" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <input id="email" name="email" type="email" className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="basicSalary">Monthly basic salary</Label>
          <input
            id="basicSalary"
            name="basicSalary"
            required
            className={fieldClassName}
            placeholder="0.0000"
            defaultValue="150000.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxRatePercent">Tax %</Label>
          <input
            id="taxRatePercent"
            name="taxRatePercent"
            className={fieldClassName}
            defaultValue="10.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pensionRatePercent">Employee pension %</Label>
          <input
            id="pensionRatePercent"
            name="pensionRatePercent"
            className={fieldClassName}
            defaultValue="8.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="employerPensionPercent">Employer pension %</Label>
          <input
            id="employerPensionPercent"
            name="employerPensionPercent"
            className={fieldClassName}
            defaultValue="10.0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="bankAccountHint">Bank account hint</Label>
          <input id="bankAccountHint" name="bankAccountHint" className={fieldClassName} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">Notes</Label>
          <input id="notes" name="notes" className={fieldClassName} />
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

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Add employee"}
      </Button>
    </form>
  );
}

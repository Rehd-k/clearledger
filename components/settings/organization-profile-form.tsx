"use client";

import { useActionState } from "react";

import {
  updateOrganizationProfileAction,
  type OrganizationActionState,
} from "@/app/actions/organization";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { OrganizationProfileDto } from "@/lib/services/organizationProfileService";

const initialState: OrganizationActionState = { ok: false };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function OrganizationProfileForm({
  profile,
  canEdit,
}: {
  profile: OrganizationProfileDto;
  canEdit: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    updateOrganizationProfileAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Trading name</Label>
          <input
            id="name"
            name="name"
            required
            defaultValue={profile.name}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="legalName">Legal name</Label>
          <input
            id="legalName"
            name="legalName"
            defaultValue={profile.legalName ?? ""}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxRegistrationNo">Tax identification number</Label>
          <input
            id="taxRegistrationNo"
            name="taxRegistrationNo"
            defaultValue={profile.taxRegistrationNo ?? ""}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="countryOfIncorporation">Country of incorporation</Label>
          <input
            id="countryOfIncorporation"
            name="countryOfIncorporation"
            required
            defaultValue={profile.countryOfIncorporation}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="address">Registered office / principal place of business</Label>
          <input
            id="address"
            name="address"
            defaultValue={profile.address ?? ""}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="natureOfOperations">Nature of operations</Label>
          <input
            id="natureOfOperations"
            name="natureOfOperations"
            defaultValue={profile.natureOfOperations ?? ""}
            disabled={!canEdit}
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fiscalYearStartMonth">Fiscal year start month</Label>
          <select
            id="fiscalYearStartMonth"
            name="fiscalYearStartMonth"
            defaultValue={String(profile.fiscalYearStartMonth)}
            disabled={!canEdit || !profile.canChangeFiscalYearStart}
            className={fieldClassName}
          >
            {MONTHS.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
          {!profile.canChangeFiscalYearStart ? (
            <p className="text-xs text-muted-foreground">
              Locked after the first posted journal. Presentation currency is{" "}
              {profile.baseCurrency}.
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label>Reporting framework</Label>
          <input
            readOnly
            value="IFRS for SMEs (FRCN)"
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="goingConcernNote">Going concern</Label>
          <textarea
            id="goingConcernNote"
            name="goingConcernNote"
            rows={3}
            defaultValue={profile.goingConcernNote ?? ""}
            disabled={!canEdit}
            className={`${fieldClassName} h-auto py-2`}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="accountingPolicies">Accounting policies</Label>
          <textarea
            id="accountingPolicies"
            name="accountingPolicies"
            rows={10}
            defaultValue={profile.accountingPolicies ?? ""}
            disabled={!canEdit}
            className={`${fieldClassName} h-auto py-2`}
          />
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

      {canEdit ? (
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save organisation profile"}
        </Button>
      ) : null}
    </form>
  );
}

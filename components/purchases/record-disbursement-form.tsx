"use client";

import { useActionState, useMemo, useState } from "react";

import {
  recordDisbursementAction,
  type ArApActionState,
} from "@/app/actions/ar-ap";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";
import type { ContactDto } from "@/lib/services/contactService";
import type { VendorBillDto } from "@/lib/services/vendorBillService";

const initialState: ArApActionState = { ok: false };

type Props = {
  vendors: ContactDto[];
  openBills: VendorBillDto[];
  bankAccounts: AccountOption[];
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function RecordDisbursementForm({
  vendors,
  openBills,
  bankAccounts,
}: Props) {
  const [state, formAction, pending] = useActionState(
    recordDisbursementAction,
    initialState,
  );
  const [contactId, setContactId] = useState("");
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  const bills = useMemo(
    () => openBills.filter((bill) => bill.contactId === contactId),
    [openBills, contactId],
  );

  const allocationsJson = JSON.stringify(
    Object.entries(allocations)
      .filter(([, amount]) => amount && Number(amount) > 0)
      .map(([vendorBillId, amount]) => ({ vendorBillId, amount })),
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="allocationsJson" value={allocationsJson} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactId">Vendor</Label>
          <select
            id="contactId"
            name="contactId"
            required
            className={fieldClassName}
            value={contactId}
            onChange={(event) => {
              setContactId(event.target.value);
              setAllocations({});
            }}
          >
            <option value="" disabled>
              Select vendor…
            </option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.code} · {v.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentDate">Payment date</Label>
          <input
            id="paymentDate"
            name="paymentDate"
            type="date"
            required
            className={fieldClassName}
            defaultValue={todayIso()}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="bankAccountId">Bank / cash account</Label>
          <select
            id="bankAccountId"
            name="bankAccountId"
            required
            className={fieldClassName}
            defaultValue={bankAccounts[0]?.id ?? ""}
          >
            {bankAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reference">Reference</Label>
          <input id="reference" name="reference" className={fieldClassName} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Allocate to open bills</Label>
        {bills.length ? (
          <div className="space-y-2">
            {bills.map((bill) => (
              <div
                key={bill.id}
                className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm"
              >
                <span>
                  {bill.billNumber} · due {bill.dueDate} · balance {bill.balanceDue}
                </span>
                <input
                  className={fieldClassName}
                  placeholder="Amount"
                  value={allocations[bill.id] ?? ""}
                  onChange={(event) =>
                    setAllocations((prev) => ({
                      ...prev,
                      [bill.id]: event.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {contactId
              ? "No open bills for this vendor."
              : "Select a vendor to allocate."}
          </p>
        )}
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={pending || !bankAccounts.length}>
        {pending ? "Recording…" : "Record payment"}
      </Button>
    </form>
  );
}

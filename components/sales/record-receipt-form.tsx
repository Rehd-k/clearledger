"use client";

import { useActionState, useMemo, useState } from "react";

import { recordReceiptAction, type ArApActionState } from "@/app/actions/ar-ap";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";
import type { ContactDto } from "@/lib/services/contactService";
import type { InvoiceDto } from "@/lib/services/invoiceService";

const initialState: ArApActionState = { ok: false };

type Props = {
  customers: ContactDto[];
  openInvoices: InvoiceDto[];
  bankAccounts: AccountOption[];
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function RecordReceiptForm({
  customers,
  openInvoices,
  bankAccounts,
}: Props) {
  const [state, formAction, pending] = useActionState(recordReceiptAction, initialState);
  const [contactId, setContactId] = useState("");
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  const invoices = useMemo(
    () => openInvoices.filter((invoice) => invoice.contactId === contactId),
    [openInvoices, contactId],
  );

  const allocationsJson = JSON.stringify(
    Object.entries(allocations)
      .filter(([, amount]) => amount && Number(amount) > 0)
      .map(([invoiceId, amount]) => ({ invoiceId, amount })),
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="allocationsJson" value={allocationsJson} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactId">Customer</Label>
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
              Select customer…
            </option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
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
        <Label>Allocate to open invoices</Label>
        <p className="text-xs text-muted-foreground">
          Enter the AR amount settled. If the invoice has WHT, cash received is
          the allocation minus the proportional withholding tax.
        </p>
        {invoices.length ? (
          <div className="space-y-2">
            {invoices.map((invoice) => (
              <div
                key={invoice.id}
                className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm"
              >
                <span>
                  {invoice.invoiceNumber} · due {invoice.dueDate} · balance{" "}
                  {invoice.balanceDue}
                </span>
                <input
                  className={fieldClassName}
                  placeholder="Amount"
                  value={allocations[invoice.id] ?? ""}
                  onChange={(event) =>
                    setAllocations((prev) => ({
                      ...prev,
                      [invoice.id]: event.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {contactId
              ? "No open invoices for this customer."
              : "Select a customer to allocate."}
          </p>
        )}
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">
          {state.message}{" "}
          {state.documentId ? (
            <a
              className="underline"
              href={`/api/pdf/receipt/${state.documentId}`}
              target="_blank"
              rel="noreferrer"
            >
              Download receipt PDF
            </a>
          ) : null}
        </p>
      ) : null}

      <Button type="submit" disabled={pending || !bankAccounts.length}>
        {pending ? "Recording…" : "Record receipt"}
      </Button>
    </form>
  );
}

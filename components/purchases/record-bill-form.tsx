"use client";

import { useActionState, useMemo, useState } from "react";

import { recordVendorBillAction, type ArApActionState } from "@/app/actions/ar-ap";
import { fieldClassName } from "@/components/master-data/field-styles";
import { ExpenseAttachmentField } from "@/components/purchases/expense-attachment-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { AccountOption } from "@/lib/services/accountOptions";
import type { CatalogItemDto } from "@/lib/services/catalogItemService";
import type { ContactDto } from "@/lib/services/contactService";
import type { TaxRateDto } from "@/lib/services/taxRateService";

const initialState: ArApActionState = { ok: false };

type LineState = {
  description: string;
  catalogItemId: string;
  quantity: string;
  unitPrice: string;
  taxRateId: string;
  glAccountId: string;
};

type Props = {
  vendors: ContactDto[];
  catalogItems: CatalogItemDto[];
  expenseAccounts: AccountOption[];
  taxRates: TaxRateDto[];
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function RecordBillForm({
  vendors,
  catalogItems,
  expenseAccounts,
  taxRates,
}: Props) {
  const [state, formAction, pending] = useActionState(
    recordVendorBillAction,
    initialState,
  );
  const [lines, setLines] = useState<LineState[]>([
    {
      description: "",
      catalogItemId: "",
      quantity: "1.0000",
      unitPrice: "0.0000",
      taxRateId: "",
      glAccountId: expenseAccounts[0]?.id ?? "",
    },
  ]);

  const taxById = useMemo(
    () => new Map(taxRates.map((rate) => [rate.id, rate])),
    [taxRates],
  );
  const catalogById = useMemo(
    () => new Map(catalogItems.map((item) => [item.id, item])),
    [catalogItems],
  );

  const linesJson = JSON.stringify(
    lines.map((line) => ({
      description: line.description,
      catalogItemId: line.catalogItemId || null,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRateId: line.taxRateId || null,
      taxPercent: line.taxRateId
        ? taxById.get(line.taxRateId)?.ratePercent
        : "0",
      glAccountId: line.glAccountId,
    })),
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="linesJson" value={linesJson} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactId">Vendor</Label>
          <select id="contactId" name="contactId" required className={fieldClassName} defaultValue="">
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
          <Label htmlFor="billDate">Bill date</Label>
          <input
            id="billDate"
            name="billDate"
            type="date"
            required
            className={fieldClassName}
            defaultValue={todayIso()}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">Notes</Label>
          <textarea
            id="notes"
            name="notes"
            rows={2}
            className={fieldClassName}
            placeholder="Optional bill notes"
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="whtTaxRateId">WHT deducted from vendor</Label>
          <select
            id="whtTaxRateId"
            name="whtTaxRateId"
            className={fieldClassName}
            defaultValue=""
          >
            <option value="">No WHT</option>
            {taxRates
              .filter((rate) => rate.isActive && rate.taxType === "WHT")
              .map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.code} ({rate.ratePercent}%)
                </option>
              ))}
          </select>
          <p className="text-xs text-muted-foreground">
            VAT increases the bill. WHT reduces the amount payable and credits
            WHT Payable.
          </p>
        </div>
      </div>

      <ExpenseAttachmentField />

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Lines</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setLines((prev) => [
                ...prev,
                {
                  description: "",
                  catalogItemId: "",
                  quantity: "1.0000",
                  unitPrice: "0.0000",
                  taxRateId: "",
                  glAccountId: expenseAccounts[0]?.id ?? "",
                },
              ])
            }
          >
            Add line
          </Button>
        </div>
        {lines.map((line, index) => (
          <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-6">
            <select
              className={fieldClassName}
              value={line.catalogItemId}
              onChange={(event) => {
                const item = catalogById.get(event.target.value);
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index
                      ? {
                          ...row,
                          catalogItemId: event.target.value,
                          description: item?.name ?? row.description,
                          unitPrice: item?.unitPrice ?? row.unitPrice,
                          glAccountId: item?.expenseAccountId ?? row.glAccountId,
                          taxRateId: item?.defaultTaxRateId ?? row.taxRateId,
                        }
                      : row,
                  ),
                );
              }}
            >
              <option value="">Catalog…</option>
              {catalogItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku} · {item.name}
                </option>
              ))}
            </select>
            <input
              className={`${fieldClassName} sm:col-span-2`}
              placeholder="Description"
              value={line.description}
              onChange={(event) =>
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index ? { ...row, description: event.target.value } : row,
                  ),
                )
              }
              required
            />
            <input
              className={fieldClassName}
              value={line.quantity}
              onChange={(event) =>
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index ? { ...row, quantity: event.target.value } : row,
                  ),
                )
              }
            />
            <input
              className={fieldClassName}
              value={line.unitPrice}
              onChange={(event) =>
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index ? { ...row, unitPrice: event.target.value } : row,
                  ),
                )
              }
            />
            <select
              className={fieldClassName}
              value={line.taxRateId}
              onChange={(event) =>
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index ? { ...row, taxRateId: event.target.value } : row,
                  ),
                )
              }
            >
              <option value="">No tax</option>
              {taxRates
                .filter((rate) => rate.isActive)
                .map((rate) => (
                  <option key={rate.id} value={rate.id}>
                    {rate.code} · {rate.taxType} ({rate.ratePercent}%)
                  </option>
                ))}
            </select>
            <select
              className={`${fieldClassName} sm:col-span-6`}
              value={line.glAccountId}
              onChange={(event) =>
                setLines((prev) =>
                  prev.map((row, i) =>
                    i === index ? { ...row, glAccountId: event.target.value } : row,
                  ),
                )
              }
              required
            >
              {expenseAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} · {account.name}
                </option>
              ))}
            </select>
          </div>
        ))}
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
              href={`/api/pdf/bill/${state.documentId}`}
              target="_blank"
              rel="noreferrer"
            >
              Download PDF
            </a>
          ) : null}
        </p>
      ) : null}

      <Button type="submit" disabled={pending || !expenseAccounts.length}>
        {pending ? "Saving…" : "Record bill"}
      </Button>
    </form>
  );
}

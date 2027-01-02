import type { TaxType } from "@/lib/generated/prisma/enums";
import { Decimal, formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type ComputedLine = {
  description: string;
  catalogItemId: string | null;
  quantity: Decimal;
  unitPrice: Decimal;
  taxRateId: string | null;
  taxType: TaxType | null;
  taxPercent: Decimal;
  taxAmount: Decimal;
  vatAmount: Decimal;
  whtAmount: Decimal;
  lineSubtotal: Decimal;
  lineTotal: Decimal;
  glAccountId: string;
  taxGlAccountId: string | null;
};

export type LineDraft = {
  description: string;
  catalogItemId?: string | null;
  quantity: string;
  unitPrice: string;
  taxRateId?: string | null;
  taxPercent?: string;
  taxType?: TaxType | null;
  glAccountId: string;
  taxGlAccountId?: string | null;
};

export function computeDocumentLines(
  drafts: LineDraft[],
  kind: "SALE" | "PURCHASE" = "SALE",
) {
  if (!drafts.length) {
    throw new Error("NO_LINES");
  }

  const lines: ComputedLine[] = drafts.map((draft) => {
    const quantity = money(draft.quantity);
    const unitPrice = money(draft.unitPrice);
    if (quantity.isNeg() || quantity.isZero()) {
      throw new Error("INVALID_QUANTITY");
    }
    if (unitPrice.isNeg()) {
      throw new Error("INVALID_UNIT_PRICE");
    }
    const lineSubtotal = quantity.times(unitPrice).toDecimalPlaces(4);
    const taxPercent = money(draft.taxPercent ?? 0);
    if (taxPercent.isNeg()) {
      throw new Error("INVALID_TAX");
    }
    const taxType = draft.taxType ?? (taxPercent.isZero() ? null : "VAT");
    const taxAmount = lineSubtotal.times(taxPercent).div(100).toDecimalPlaces(4);
    const vatAmount = taxType === "WHT" ? money(0) : taxAmount;
    const whtAmount = taxType === "WHT" ? taxAmount : money(0);
    const lineTotal =
      kind === "PURCHASE"
        ? lineSubtotal.plus(vatAmount).minus(whtAmount)
        : lineSubtotal.plus(vatAmount);
    return {
      description: draft.description.trim(),
      catalogItemId: draft.catalogItemId || null,
      quantity,
      unitPrice,
      taxRateId: draft.taxRateId || null,
      taxType,
      taxPercent,
      taxAmount,
      vatAmount,
      whtAmount,
      lineSubtotal,
      lineTotal,
      glAccountId: draft.glAccountId,
      taxGlAccountId: draft.taxGlAccountId || null,
    };
  });

  const subtotal = sumMoney(lines.map((l) => l.lineSubtotal));
  const vatTotal = sumMoney(lines.map((l) => l.vatAmount));
  const whtTotal = sumMoney(lines.map((l) => l.whtAmount));
  const taxTotal = vatTotal;
  const total =
    kind === "PURCHASE"
      ? subtotal.plus(vatTotal).minus(whtTotal)
      : subtotal.plus(vatTotal);

  if (total.isNeg()) {
    throw new Error("INVALID_TAX");
  }

  return {
    lines,
    subtotal,
    vatTotal,
    whtTotal,
    taxTotal,
    total,
    totals: {
      subtotal: formatMoney(subtotal, 4),
      taxTotal: formatMoney(taxTotal, 4),
      whtTotal: formatMoney(whtTotal, 4),
      total: formatMoney(total, 4),
    },
  };
}

export function documentStatusFromBalances(total: Decimal, amountPaid: Decimal) {
  if (amountPaid.lessThanOrEqualTo(0)) return "ISSUED" as const;
  if (amountPaid.greaterThanOrEqualTo(total)) return "PAID" as const;
  return "PARTIAL" as const;
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days),
  );
}

export function toDateOnly(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  computeDocumentLines,
  type LineDraft,
} from "@/lib/services/arApMath";
import { formatMoney, money } from "@/lib/utils/decimal";

type DbClient = Prisma.TransactionClient | typeof prisma;

export async function resolveLineTaxDrafts(
  organizationId: string,
  drafts: LineDraft[],
  tx: DbClient = prisma,
): Promise<LineDraft[]> {
  const ids = [
    ...new Set(
      drafts.map((line) => line.taxRateId).filter((id): id is string => Boolean(id)),
    ),
  ];
  if (!ids.length) return drafts;

  const rates = await tx.taxRate.findMany({
    where: { organizationId, id: { in: ids }, isActive: true },
  });
  const byId = new Map(rates.map((rate) => [rate.id, rate]));

  return drafts.map((draft) => {
    if (!draft.taxRateId) return draft;
    const rate = byId.get(draft.taxRateId);
    if (!rate) {
      throw new Error("TAX_RATE_NOT_FOUND");
    }
    return {
      ...draft,
      taxPercent: rate.ratePercent.toString(),
      taxType: rate.taxType,
    };
  });
}

type ComputedDocument = ReturnType<typeof computeDocumentLines>;

/**
 * Apply a document-level WHT rate on the subtotal so a VAT document can also
 * show withholding. WHT is not added to the sales invoice total.
 */
export async function applyDocumentWht(
  computed: ComputedDocument,
  organizationId: string,
  whtTaxRateId: string | null | undefined,
  kind: "SALE" | "PURCHASE",
  tx: DbClient = prisma,
): Promise<ComputedDocument> {
  if (!whtTaxRateId) return computed;

  const rate = await tx.taxRate.findFirst({
    where: { id: whtTaxRateId, organizationId, isActive: true },
  });
  if (!rate) {
    throw new Error("TAX_RATE_NOT_FOUND");
  }
  if (rate.taxType !== "WHT") {
    throw new Error("WHT_RATE_INVALID");
  }

  const extra = computed.subtotal
    .times(money(rate.ratePercent.toString()))
    .div(100)
    .toDecimalPlaces(4);
  const whtTotal = computed.whtTotal.plus(extra);
  const total =
    kind === "PURCHASE" ? computed.total.minus(extra) : computed.total;
  if (total.isNeg()) {
    throw new Error("INVALID_TAX");
  }

  return {
    ...computed,
    whtTotal,
    total,
    totals: {
      ...computed.totals,
      whtTotal: formatMoney(whtTotal, 4),
      total: formatMoney(total, 4),
    },
  };
}

import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { INTERACTIVE_TX } from "@/lib/db/tx";
import type { ArDocumentStatus } from "@/lib/generated/prisma/enums";
import {
  documentStatusFromBalances,
  toDateOnly,
  toDateOnlyIso,
} from "@/lib/services/arApMath";
import { auditService } from "@/lib/services/auditService";
import { allocateDocumentNumber } from "@/lib/services/documentSequenceService";
import {
  createAndPost,
  type JournalLineInput,
} from "@/lib/services/journalService";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type CreditNoteDto = {
  id: string;
  creditNoteNumber: string;
  contactId: string;
  contactCode: string;
  contactName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  issueDate: string;
  status: ArDocumentStatus;
  currency: string;
  subtotal: string;
  taxTotal: string;
  whtTotal: string;
  total: string;
  journalEntryId: string | null;
  journalEntryNumber: string | null;
  reason: string | null;
};

export type IssueCreditNoteInput = {
  invoiceId: string;
  issueDate: Date;
  reason?: string | null;
  /** Optional partial amount; defaults to remaining balanceDue. */
  amount?: string;
  idempotencyKey?: string | null;
};

const include = {
  contact: { select: { code: true, name: true } },
  invoice: { select: { invoiceNumber: true } },
  journalEntry: { select: { entryNumber: true } },
} as const;

function mapCn(row: {
  id: string;
  creditNoteNumber: string;
  contactId: string;
  invoiceId: string | null;
  issueDate: Date;
  status: ArDocumentStatus;
  currency: string;
  subtotal: { toString(): string };
  taxTotal: { toString(): string };
  whtTotal: { toString(): string };
  total: { toString(): string };
  journalEntryId: string | null;
  reason: string | null;
  contact: { code: string; name: string };
  invoice: { invoiceNumber: string } | null;
  journalEntry: { entryNumber: string } | null;
}): CreditNoteDto {
  return {
    id: row.id,
    creditNoteNumber: row.creditNoteNumber,
    contactId: row.contactId,
    contactCode: row.contact.code,
    contactName: row.contact.name,
    invoiceId: row.invoiceId,
    invoiceNumber: row.invoice?.invoiceNumber ?? null,
    issueDate: toDateOnlyIso(row.issueDate),
    status: row.status,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal.toString(), 4),
    taxTotal: formatMoney(row.taxTotal.toString(), 4),
    whtTotal: formatMoney(row.whtTotal.toString(), 4),
    total: formatMoney(row.total.toString(), 4),
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    reason: row.reason,
  };
}

export async function listCreditNotes(organizationId: string): Promise<CreditNoteDto[]> {
  const rows = await prisma.creditNote.findMany({
    where: { organizationId },
    include,
    orderBy: [{ issueDate: "desc" }, { creditNoteNumber: "desc" }],
  });
  return rows.map(mapCn);
}

export async function getCreditNote(
  organizationId: string,
  creditNoteId: string,
): Promise<CreditNoteDto | null> {
  const row = await prisma.creditNote.findFirst({
    where: { id: creditNoteId, organizationId },
    include,
  });
  return row ? mapCn(row) : null;
}

/**
 * Issue a credit note against an open invoice.
 * Reverses revenue/tax proportionally and reduces customer AR balance.
 */
export async function issueCreditNote(ctx: ServiceContext, input: IssueCreditNoteInput) {
  const issueDate = toDateOnly(input.issueDate);

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: {
        id: input.invoiceId,
        organizationId: ctx.organizationId,
        status: { in: ["ISSUED", "PARTIAL"] },
      },
      include: {
        contact: true,
        lines: { include: { taxRate: true } },
      },
    });
    if (!invoice) {
      throw new Error("INVOICE_NOT_FOUND");
    }

    const balanceDue = money(invoice.balanceDue.toString());
    const creditTotal = input.amount ? money(input.amount) : balanceDue;
    if (creditTotal.isNeg() || creditTotal.isZero()) {
      throw new Error("INVALID_AMOUNT");
    }
    if (creditTotal.greaterThan(balanceDue)) {
      throw new Error("CREDIT_EXCEEDS_BALANCE");
    }

    const invoiceTotal = money(invoice.total.toString());
    const ratio = creditTotal.div(invoiceTotal);
    const creditSubtotal = money(invoice.subtotal.toString()).times(ratio).toDecimalPlaces(4);
    const invoiceVat = money(invoice.taxTotal.toString());
    const creditTax = invoiceVat.times(ratio).toDecimalPlaces(4);
    const creditWht = money(invoice.whtTotal.toString())
      .times(ratio)
      .toDecimalPlaces(4);

    const creditNoteNumber = await allocateDocumentNumber(
      ctx.organizationId,
      issueDate,
      "CREDIT_NOTE",
      tx,
    );

    // Reverse: Dr Revenue + Dr Tax Payable / Cr AR  (proportional by line)
    const jeLines: JournalLineInput[] = [];
    const revenueByAccount = new Map<string, ReturnType<typeof money>>();
    const taxByAccount = new Map<string, ReturnType<typeof money>>();

    for (const line of invoice.lines) {
      const lineShare = money(line.lineSubtotal.toString()).times(ratio).toDecimalPlaces(4);
      revenueByAccount.set(
        line.incomeAccountId,
        (revenueByAccount.get(line.incomeAccountId) ?? money(0)).plus(lineShare),
      );
      const lineTaxShare = money(line.taxAmount.toString()).times(ratio).toDecimalPlaces(4);
      if (!lineTaxShare.isZero() && line.taxRate?.taxType !== "WHT") {
        const taxAccountId = line.taxRate?.payableAccountId;
        if (!taxAccountId) {
          throw new Error("TAX_PAYABLE_MISSING");
        }
        taxByAccount.set(
          taxAccountId,
          (taxByAccount.get(taxAccountId) ?? money(0)).plus(lineTaxShare),
        );
      }
    }

    // Adjust rounding so revenue+tax = creditTotal
    const revenueSum = sumMoney([...revenueByAccount.values()]);
    const taxSum = sumMoney([...taxByAccount.values()]);
    const drift = creditTotal.minus(revenueSum.plus(taxSum));
    if (!drift.isZero() && revenueByAccount.size) {
      const firstKey = [...revenueByAccount.keys()][0]!;
      revenueByAccount.set(firstKey, revenueByAccount.get(firstKey)!.plus(drift));
    }

    for (const [accountId, amount] of revenueByAccount) {
      if (amount.isZero()) continue;
      jeLines.push({
        accountId,
        description: `Credit note ${creditNoteNumber}`,
        baseDebit: amount,
        baseCredit: 0,
      });
    }
    for (const [accountId, amount] of taxByAccount) {
      if (amount.isZero()) continue;
      jeLines.push({
        accountId,
        description: `Credit note ${creditNoteNumber} tax`,
        baseDebit: amount,
        baseCredit: 0,
      });
    }
    jeLines.push({
      accountId: invoice.arAccountId,
      description: `Credit note ${creditNoteNumber}`,
      baseDebit: 0,
      baseCredit: creditTotal,
    });

    const journal = await createAndPost(ctx, {
      entryDate: issueDate,
      description: `Credit note ${creditNoteNumber} — ${invoice.contact.name}`,
      lines: jeLines,
      idempotencyKey: input.idempotencyKey
        ? `cn:${input.idempotencyKey}`
        : `cn:${creditNoteNumber}`,
      allowControlAccountIds: [invoice.arAccountId],
      tx,
    });

    const newPaid = money(invoice.amountPaid.toString()).plus(creditTotal);
    const newBalance = money(invoice.total.toString()).minus(newPaid);
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        amountPaid: newPaid.toFixed(4),
        balanceDue: newBalance.toFixed(4),
        status: documentStatusFromBalances(money(invoice.total.toString()), newPaid),
      },
    });

    const created = await tx.creditNote.create({
      data: {
        organizationId: ctx.organizationId,
        contactId: invoice.contactId,
        invoiceId: invoice.id,
        creditNoteNumber,
        issueDate,
        status: "ISSUED",
        currency: invoice.currency,
        subtotal: creditSubtotal.toFixed(4),
        taxTotal: creditTax.toFixed(4),
        whtTotal: creditWht.toFixed(4),
        total: creditTotal.toFixed(4),
        arAccountId: invoice.arAccountId,
        journalEntryId: journal.id,
        reason: input.reason?.trim() || null,
      },
      include,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "creditNote.issue",
        entityType: "CreditNote",
        entityId: created.id,
        afterState: {
          creditNoteNumber: created.creditNoteNumber,
          invoiceId: invoice.id,
          total: created.total.toString(),
          journalEntryId: journal.id,
        },
      },
      tx,
    );

    return mapCn(created);
  }, INTERACTIVE_TX);
}

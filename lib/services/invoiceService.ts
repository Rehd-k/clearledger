import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { INTERACTIVE_TX } from "@/lib/db/tx";
import type { ArDocumentStatus } from "@/lib/generated/prisma/enums";
import {
  addDaysUtc,
  computeDocumentLines,
  toDateOnly,
  toDateOnlyIso,
  type LineDraft,
} from "@/lib/services/arApMath";
import { auditService } from "@/lib/services/auditService";
import { allocateDocumentNumber } from "@/lib/services/documentSequenceService";
import {
  applyDocumentWht,
  resolveLineTaxDrafts,
} from "@/lib/services/taxDrafts";
import {
  createAndPost,
  type JournalLineInput,
} from "@/lib/services/journalService";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type InvoiceLineDto = {
  id: string;
  lineNumber: number;
  description: string;
  quantity: string;
  unitPrice: string;
  taxPercent: string;
  taxAmount: string;
  lineSubtotal: string;
  lineTotal: string;
  incomeAccountId: string;
  catalogItemId: string | null;
  taxRateId: string | null;
};

export type InvoiceDto = {
  id: string;
  invoiceNumber: string;
  contactId: string;
  contactCode: string;
  contactName: string;
  issueDate: string;
  dueDate: string;
  status: ArDocumentStatus;
  currency: string;
  subtotal: string;
  taxTotal: string;
  whtTotal: string;
  total: string;
  amountPaid: string;
  balanceDue: string;
  arAccountId: string;
  journalEntryId: string | null;
  journalEntryNumber: string | null;
  notes: string | null;
  daysOutstanding: number;
  lines: InvoiceLineDto[];
};

export type IssueInvoiceInput = {
  contactId: string;
  issueDate: Date;
  dueDate?: Date;
  notes?: string | null;
  lines: LineDraft[];
  whtTaxRateId?: string | null;
  idempotencyKey?: string | null;
};

function mapInvoice(row: {
  id: string;
  invoiceNumber: string;
  contactId: string;
  issueDate: Date;
  dueDate: Date;
  status: ArDocumentStatus;
  currency: string;
  subtotal: { toString(): string };
  taxTotal: { toString(): string };
  whtTotal: { toString(): string };
  total: { toString(): string };
  amountPaid: { toString(): string };
  balanceDue: { toString(): string };
  arAccountId: string;
  journalEntryId: string | null;
  notes: string | null;
  contact: { code: string; name: string };
  journalEntry: { entryNumber: string } | null;
  lines: Array<{
    id: string;
    lineNumber: number;
    description: string;
    quantity: { toString(): string };
    unitPrice: { toString(): string };
    taxPercent: { toString(): string };
    taxAmount: { toString(): string };
    lineSubtotal: { toString(): string };
    lineTotal: { toString(): string };
    incomeAccountId: string;
    catalogItemId: string | null;
    taxRateId: string | null;
  }>;
}): InvoiceDto {
  const today = toDateOnly(new Date());
  const due = toDateOnly(row.dueDate);
  const ms = today.getTime() - due.getTime();
  const daysOutstanding = Math.max(0, Math.floor(ms / 86_400_000));

  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    contactId: row.contactId,
    contactCode: row.contact.code,
    contactName: row.contact.name,
    issueDate: toDateOnlyIso(row.issueDate),
    dueDate: toDateOnlyIso(row.dueDate),
    status: row.status,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal.toString(), 4),
    taxTotal: formatMoney(row.taxTotal.toString(), 4),
    whtTotal: formatMoney(row.whtTotal.toString(), 4),
    total: formatMoney(row.total.toString(), 4),
    amountPaid: formatMoney(row.amountPaid.toString(), 4),
    balanceDue: formatMoney(row.balanceDue.toString(), 4),
    arAccountId: row.arAccountId,
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    notes: row.notes,
    daysOutstanding,
    lines: row.lines
      .slice()
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((line) => ({
        id: line.id,
        lineNumber: line.lineNumber,
        description: line.description,
        quantity: formatMoney(line.quantity.toString(), 4),
        unitPrice: formatMoney(line.unitPrice.toString(), 4),
        taxPercent: formatMoney(line.taxPercent.toString(), 4),
        taxAmount: formatMoney(line.taxAmount.toString(), 4),
        lineSubtotal: formatMoney(line.lineSubtotal.toString(), 4),
        lineTotal: formatMoney(line.lineTotal.toString(), 4),
        incomeAccountId: line.incomeAccountId,
        catalogItemId: line.catalogItemId,
        taxRateId: line.taxRateId,
      })),
  };
}

const invoiceInclude = {
  contact: { select: { code: true, name: true } },
  journalEntry: { select: { entryNumber: true } },
  lines: true,
} as const;

export async function listInvoices(
  organizationId: string,
  opts?: { from?: Date; to?: Date },
): Promise<InvoiceDto[]> {
  const rows = await prisma.invoice.findMany({
    where: {
      organizationId,
      ...(opts?.from || opts?.to
        ? {
            issueDate: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: invoiceInclude,
    orderBy: [{ issueDate: "desc" }, { invoiceNumber: "desc" }],
  });
  return rows.map(mapInvoice);
}

export async function getInvoice(
  organizationId: string,
  invoiceId: string,
): Promise<InvoiceDto | null> {
  const row = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId },
    include: invoiceInclude,
  });
  return row ? mapInvoice(row) : null;
}

export async function listArAging(organizationId: string): Promise<InvoiceDto[]> {
  const rows = await prisma.invoice.findMany({
    where: {
      organizationId,
      status: { in: ["ISSUED", "PARTIAL"] },
    },
    include: invoiceInclude,
    orderBy: [{ dueDate: "asc" }],
  });
  return rows.map(mapInvoice);
}

export async function issueInvoice(ctx: ServiceContext, input: IssueInvoiceInput) {
  const issueDate = toDateOnly(input.issueDate);

  return prisma.$transaction(async (tx) => {
    const resolvedLines = await resolveLineTaxDrafts(
      ctx.organizationId,
      input.lines,
      tx,
    );
    const computed = await applyDocumentWht(
      computeDocumentLines(resolvedLines, "SALE"),
      ctx.organizationId,
      input.whtTaxRateId,
      "SALE",
      tx,
    );
    const contact = await tx.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: ctx.organizationId,
        isActive: true,
        contactType: { in: ["CUSTOMER", "BOTH"] },
      },
    });
    if (!contact) {
      throw new Error("CONTACT_NOT_FOUND");
    }

    const arAccountId =
      contact.defaultArAccountId ??
      (
        await tx.account.findUnique({
          where: {
            organizationId_code: {
              organizationId: ctx.organizationId,
              code: "1200",
            },
          },
          select: { id: true },
        })
      )?.id;
    if (!arAccountId) {
      throw new Error("AR_ACCOUNT_MISSING");
    }

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

    // Resolve tax payable accounts for journal lines
    const taxRateIds = [
      ...new Set(
        computed.lines.map((l) => l.taxRateId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const taxRates = taxRateIds.length
      ? await tx.taxRate.findMany({
          where: { organizationId: ctx.organizationId, id: { in: taxRateIds } },
        })
      : [];
    const taxById = new Map(taxRates.map((r) => [r.id, r]));

    const incomeIds = [...new Set(computed.lines.map((l) => l.glAccountId))];
    const incomeAccounts = await tx.account.findMany({
      where: {
        organizationId: ctx.organizationId,
        id: { in: incomeIds },
        category: "REVENUE",
        allowDirectPosting: true,
      },
    });
    if (incomeAccounts.length !== incomeIds.length) {
      throw new Error("INCOME_ACCOUNT_INVALID");
    }

    const dueDate = input.dueDate
      ? toDateOnly(input.dueDate)
      : addDaysUtc(issueDate, contact.paymentTermsDays);

    const invoiceNumber = await allocateDocumentNumber(
      ctx.organizationId,
      issueDate,
      "INVOICE",
      tx,
    );

    // Build JE: Dr AR / Cr Revenue (per line) / Cr Tax Payable (aggregated)
    const jeLines: JournalLineInput[] = [
      {
        accountId: arAccountId,
        description: `Invoice ${invoiceNumber}`,
        baseDebit: computed.total,
        baseCredit: 0,
      },
    ];

    const revenueByAccount = new Map<string, ReturnType<typeof money>>();
    const taxByAccount = new Map<string, ReturnType<typeof money>>();

    for (const line of computed.lines) {
      revenueByAccount.set(
        line.glAccountId,
        (revenueByAccount.get(line.glAccountId) ?? money(0)).plus(line.lineSubtotal),
      );
      if (!line.vatAmount.isZero()) {
        const rate = line.taxRateId ? taxById.get(line.taxRateId) : null;
        const taxAccountId = rate?.payableAccountId;
        if (!taxAccountId) {
          throw new Error("TAX_PAYABLE_MISSING");
        }
        taxByAccount.set(
          taxAccountId,
          (taxByAccount.get(taxAccountId) ?? money(0)).plus(line.vatAmount),
        );
      }
    }

    for (const [accountId, amount] of revenueByAccount) {
      jeLines.push({
        accountId,
        description: `Invoice ${invoiceNumber} revenue`,
        baseDebit: 0,
        baseCredit: amount,
      });
    }
    for (const [accountId, amount] of taxByAccount) {
      jeLines.push({
        accountId,
        description: `Invoice ${invoiceNumber} tax`,
        baseDebit: 0,
        baseCredit: amount,
      });
    }

    const journal = await createAndPost(ctx, {
      entryDate: issueDate,
      description: `Issue invoice ${invoiceNumber} — ${contact.name}`,
      lines: jeLines,
      idempotencyKey: input.idempotencyKey
        ? `invoice:${input.idempotencyKey}`
        : `invoice:${invoiceNumber}`,
      allowControlAccountIds: [arAccountId],
      tx,
    });

    const created = await tx.invoice.create({
      data: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        invoiceNumber,
        issueDate,
        dueDate,
        status: "ISSUED",
        currency: org.baseCurrency,
        subtotal: computed.subtotal.toFixed(4),
        taxTotal: computed.taxTotal.toFixed(4),
        whtTotal: computed.whtTotal.toFixed(4),
        total: computed.total.toFixed(4),
        amountPaid: "0.0000",
        balanceDue: computed.total.toFixed(4),
        arAccountId,
        journalEntryId: journal.id,
        notes: input.notes?.trim() || null,
        lines: {
          create: computed.lines.map((line, index) => ({
            organizationId: ctx.organizationId,
            lineNumber: index + 1,
            catalogItemId: line.catalogItemId,
            description: line.description,
            quantity: line.quantity.toFixed(4),
            unitPrice: line.unitPrice.toFixed(4),
            taxRateId: line.taxRateId,
            taxPercent: line.taxPercent.toFixed(4),
            taxAmount: line.taxAmount.toFixed(4),
            lineSubtotal: line.lineSubtotal.toFixed(4),
            lineTotal: line.lineTotal.toFixed(4),
            incomeAccountId: line.glAccountId,
          })),
        },
      },
      include: invoiceInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "invoice.issue",
        entityType: "Invoice",
        entityId: created.id,
        afterState: {
          invoiceNumber: created.invoiceNumber,
          contactId: created.contactId,
          total: created.total.toString(),
          journalEntryId: journal.id,
        },
      },
      tx,
    );

    return mapInvoice(created);
  }, INTERACTIVE_TX);
}

export async function sumOpenArForContact(
  organizationId: string,
  contactId: string,
): Promise<string> {
  const rows = await prisma.invoice.findMany({
    where: {
      organizationId,
      contactId,
      status: { in: ["ISSUED", "PARTIAL"] },
    },
    select: { balanceDue: true },
  });
  return formatMoney(sumMoney(rows.map((r) => r.balanceDue.toString())), 4);
}

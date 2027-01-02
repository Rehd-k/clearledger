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
import { resolveWhtAccounts } from "@/lib/services/statutoryAccounts";
import {
  applyDocumentWht,
  resolveLineTaxDrafts,
} from "@/lib/services/taxDrafts";
import {
  createAndPost,
  type JournalLineInput,
} from "@/lib/services/journalService";
import type { ExpenseAttachmentDto } from "@/lib/services/expenseAttachmentService";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type VendorBillLineDto = {
  id: string;
  lineNumber: number;
  description: string;
  quantity: string;
  unitPrice: string;
  taxPercent: string;
  taxAmount: string;
  lineSubtotal: string;
  lineTotal: string;
  expenseAccountId: string;
  catalogItemId: string | null;
  taxRateId: string | null;
};

export type VendorBillDto = {
  id: string;
  billNumber: string;
  contactId: string;
  contactCode: string;
  contactName: string;
  billDate: string;
  dueDate: string;
  status: ArDocumentStatus;
  currency: string;
  subtotal: string;
  taxTotal: string;
  whtTotal: string;
  total: string;
  amountPaid: string;
  balanceDue: string;
  apAccountId: string;
  journalEntryId: string | null;
  journalEntryNumber: string | null;
  notes: string | null;
  lines: VendorBillLineDto[];
  attachments: ExpenseAttachmentDto[];
};

export type RecordVendorBillInput = {
  contactId: string;
  billDate: Date;
  dueDate?: Date;
  notes?: string | null;
  lines: LineDraft[];
  whtTaxRateId?: string | null;
  idempotencyKey?: string | null;
};

const billInclude = {
  contact: { select: { code: true, name: true } },
  journalEntry: { select: { entryNumber: true } },
  lines: true,
  attachments: {
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true,
      vendorBillId: true,
      kind: true,
      fileName: true,
      mimeType: true,
      byteSize: true,
      createdAt: true,
    },
  },
} as const;

function mapBill(row: {
  id: string;
  billNumber: string;
  contactId: string;
  billDate: Date;
  dueDate: Date;
  status: ArDocumentStatus;
  currency: string;
  subtotal: { toString(): string };
  taxTotal: { toString(): string };
  whtTotal: { toString(): string };
  total: { toString(): string };
  amountPaid: { toString(): string };
  balanceDue: { toString(): string };
  apAccountId: string;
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
    expenseAccountId: string;
    catalogItemId: string | null;
    taxRateId: string | null;
  }>;
  attachments: Array<{
    id: string;
    vendorBillId: string;
    kind: ExpenseAttachmentDto["kind"];
    fileName: string;
    mimeType: string;
    byteSize: number;
    createdAt: Date;
  }>;
}): VendorBillDto {
  return {
    id: row.id,
    billNumber: row.billNumber,
    contactId: row.contactId,
    contactCode: row.contact.code,
    contactName: row.contact.name,
    billDate: toDateOnlyIso(row.billDate),
    dueDate: toDateOnlyIso(row.dueDate),
    status: row.status,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal.toString(), 4),
    taxTotal: formatMoney(row.taxTotal.toString(), 4),
    whtTotal: formatMoney(row.whtTotal.toString(), 4),
    total: formatMoney(row.total.toString(), 4),
    amountPaid: formatMoney(row.amountPaid.toString(), 4),
    balanceDue: formatMoney(row.balanceDue.toString(), 4),
    apAccountId: row.apAccountId,
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    notes: row.notes,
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
        expenseAccountId: line.expenseAccountId,
        catalogItemId: line.catalogItemId,
        taxRateId: line.taxRateId,
      })),
    attachments: row.attachments.map((attachment) => ({
      id: attachment.id,
      vendorBillId: attachment.vendorBillId,
      kind: attachment.kind,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      byteSize: attachment.byteSize,
      createdAt: attachment.createdAt.toISOString(),
    })),
  };
}

export async function listVendorBills(
  organizationId: string,
  opts?: { from?: Date; to?: Date },
): Promise<VendorBillDto[]> {
  const rows = await prisma.vendorBill.findMany({
    where: {
      organizationId,
      ...(opts?.from || opts?.to
        ? {
            billDate: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: billInclude,
    orderBy: [{ billDate: "desc" }, { billNumber: "desc" }],
  });
  return rows.map(mapBill);
}

export async function getVendorBill(
  organizationId: string,
  billId: string,
): Promise<VendorBillDto | null> {
  const row = await prisma.vendorBill.findFirst({
    where: { id: billId, organizationId },
    include: billInclude,
  });
  return row ? mapBill(row) : null;
}

export async function recordVendorBill(ctx: ServiceContext, input: RecordVendorBillInput) {
  const billDate = toDateOnly(input.billDate);

  return prisma.$transaction(async (tx) => {
    const resolvedLines = await resolveLineTaxDrafts(
      ctx.organizationId,
      input.lines,
      tx,
    );
    const computed = await applyDocumentWht(
      computeDocumentLines(resolvedLines, "PURCHASE"),
      ctx.organizationId,
      input.whtTaxRateId,
      "PURCHASE",
      tx,
    );
    const contact = await tx.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: ctx.organizationId,
        isActive: true,
        contactType: { in: ["VENDOR", "BOTH"] },
      },
    });
    if (!contact) {
      throw new Error("CONTACT_NOT_FOUND");
    }

    const apAccountId =
      contact.defaultApAccountId ??
      (
        await tx.account.findUnique({
          where: {
            organizationId_code: {
              organizationId: ctx.organizationId,
              code: "2100",
            },
          },
          select: { id: true },
        })
      )?.id;
    if (!apAccountId) {
      throw new Error("AP_ACCOUNT_MISSING");
    }

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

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

    const expenseIds = [...new Set(computed.lines.map((l) => l.glAccountId))];
    const expenseAccounts = await tx.account.findMany({
      where: {
        organizationId: ctx.organizationId,
        id: { in: expenseIds },
        category: "EXPENSE",
        allowDirectPosting: true,
      },
    });
    if (expenseAccounts.length !== expenseIds.length) {
      throw new Error("EXPENSE_ACCOUNT_INVALID");
    }

    const dueDate = input.dueDate
      ? toDateOnly(input.dueDate)
      : addDaysUtc(billDate, contact.paymentTermsDays);

    const billNumber = await allocateDocumentNumber(
      ctx.organizationId,
      billDate,
      "BILL",
      tx,
    );

    // Dr Expense + Dr VAT Receivable / Cr AP (net of WHT) / Cr WHT Payable
    const jeLines: JournalLineInput[] = [];
    const expenseByAccount = new Map<string, ReturnType<typeof money>>();
    const taxByAccount = new Map<string, ReturnType<typeof money>>();
    const whtPayableTotal = computed.whtTotal;
    const whtAccounts = computed.whtTotal.isZero()
      ? null
      : await resolveWhtAccounts(ctx.organizationId, tx);

    for (const line of computed.lines) {
      expenseByAccount.set(
        line.glAccountId,
        (expenseByAccount.get(line.glAccountId) ?? money(0)).plus(line.lineSubtotal),
      );
      if (!line.vatAmount.isZero()) {
        const rate = line.taxRateId ? taxById.get(line.taxRateId) : null;
        const taxAccountId = rate?.receivableAccountId;
        if (!taxAccountId) {
          throw new Error("TAX_RECEIVABLE_MISSING");
        }
        taxByAccount.set(
          taxAccountId,
          (taxByAccount.get(taxAccountId) ?? money(0)).plus(line.vatAmount),
        );
      }
    }

    for (const [accountId, amount] of expenseByAccount) {
      jeLines.push({
        accountId,
        description: `Bill ${billNumber} expense`,
        baseDebit: amount,
        baseCredit: 0,
      });
    }
    for (const [accountId, amount] of taxByAccount) {
      jeLines.push({
        accountId,
        description: `Bill ${billNumber} input tax`,
        baseDebit: amount,
        baseCredit: 0,
      });
    }
    if (!whtPayableTotal.isZero() && whtAccounts) {
      jeLines.push({
        accountId: whtAccounts.whtPayableId,
        description: `Bill ${billNumber} WHT`,
        baseDebit: 0,
        baseCredit: whtPayableTotal,
      });
    }
    jeLines.push({
      accountId: apAccountId,
      description: `Bill ${billNumber}`,
      baseDebit: 0,
      baseCredit: computed.total,
    });

    const journal = await createAndPost(ctx, {
      entryDate: billDate,
      description: `Record bill ${billNumber} — ${contact.name}`,
      lines: jeLines,
      idempotencyKey: input.idempotencyKey
        ? `bill:${input.idempotencyKey}`
        : `bill:${billNumber}`,
      allowControlAccountIds: [apAccountId],
      tx,
    });

    const created = await tx.vendorBill.create({
      data: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        billNumber,
        billDate,
        dueDate,
        status: "ISSUED",
        currency: org.baseCurrency,
        subtotal: computed.subtotal.toFixed(4),
        taxTotal: computed.taxTotal.toFixed(4),
        whtTotal: computed.whtTotal.toFixed(4),
        total: computed.total.toFixed(4),
        amountPaid: "0.0000",
        balanceDue: computed.total.toFixed(4),
        apAccountId,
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
            expenseAccountId: line.glAccountId,
          })),
        },
      },
      include: billInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "vendorBill.record",
        entityType: "VendorBill",
        entityId: created.id,
        afterState: {
          billNumber: created.billNumber,
          contactId: created.contactId,
          total: created.total.toString(),
          journalEntryId: journal.id,
        },
      },
      tx,
    );

    return mapBill(created);
  }, INTERACTIVE_TX);
}

export async function sumOpenApForContact(
  organizationId: string,
  contactId: string,
): Promise<string> {
  const rows = await prisma.vendorBill.findMany({
    where: {
      organizationId,
      contactId,
      status: { in: ["ISSUED", "PARTIAL"] },
    },
    select: { balanceDue: true },
  });
  return formatMoney(sumMoney(rows.map((r) => r.balanceDue.toString())), 4);
}

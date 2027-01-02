import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { INTERACTIVE_TX } from "@/lib/db/tx";
import type { PaymentDirection } from "@/lib/generated/prisma/enums";
import {
  documentStatusFromBalances,
  toDateOnly,
  toDateOnlyIso,
} from "@/lib/services/arApMath";
import { auditService } from "@/lib/services/auditService";
import { allocateDocumentNumber } from "@/lib/services/documentSequenceService";
import { createAndPost } from "@/lib/services/journalService";
import { resolveWhtAccounts } from "@/lib/services/statutoryAccounts";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type PaymentDto = {
  id: string;
  paymentNumber: string;
  contactId: string;
  contactCode: string;
  contactName: string;
  paymentDate: string;
  direction: PaymentDirection;
  amount: string;
  whtAmount: string;
  currency: string;
  bankAccountId: string;
  bankAccountCode: string;
  bankAccountName: string;
  journalEntryId: string | null;
  journalEntryNumber: string | null;
  reference: string | null;
  allocations: Array<{
    id: string;
    amount: string;
    invoiceId: string | null;
    invoiceNumber: string | null;
    vendorBillId: string | null;
    billNumber: string | null;
  }>;
};

export type RecordReceiptInput = {
  contactId: string;
  paymentDate: Date;
  bankAccountId: string;
  reference?: string | null;
  allocations: Array<{ invoiceId: string; amount: string }>;
  idempotencyKey?: string | null;
};

export type RecordDisbursementInput = {
  contactId: string;
  paymentDate: Date;
  bankAccountId: string;
  reference?: string | null;
  allocations: Array<{ vendorBillId: string; amount: string }>;
  idempotencyKey?: string | null;
};

const paymentInclude = {
  contact: { select: { code: true, name: true } },
  bankAccount: { select: { code: true, name: true } },
  journalEntry: { select: { entryNumber: true } },
  allocations: {
    include: {
      invoice: { select: { invoiceNumber: true } },
      vendorBill: { select: { billNumber: true } },
    },
  },
} as const;

function mapPayment(row: {
  id: string;
  paymentNumber: string;
  contactId: string;
  paymentDate: Date;
  direction: PaymentDirection;
  amount: { toString(): string };
  whtAmount: { toString(): string };
  currency: string;
  bankAccountId: string;
  journalEntryId: string | null;
  reference: string | null;
  contact: { code: string; name: string };
  bankAccount: { code: string; name: string };
  journalEntry: { entryNumber: string } | null;
  allocations: Array<{
    id: string;
    amount: { toString(): string };
    invoiceId: string | null;
    vendorBillId: string | null;
    invoice: { invoiceNumber: string } | null;
    vendorBill: { billNumber: string } | null;
  }>;
}): PaymentDto {
  return {
    id: row.id,
    paymentNumber: row.paymentNumber,
    contactId: row.contactId,
    contactCode: row.contact.code,
    contactName: row.contact.name,
    paymentDate: toDateOnlyIso(row.paymentDate),
    direction: row.direction,
    amount: formatMoney(row.amount.toString(), 4),
    whtAmount: formatMoney(row.whtAmount.toString(), 4),
    currency: row.currency,
    bankAccountId: row.bankAccountId,
    bankAccountCode: row.bankAccount.code,
    bankAccountName: row.bankAccount.name,
    journalEntryId: row.journalEntryId,
    journalEntryNumber: row.journalEntry?.entryNumber ?? null,
    reference: row.reference,
    allocations: row.allocations.map((a) => ({
      id: a.id,
      amount: formatMoney(a.amount.toString(), 4),
      invoiceId: a.invoiceId,
      invoiceNumber: a.invoice?.invoiceNumber ?? null,
      vendorBillId: a.vendorBillId,
      billNumber: a.vendorBill?.billNumber ?? null,
    })),
  };
}

export async function listPayments(
  organizationId: string,
  direction?: PaymentDirection,
  opts?: { from?: Date; to?: Date },
): Promise<PaymentDto[]> {
  const rows = await prisma.paymentTransaction.findMany({
    where: {
      organizationId,
      ...(direction ? { direction } : {}),
      ...(opts?.from || opts?.to
        ? {
            paymentDate: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: paymentInclude,
    orderBy: [{ paymentDate: "desc" }, { paymentNumber: "desc" }],
  });
  return rows.map(mapPayment);
}

export async function getPayment(
  organizationId: string,
  paymentId: string,
): Promise<PaymentDto | null> {
  const row = await prisma.paymentTransaction.findFirst({
    where: { id: paymentId, organizationId },
    include: paymentInclude,
  });
  return row ? mapPayment(row) : null;
}

export async function recordCustomerReceipt(
  ctx: ServiceContext,
  input: RecordReceiptInput,
) {
  if (!input.allocations.length) {
    throw new Error("NO_ALLOCATIONS");
  }
  const paymentDate = toDateOnly(input.paymentDate);
  const allocAmounts = input.allocations.map((a) => ({
    invoiceId: a.invoiceId,
    amount: money(a.amount),
  }));
  for (const a of allocAmounts) {
    if (a.amount.isNeg() || a.amount.isZero()) {
      throw new Error("INVALID_ALLOCATION");
    }
  }
  const total = sumMoney(allocAmounts.map((a) => a.amount));

  return prisma.$transaction(async (tx) => {
    const contact = await tx.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: ctx.organizationId,
        contactType: { in: ["CUSTOMER", "BOTH"] },
      },
    });
    if (!contact) {
      throw new Error("CONTACT_NOT_FOUND");
    }

    const bank = await tx.account.findFirst({
      where: {
        id: input.bankAccountId,
        organizationId: ctx.organizationId,
        category: "ASSET",
        allowDirectPosting: true,
      },
    });
    if (!bank) {
      throw new Error("BANK_ACCOUNT_INVALID");
    }

    const invoiceIds = allocAmounts.map((a) => a.invoiceId);
    const invoices = await tx.invoice.findMany({
      where: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        id: { in: invoiceIds },
        status: { in: ["ISSUED", "PARTIAL"] },
      },
    });
    if (invoices.length !== invoiceIds.length) {
      throw new Error("INVOICE_NOT_FOUND");
    }
    const invoiceById = new Map(invoices.map((i) => [i.id, i]));

    const arAccountIds = new Set<string>();
    for (const alloc of allocAmounts) {
      const invoice = invoiceById.get(alloc.invoiceId)!;
      if (alloc.amount.greaterThan(money(invoice.balanceDue.toString()))) {
        throw new Error("ALLOCATION_EXCEEDS_BALANCE");
      }
      arAccountIds.add(invoice.arAccountId);
    }
    if (arAccountIds.size !== 1) {
      throw new Error("MIXED_AR_ACCOUNTS");
    }
    const arAccountId = [...arAccountIds][0]!;

    let whtTotal = money(0);
    for (const alloc of allocAmounts) {
      const invoice = invoiceById.get(alloc.invoiceId)!;
      const invoiceTotal = money(invoice.total.toString());
      const invoiceWht = money(invoice.whtTotal.toString());
      if (invoiceWht.isZero() || invoiceTotal.isZero()) continue;
      whtTotal = whtTotal.plus(
        invoiceWht.times(alloc.amount).div(invoiceTotal).toDecimalPlaces(4),
      );
    }
    const cashTotal = total.minus(whtTotal);
    if (cashTotal.isNeg()) {
      throw new Error("WHT_EXCEEDS_RECEIPT");
    }
    const whtAccounts = whtTotal.isZero()
      ? null
      : await resolveWhtAccounts(ctx.organizationId, tx);

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

    const paymentNumber = await allocateDocumentNumber(
      ctx.organizationId,
      paymentDate,
      "RECEIPT",
      tx,
    );

    // Dr Bank (net) + Dr WHT Receivable / Cr AR (gross settlement)
    const receiptLines: Array<{
      accountId: string;
      description: string;
      baseDebit: ReturnType<typeof money>;
      baseCredit: ReturnType<typeof money>;
    }> = [];
    if (!cashTotal.isZero()) {
      receiptLines.push({
        accountId: bank.id,
        description: `Receipt ${paymentNumber}`,
        baseDebit: cashTotal,
        baseCredit: money(0),
      });
    }
    if (!whtTotal.isZero() && whtAccounts) {
      receiptLines.push({
        accountId: whtAccounts.whtReceivableId,
        description: `Receipt ${paymentNumber} WHT`,
        baseDebit: whtTotal,
        baseCredit: money(0),
      });
    }
    receiptLines.push({
      accountId: arAccountId,
      description: `Receipt ${paymentNumber}`,
      baseDebit: money(0),
      baseCredit: total,
    });

    const journal = await createAndPost(ctx, {
      entryDate: paymentDate,
      description: `Receipt ${paymentNumber} — ${contact.name}`,
      lines: receiptLines,
      idempotencyKey: input.idempotencyKey
        ? `receipt:${input.idempotencyKey}`
        : `receipt:${paymentNumber}`,
      allowControlAccountIds: [arAccountId],
      tx,
    });

    for (const alloc of allocAmounts) {
      const invoice = invoiceById.get(alloc.invoiceId)!;
      const newPaid = money(invoice.amountPaid.toString()).plus(alloc.amount);
      const newBalance = money(invoice.total.toString()).minus(newPaid);
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          amountPaid: newPaid.toFixed(4),
          balanceDue: newBalance.toFixed(4),
          status: documentStatusFromBalances(
            money(invoice.total.toString()),
            newPaid,
          ),
        },
      });
    }

    const created = await tx.paymentTransaction.create({
      data: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        paymentNumber,
        paymentDate,
        direction: "RECEIPT",
        amount: cashTotal.toFixed(4),
        whtAmount: whtTotal.toFixed(4),
        currency: org.baseCurrency,
        bankAccountId: bank.id,
        journalEntryId: journal.id,
        reference: input.reference?.trim() || null,
        allocations: {
          create: allocAmounts.map((a) => ({
            organizationId: ctx.organizationId,
            invoiceId: a.invoiceId,
            amount: a.amount.toFixed(4),
          })),
        },
      },
      include: paymentInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "payment.receipt",
        entityType: "PaymentTransaction",
        entityId: created.id,
        afterState: {
          paymentNumber: created.paymentNumber,
          amount: created.amount.toString(),
          journalEntryId: journal.id,
        },
      },
      tx,
    );

    return mapPayment(created);
  }, INTERACTIVE_TX);
}

export async function recordVendorDisbursement(
  ctx: ServiceContext,
  input: RecordDisbursementInput,
) {
  if (!input.allocations.length) {
    throw new Error("NO_ALLOCATIONS");
  }
  const paymentDate = toDateOnly(input.paymentDate);
  const allocAmounts = input.allocations.map((a) => ({
    vendorBillId: a.vendorBillId,
    amount: money(a.amount),
  }));
  for (const a of allocAmounts) {
    if (a.amount.isNeg() || a.amount.isZero()) {
      throw new Error("INVALID_ALLOCATION");
    }
  }
  const total = sumMoney(allocAmounts.map((a) => a.amount));

  return prisma.$transaction(async (tx) => {
    const contact = await tx.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: ctx.organizationId,
        contactType: { in: ["VENDOR", "BOTH"] },
      },
    });
    if (!contact) {
      throw new Error("CONTACT_NOT_FOUND");
    }

    const bank = await tx.account.findFirst({
      where: {
        id: input.bankAccountId,
        organizationId: ctx.organizationId,
        category: "ASSET",
        allowDirectPosting: true,
      },
    });
    if (!bank) {
      throw new Error("BANK_ACCOUNT_INVALID");
    }

    const billIds = allocAmounts.map((a) => a.vendorBillId);
    const bills = await tx.vendorBill.findMany({
      where: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        id: { in: billIds },
        status: { in: ["ISSUED", "PARTIAL"] },
      },
    });
    if (bills.length !== billIds.length) {
      throw new Error("BILL_NOT_FOUND");
    }
    const billById = new Map(bills.map((b) => [b.id, b]));

    const apAccountIds = new Set<string>();
    for (const alloc of allocAmounts) {
      const bill = billById.get(alloc.vendorBillId)!;
      if (alloc.amount.greaterThan(money(bill.balanceDue.toString()))) {
        throw new Error("ALLOCATION_EXCEEDS_BALANCE");
      }
      apAccountIds.add(bill.apAccountId);
    }
    if (apAccountIds.size !== 1) {
      throw new Error("MIXED_AP_ACCOUNTS");
    }
    const apAccountId = [...apAccountIds][0]!;

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { baseCurrency: true },
    });

    const paymentNumber = await allocateDocumentNumber(
      ctx.organizationId,
      paymentDate,
      "PAYMENT",
      tx,
    );

    // Dr AP / Cr Bank
    const journal = await createAndPost(ctx, {
      entryDate: paymentDate,
      description: `Payment ${paymentNumber} — ${contact.name}`,
      lines: [
        {
          accountId: apAccountId,
          description: `Payment ${paymentNumber}`,
          baseDebit: total,
          baseCredit: 0,
        },
        {
          accountId: bank.id,
          description: `Payment ${paymentNumber}`,
          baseDebit: 0,
          baseCredit: total,
        },
      ],
      idempotencyKey: input.idempotencyKey
        ? `payment:${input.idempotencyKey}`
        : `payment:${paymentNumber}`,
      allowControlAccountIds: [apAccountId],
      tx,
    });

    for (const alloc of allocAmounts) {
      const bill = billById.get(alloc.vendorBillId)!;
      const newPaid = money(bill.amountPaid.toString()).plus(alloc.amount);
      const newBalance = money(bill.total.toString()).minus(newPaid);
      await tx.vendorBill.update({
        where: { id: bill.id },
        data: {
          amountPaid: newPaid.toFixed(4),
          balanceDue: newBalance.toFixed(4),
          status: documentStatusFromBalances(money(bill.total.toString()), newPaid),
        },
      });
    }

    const created = await tx.paymentTransaction.create({
      data: {
        organizationId: ctx.organizationId,
        contactId: contact.id,
        paymentNumber,
        paymentDate,
        direction: "DISBURSEMENT",
        amount: total.toFixed(4),
        currency: org.baseCurrency,
        bankAccountId: bank.id,
        journalEntryId: journal.id,
        reference: input.reference?.trim() || null,
        allocations: {
          create: allocAmounts.map((a) => ({
            organizationId: ctx.organizationId,
            vendorBillId: a.vendorBillId,
            amount: a.amount.toFixed(4),
          })),
        },
      },
      include: paymentInclude,
    });

    await auditService.log(
      {
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        action: "payment.disbursement",
        entityType: "PaymentTransaction",
        entityId: created.id,
        afterState: {
          paymentNumber: created.paymentNumber,
          amount: created.amount.toString(),
          journalEntryId: journal.id,
        },
      },
      tx,
    );

    return mapPayment(created);
  }, INTERACTIVE_TX);
}

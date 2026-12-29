import "server-only";

import { prisma } from "@/lib/db/prisma";
import { formatMoney, money, sumMoney } from "@/lib/utils/decimal";

export type AgingBucketKey =
  | "current"
  | "days1to30"
  | "days31to60"
  | "days61to90"
  | "days90plus";

export type AgingBucketTotals = Record<AgingBucketKey, string>;

export type AgingRowDto = {
  id: string;
  documentNumber: string;
  contactId: string;
  contactCode: string;
  contactName: string;
  issueDate: string;
  dueDate: string;
  balanceDue: string;
  daysOutstanding: number;
  bucket: AgingBucketKey;
};

export type AgingReportDto = {
  asOf: string;
  currency: string;
  rows: AgingRowDto[];
  buckets: AgingBucketTotals;
  total: string;
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.floor(ms / (24 * 60 * 60 * 1000));
}

export function agingBucket(daysOutstanding: number): AgingBucketKey {
  if (daysOutstanding <= 0) return "current";
  if (daysOutstanding <= 30) return "days1to30";
  if (daysOutstanding <= 60) return "days31to60";
  if (daysOutstanding <= 90) return "days61to90";
  return "days90plus";
}

function emptyBuckets(): Record<AgingBucketKey, ReturnType<typeof money>> {
  return {
    current: money(0),
    days1to30: money(0),
    days31to60: money(0),
    days61to90: money(0),
    days90plus: money(0),
  };
}

function formatBuckets(
  buckets: Record<AgingBucketKey, ReturnType<typeof money>>,
): AgingBucketTotals {
  return {
    current: formatMoney(buckets.current, 4),
    days1to30: formatMoney(buckets.days1to30, 4),
    days31to60: formatMoney(buckets.days31to60, 4),
    days61to90: formatMoney(buckets.days61to90, 4),
    days90plus: formatMoney(buckets.days90plus, 4),
  };
}

export async function buildArAgingReport(
  organizationId: string,
  asOf: Date = new Date(),
): Promise<AgingReportDto> {
  const asOfDate = new Date(
    Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()),
  );

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId,
      status: { in: ["ISSUED", "PARTIAL"] },
    },
    include: {
      contact: { select: { code: true, name: true } },
    },
    orderBy: [{ dueDate: "asc" }],
  });

  const buckets = emptyBuckets();
  const rows: AgingRowDto[] = invoices.map((invoice) => {
    const days = Math.max(0, daysBetween(invoice.dueDate, asOfDate));
    const bucket = agingBucket(days);
    const balance = money(invoice.balanceDue.toString());
    buckets[bucket] = buckets[bucket].plus(balance);
    return {
      id: invoice.id,
      documentNumber: invoice.invoiceNumber,
      contactId: invoice.contactId,
      contactCode: invoice.contact.code,
      contactName: invoice.contact.name,
      issueDate: toDateOnlyIso(invoice.issueDate),
      dueDate: toDateOnlyIso(invoice.dueDate),
      balanceDue: formatMoney(balance, 4),
      daysOutstanding: days,
      bucket,
    };
  });

  return {
    asOf: toDateOnlyIso(asOfDate),
    currency: org.baseCurrency,
    rows,
    buckets: formatBuckets(buckets),
    total: formatMoney(sumMoney(Object.values(buckets)), 4),
  };
}

export async function buildApAgingReport(
  organizationId: string,
  asOf: Date = new Date(),
): Promise<AgingReportDto> {
  const asOfDate = new Date(
    Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()),
  );

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { baseCurrency: true },
  });

  const bills = await prisma.vendorBill.findMany({
    where: {
      organizationId,
      status: { in: ["ISSUED", "PARTIAL"] },
    },
    include: {
      contact: { select: { code: true, name: true } },
    },
    orderBy: [{ dueDate: "asc" }],
  });

  const buckets = emptyBuckets();
  const rows: AgingRowDto[] = bills.map((bill) => {
    const days = Math.max(0, daysBetween(bill.dueDate, asOfDate));
    const bucket = agingBucket(days);
    const balance = money(bill.balanceDue.toString());
    buckets[bucket] = buckets[bucket].plus(balance);
    return {
      id: bill.id,
      documentNumber: bill.billNumber,
      contactId: bill.contactId,
      contactCode: bill.contact.code,
      contactName: bill.contact.name,
      issueDate: toDateOnlyIso(bill.billDate),
      dueDate: toDateOnlyIso(bill.dueDate),
      balanceDue: formatMoney(balance, 4),
      daysOutstanding: days,
      bucket,
    };
  });

  return {
    asOf: toDateOnlyIso(asOfDate),
    currency: org.baseCurrency,
    rows,
    buckets: formatBuckets(buckets),
    total: formatMoney(sumMoney(Object.values(buckets)), 4),
  };
}

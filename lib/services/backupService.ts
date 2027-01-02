import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { auditService } from "@/lib/services/auditService";

export type OrgBackupPayload = {
  exportedAt: string;
  organizationId: string;
  organization: Record<string, unknown>;
  accounts: unknown[];
  fiscalYears: unknown[];
  periods: unknown[];
  journalEntries: unknown[];
  taxRates: unknown[];
  contacts: unknown[];
  catalogItems: unknown[];
  invoices: unknown[];
  creditNotes: unknown[];
  vendorBills: unknown[];
  payments: unknown[];
  bankAccounts: unknown[];
  employees: unknown[];
  payRuns: unknown[];
  canvasViews: unknown[];
  roles: unknown[];
  memberships: unknown[];
  auditLogs: unknown[];
};

/**
 * Full-tenant JSON export (financial + master data + roles).
 * Passwords are never included — memberships export role names only.
 */
export async function exportOrganizationBackup(
  ctx: ServiceContext,
): Promise<OrgBackupPayload> {
  const organizationId = ctx.organizationId;

  const [
    organization,
    accounts,
    fiscalYears,
    periods,
    journalEntries,
    taxRates,
    contacts,
    catalogItems,
    invoices,
    creditNotes,
    vendorBills,
    payments,
    bankAccounts,
    employees,
    payRuns,
    canvasViews,
    roles,
    memberships,
    auditLogs,
  ] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    prisma.account.findMany({
      where: { organizationId },
      orderBy: { code: "asc" },
    }),
    prisma.fiscalYear.findMany({
      where: { organizationId },
      orderBy: { startDate: "asc" },
    }),
    prisma.accountingPeriod.findMany({
      where: { organizationId },
      orderBy: [{ startDate: "asc" }],
    }),
    prisma.journalEntry.findMany({
      where: { organizationId },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
      orderBy: [{ entryDate: "asc" }, { entryNumber: "asc" }],
    }),
    prisma.taxRate.findMany({ where: { organizationId }, orderBy: { code: "asc" } }),
    prisma.contact.findMany({ where: { organizationId }, orderBy: { code: "asc" } }),
    prisma.catalogItem.findMany({
      where: { organizationId },
      orderBy: { sku: "asc" },
    }),
    prisma.invoice.findMany({
      where: { organizationId },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
      orderBy: { issueDate: "asc" },
    }),
    prisma.creditNote.findMany({
      where: { organizationId },
      orderBy: { issueDate: "asc" },
    }),
    prisma.vendorBill.findMany({
      where: { organizationId },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
      orderBy: { billDate: "asc" },
    }),
    prisma.paymentTransaction.findMany({
      where: { organizationId },
      include: { allocations: true },
      orderBy: { paymentDate: "asc" },
    }),
    prisma.bankAccount.findMany({
      where: { organizationId },
      include: {
        reconciliations: true,
        statementLines: true,
      },
    }),
    prisma.employee.findMany({
      where: { organizationId },
      orderBy: { employeeNumber: "asc" },
    }),
    prisma.payRun.findMany({
      where: { organizationId },
      include: {
        payslips: { include: { lines: { orderBy: { lineNumber: "asc" } } } },
      },
      orderBy: { payDate: "asc" },
    }),
    prisma.savedCanvasView.findMany({
      where: { organizationId },
      include: { nodes: true, edges: true },
    }),
    prisma.role.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        isSystemRole: true,
        permissions: true,
        createdAt: true,
      },
    }),
    prisma.membership.findMany({
      where: { organizationId },
      select: {
        id: true,
        status: true,
        createdAt: true,
        role: { select: { name: true } },
        user: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
      take: 50_000,
    }),
  ]);

  const payload: OrgBackupPayload = {
    exportedAt: new Date().toISOString(),
    organizationId,
    organization: {
      id: organization.id,
      name: organization.name,
      legalName: organization.legalName,
      taxRegistrationNo: organization.taxRegistrationNo,
      baseCurrency: organization.baseCurrency,
      fiscalYearStartMonth: organization.fiscalYearStartMonth,
      address: organization.address,
      countryOfIncorporation: organization.countryOfIncorporation,
      natureOfOperations: organization.natureOfOperations,
      reportingFramework: organization.reportingFramework,
      logoUrl: organization.logoUrl,
      createdAt: organization.createdAt,
    },
    accounts,
    fiscalYears,
    periods,
    journalEntries,
    taxRates,
    contacts,
    catalogItems,
    invoices,
    creditNotes,
    vendorBills,
    payments,
    bankAccounts,
    employees,
    payRuns,
    canvasViews,
    roles,
    memberships,
    auditLogs,
  };

  await auditService.log({
    organizationId,
    actorUserId: ctx.userId,
    action: "org.backup_export",
    entityType: "Organization",
    entityId: organizationId,
    afterState: {
      exportedAt: payload.exportedAt,
      accountCount: accounts.length,
      journalEntryCount: journalEntries.length,
      invoiceCount: invoices.length,
    },
  });

  return payload;
}

/** Flatten key entities into CSV sheets (one string per sheet name). */
export function backupToCsvSheets(
  payload: OrgBackupPayload,
): Record<string, string> {
  const sheets: Record<string, string> = {};

  sheets.organization = toCsv(
    [payload.organization],
    [
      "id",
      "name",
      "legalName",
      "baseCurrency",
      "fiscalYearStartMonth",
      "taxRegistrationNo",
    ],
  );

  sheets.accounts = toCsv(
    payload.accounts as Record<string, unknown>[],
    [
      "id",
      "code",
      "name",
      "category",
      "subCategory",
      "normalBalance",
      "parentId",
      "depth",
      "isSystemAccount",
      "allowDirectPosting",
    ],
  );

  sheets.journal_entries = toCsv(
    payload.journalEntries as Record<string, unknown>[],
    [
      "id",
      "entryNumber",
      "entryDate",
      "description",
      "status",
      "isClosingEntry",
      "currency",
      "periodId",
    ],
  );

  const lines = (payload.journalEntries as Array<{ lines?: unknown[] }>).flatMap(
    (entry) => (entry.lines ?? []) as Record<string, unknown>[],
  );
  sheets.journal_lines = toCsv(lines, [
    "id",
    "journalEntryId",
    "accountId",
    "lineNumber",
    "entryDate",
    "description",
    "baseDebit",
    "baseCredit",
    "currency",
  ]);

  sheets.contacts = toCsv(payload.contacts as Record<string, unknown>[], [
    "id",
    "code",
    "name",
    "contactType",
    "email",
    "paymentTermsDays",
    "creditLimit",
    "isActive",
  ]);

  sheets.invoices = toCsv(payload.invoices as Record<string, unknown>[], [
    "id",
    "invoiceNumber",
    "contactId",
    "issueDate",
    "dueDate",
    "status",
    "subtotal",
    "taxTotal",
    "total",
    "amountPaid",
    "balanceDue",
  ]);

  sheets.audit_logs = toCsv(payload.auditLogs as Record<string, unknown>[], [
    "id",
    "action",
    "entityType",
    "entityId",
    "actorUserId",
    "createdAt",
  ]);

  return sheets;
}

function toCsv(
  rows: Record<string, unknown>[],
  columns: string[],
): string {
  const header = columns.join(",");
  const body = rows.map((row) =>
    columns
      .map((col) => csvEscape(stringifyCell(row[col])))
      .join(","),
  );
  return [header, ...body].join("\n");
}

function stringifyCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value !== null && "toFixed" in value) {
    return String(value);
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

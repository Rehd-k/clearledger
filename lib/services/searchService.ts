import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { hasAnyPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { filterNavForPermissions, type NavItem } from "@/lib/permissions/nav";

export type SearchHitKind =
  | "nav"
  | "account"
  | "contact"
  | "invoice"
  | "journal"
  | "employee";

export type SearchHit = {
  id: string;
  kind: SearchHitKind;
  title: string;
  subtitle?: string;
  href: string;
};

/**
 * Global Cmd+K search — permission-filtered, tenant-scoped.
 */
export async function searchWorkspace(
  ctx: ServiceContext,
  query: string,
  limit = 8,
): Promise<SearchHit[]> {
  const q = query.trim();
  const hits: SearchHit[] = [];

  const navItems: NavItem[] = filterNavForPermissions(ctx.permissions);
  if (!q) {
    return navItems.slice(0, 12).map((item) => ({
      id: `nav:${item.href}`,
      kind: "nav" as const,
      title: item.label,
      subtitle: "Go to",
      href: item.href,
    }));
  }

  const qLower = q.toLowerCase();
  for (const item of navItems) {
    if (
      item.label.toLowerCase().includes(qLower) ||
      item.href.toLowerCase().includes(qLower)
    ) {
      hits.push({
        id: `nav:${item.href}`,
        kind: "nav",
        title: item.label,
        subtitle: item.href,
        href: item.href,
      });
    }
  }

  const take = Math.max(3, limit);

  const canCoa = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.COA_VIEW,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  ]);
  const canContacts = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.MASTER_DATA_VIEW,
    PERMISSIONS.MASTER_DATA_MANAGE,
  ]);
  const canSales = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.SALES_VIEW,
    PERMISSIONS.SALES_INVOICE_AND_RECEIPT,
  ]);
  const canJournals = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.JOURNAL_CREATE_DRAFT,
    PERMISSIONS.JOURNAL_POST_AND_VOID,
  ]);
  const canPayroll = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.PAYROLL_VIEW,
    PERMISSIONS.PAYROLL_TOTALS_ONLY,
    PERMISSIONS.PAYROLL_VIEW_AND_PROCESS,
  ]);

  const [accounts, contacts, invoices, journals, employees] = await Promise.all([
    canCoa
      ? prisma.account.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: { code: "asc" },
          take,
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
    canContacts
      ? prisma.contact.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: { name: "asc" },
          take,
          select: { id: true, code: true, name: true, contactType: true },
        })
      : Promise.resolve([]),
    canSales
      ? prisma.invoice.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { invoiceNumber: { contains: q, mode: "insensitive" } },
              { contact: { name: { contains: q, mode: "insensitive" } } },
            ],
          },
          orderBy: { issueDate: "desc" },
          take,
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            contact: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    canJournals
      ? prisma.journalEntry.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { entryNumber: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: { entryDate: "desc" },
          take,
          select: {
            id: true,
            entryNumber: true,
            description: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    canPayroll
      ? prisma.employee.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { employeeNumber: { contains: q, mode: "insensitive" } },
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: { employeeNumber: "asc" },
          take,
          select: {
            id: true,
            employeeNumber: true,
            firstName: true,
            lastName: true,
          },
        })
      : Promise.resolve([]),
  ]);

  for (const account of accounts) {
    hits.push({
      id: account.id,
      kind: "account",
      title: `${account.code} ${account.name}`,
      subtitle: "Account",
      href: `/accounts/${account.id}`,
    });
  }

  for (const contact of contacts) {
    hits.push({
      id: contact.id,
      kind: "contact",
      title: `${contact.code} ${contact.name}`,
      subtitle: contact.contactType,
      href: `/contacts?focus=${contact.id}`,
    });
  }

  for (const invoice of invoices) {
    hits.push({
      id: invoice.id,
      kind: "invoice",
      title: invoice.invoiceNumber,
      subtitle: `${invoice.contact.name} · ${invoice.status}`,
      href: `/sales?focus=${invoice.id}`,
    });
  }

  for (const journal of journals) {
    hits.push({
      id: journal.id,
      kind: "journal",
      title: journal.entryNumber,
      subtitle: journal.description.slice(0, 80),
      href: `/journals?focus=${journal.id}`,
    });
  }

  for (const employee of employees) {
    hits.push({
      id: employee.id,
      kind: "employee",
      title: `${employee.employeeNumber} ${employee.firstName} ${employee.lastName}`,
      subtitle: "Employee",
      href: `/payroll?focus=${employee.id}`,
    });
  }

  return hits.slice(0, 40);
}

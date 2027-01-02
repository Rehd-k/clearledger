import { hasAnyPermission, hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";

export type NavItem = {
  href: string;
  label: string;
  /** Any of these permissions grants visibility. Empty = always visible when authenticated. */
  anyOf?: PermissionKey[];
};

export const WORKSPACE_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  {
    href: "/accounts",
    label: "Accounts",
    anyOf: [PERMISSIONS.COA_VIEW, PERMISSIONS.COA_CREATE_EDIT_NEST],
  },
  {
    href: "/journals",
    label: "Journals",
    anyOf: [PERMISSIONS.JOURNAL_CREATE_DRAFT, PERMISSIONS.JOURNAL_POST_AND_VOID],
  },
  {
    href: "/contacts",
    label: "Contacts",
    anyOf: [PERMISSIONS.MASTER_DATA_VIEW, PERMISSIONS.MASTER_DATA_MANAGE],
  },
  {
    href: "/catalog",
    label: "Catalog",
    anyOf: [PERMISSIONS.MASTER_DATA_VIEW, PERMISSIONS.MASTER_DATA_MANAGE],
  },
  {
    href: "/sales",
    label: "Sales",
    anyOf: [PERMISSIONS.SALES_VIEW, PERMISSIONS.SALES_INVOICE_AND_RECEIPT],
  },
  {
    href: "/purchases",
    label: "Purchases",
    anyOf: [PERMISSIONS.PURCHASES_VIEW, PERMISSIONS.PURCHASES_BILLS_AND_PAY],
  },
  {
    href: "/banking",
    label: "Banking",
    anyOf: [
      PERMISSIONS.BANKING_VIEW,
      PERMISSIONS.BANKING_DRAFT,
      PERMISSIONS.BANKING_RECONCILE,
    ],
  },
  {
    href: "/payroll",
    label: "Payroll",
    anyOf: [
      PERMISSIONS.PAYROLL_VIEW,
      PERMISSIONS.PAYROLL_TOTALS_ONLY,
      PERMISSIONS.PAYROLL_VIEW_AND_PROCESS,
    ],
  },
  {
    href: "/reports",
    label: "Reports",
    anyOf: [
      PERMISSIONS.REPORTS_FINANCIAL_STATEMENTS,
      PERMISSIONS.REPORTS_LIMITED,
      PERMISSIONS.REPORTS_PAYROLL,
      PERMISSIONS.REPORTS_AGING,
      PERMISSIONS.REPORTS_EXPORT,
    ],
  },
  {
    href: "/settings/organisation",
    label: "Organisation",
    anyOf: [PERMISSIONS.MASTER_DATA_VIEW, PERMISSIONS.MASTER_DATA_MANAGE],
  },
  {
    href: "/settings/tax",
    label: "Tax rates",
    anyOf: [PERMISSIONS.MASTER_DATA_VIEW, PERMISSIONS.MASTER_DATA_MANAGE],
  },
  {
    href: "/settings/team",
    label: "Team & Roles",
    anyOf: [PERMISSIONS.ORG_MANAGE_USERS_ROLES],
  },
  {
    href: "/settings/data",
    label: "Data & tools",
    anyOf: [PERMISSIONS.ORG_MANAGE_USERS_ROLES],
  },
  {
    href: "/settings/audit",
    label: "Audit log",
    anyOf: [PERMISSIONS.AUDIT_VIEW_LOGS],
  },
];

export function filterNavForPermissions(permissions: string[]): NavItem[] {
  return WORKSPACE_NAV.filter((item) => {
    if (!item.anyOf || item.anyOf.length === 0) {
      return true;
    }
    return hasAnyPermission(permissions, item.anyOf);
  });
}

export function canAccessPath(permissions: string[], pathname: string): boolean {
  const item = WORKSPACE_NAV.find(
    (nav) => pathname === nav.href || pathname.startsWith(`${nav.href}/`),
  );
  if (!item || !item.anyOf || item.anyOf.length === 0) {
    return true;
  }
  return hasAnyPermission(permissions, item.anyOf);
}

export function canManageTeam(permissions: string[]): boolean {
  return hasPermission(permissions, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
}

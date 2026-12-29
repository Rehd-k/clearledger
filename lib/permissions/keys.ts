/**
 * Granular permission keys — keep synchronized with IMPLEMENTATION_PLAN §5.
 */
export const PERMISSIONS = {
  ORG_MANAGE_USERS_ROLES: "org:manage_users_roles",
  PERIOD_OPEN_CLOSE_LOCK: "period:open_close_lock",
  COA_VIEW: "coa:view",
  COA_CREATE_EDIT_NEST: "coa:create_edit_nest",
  JOURNAL_CREATE_DRAFT: "journal:create_draft",
  JOURNAL_POST_AND_VOID: "journal:post_and_void",
  MASTER_DATA_VIEW: "master_data:view",
  MASTER_DATA_MANAGE: "master_data:manage",
  SALES_VIEW: "sales:view",
  SALES_INVOICE_AND_RECEIPT: "sales:invoice_and_receipt",
  PURCHASES_VIEW: "purchases:view",
  PURCHASES_BILLS_AND_PAY: "purchases:bills_and_pay",
  BANKING_VIEW: "banking:view",
  BANKING_DRAFT: "banking:draft",
  BANKING_RECONCILE: "banking:reconcile",
  PAYROLL_VIEW: "payroll:view",
  PAYROLL_TOTALS_ONLY: "payroll:totals_only",
  PAYROLL_VIEW_AND_PROCESS: "payroll:view_and_process",
  REPORTS_FINANCIAL_STATEMENTS: "reports:financial_statements",
  REPORTS_LIMITED: "reports:limited",
  REPORTS_PAYROLL: "reports:payroll",
  REPORTS_AGING: "reports:aging",
  REPORTS_EXPORT: "reports:export",
  AUDIT_VIEW_LOGS: "audit:view_logs",
  AUDIT_EXPORT: "audit:export",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSION_KEYS = Object.values(PERMISSIONS);

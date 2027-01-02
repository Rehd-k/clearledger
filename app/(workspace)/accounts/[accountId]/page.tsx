import { redirect } from "next/navigation";

import { AccountDashboard } from "@/components/accounts/account-dashboard";
import { requireTenantContext } from "@/lib/auth/session";
import {
  balanceAsOfForFiscalYear,
  resolveWorkspaceFiscalYear,
} from "@/lib/fiscal-year/workspace";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getAccountDashboard } from "@/lib/services/accountDashboardService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

type PageProps = {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{
    from?: string | string[];
    to?: string | string[];
  }>;
};

function parseDateParam(value: string | undefined, fallback: Date): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  return fallback;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AccountDashboardPage({
  params,
  searchParams,
}: PageProps) {
  const ctx = await requireTenantContext();
  const { accountId } = await params;
  const query = await searchParams;

  const canViewCoa =
    hasPermission(ctx.permissions, PERMISSIONS.COA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.COA_CREATE_EDIT_NEST);

  if (!canViewCoa) {
    redirect("/dashboard");
  }

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const defaultTo = balanceAsOfForFiscalYear(fiscalYear);
  const from = parseDateParam(firstParam(query.from), fiscalYear.startDate);
  const to = parseDateParam(firstParam(query.to), defaultTo);

  const dashboard = await getAccountDashboard(ctx.organizationId, accountId, {
    from,
    to,
  });

  if (!dashboard) {
    redirect("/accounts");
  }

  const canOpenJournals = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.JOURNAL_CREATE_DRAFT,
    PERMISSIONS.JOURNAL_POST_AND_VOID,
  ]);
  const canEdit = hasPermission(
    ctx.permissions,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  );

  return (
    <AccountDashboard
      dashboard={dashboard}
      canOpenJournals={canOpenJournals}
      canEdit={canEdit}
    />
  );
}

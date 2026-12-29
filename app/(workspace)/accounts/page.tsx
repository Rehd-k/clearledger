import { redirect } from "next/navigation";

import { AccountsTreeGrid } from "@/components/accounts/accounts-tree-grid";
import { CreateAccountForm } from "@/components/accounts/create-account-form";
import { SeedCoaForm } from "@/components/accounts/seed-coa-form";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantContext } from "@/lib/auth/session";
import {
  balanceAsOfForFiscalYear,
  resolveWorkspaceFiscalYear,
} from "@/lib/fiscal-year/workspace";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  countAccounts,
  listAccountsTree,
} from "@/lib/services/accountService";
import { listCoaTemplates } from "@/lib/services/coa-templates";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function AccountsPage() {
  const ctx = await requireTenantContext();

  // Assistants/auditors hold coa:view; chiefs/accountants hold create_edit.
  const canViewCoa =
    hasPermission(ctx.permissions, PERMISSIONS.COA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.COA_CREATE_EDIT_NEST);

  if (!canViewCoa) {
    redirect("/dashboard");
  }

  const canEdit = hasPermission(
    ctx.permissions,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  );

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const asOf = balanceAsOfForFiscalYear(fiscalYear);

  const [accountCount, accounts] = await Promise.all([
    countAccounts(ctx.organizationId),
    listAccountsTree(ctx.organizationId, { asOf }),
  ]);

  const templates = listCoaTemplates().map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Chart of Accounts"
        description={`Balances as of ${asOf.toISOString().slice(0, 10)} for ${fiscalYear.name}. Hierarchical tree-grid with unlimited nesting.`}
      />

      {accountCount === 0 ? (
        <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
          <CardHeader>
            <CardTitle className="font-heading">Seed a template</CardTitle>
            <CardDescription>
              Choose Standard SME, Service Business, or Retail/Trading. System
              accounts (AR/AP, Tax Payable, Undeposited Funds, Retained Earnings)
              are flagged automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canEdit ? (
              <SeedCoaForm templates={templates} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No accounts yet. Ask a Chief Accountant or Accountant to seed the
                chart (`coa:create_edit_nest`).
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
            <CardHeader>
              <CardTitle className="font-heading">Accounts tree</CardTitle>
              <CardDescription>
                {accountCount} account{accountCount === 1 ? "" : "s"} · click an
                account to open its dashboard · expand / collapse · search keeps
                ancestor rows visible
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AccountsTreeGrid accounts={accounts} canEdit={canEdit} />
            </CardContent>
          </Card>

          {canEdit ? (
            <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
              <CardHeader>
                <CardTitle className="font-heading">Add account</CardTitle>
                <CardDescription>
                  Nest under a same-category parent for Head → Sub-head →
                  Sub-sub-head depth.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreateAccountForm accounts={accounts} />
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}

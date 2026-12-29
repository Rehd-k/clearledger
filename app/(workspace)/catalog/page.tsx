import { redirect } from "next/navigation";

import { CatalogItemsTable } from "@/components/master-data/catalog-items-table";
import { CreateCatalogItemForm } from "@/components/master-data/create-catalog-item-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantContext } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { listAccountOptions } from "@/lib/services/accountOptions";
import { listCatalogItems } from "@/lib/services/catalogItemService";
import { listTaxRates } from "@/lib/services/taxRateService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function CatalogPage() {
  const ctx = await requireTenantContext();

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_MANAGE);

  if (!canView) {
    redirect("/dashboard");
  }

  const canManage = hasPermission(
    ctx.permissions,
    PERMISSIONS.MASTER_DATA_MANAGE,
  );

  const [items, incomeAccounts, expenseAccounts, taxRates] = await Promise.all([
    listCatalogItems(ctx.organizationId),
    listAccountOptions(ctx.organizationId, {
      categories: ["REVENUE"],
      postableOnly: true,
    }),
    listAccountOptions(ctx.organizationId, {
      categories: ["EXPENSE"],
      postableOnly: true,
    }),
    listTaxRates(ctx.organizationId),
  ]);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Catalog</h1>
        <p className="text-muted-foreground">
          Products and services mapped to Income/Expense GL sub-heads with an
          optional default tax rate.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Items</CardTitle>
          <CardDescription>
            {items.length} item{items.length === 1 ? "" : "s"} · searchable
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CatalogItemsTable items={items} />
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Add catalog item</CardTitle>
            <CardDescription>
              Income accounts must be postable REVENUE leaves; expense accounts
              must be postable EXPENSE leaves.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateCatalogItemForm
              incomeAccounts={incomeAccounts}
              expenseAccounts={expenseAccounts}
              taxRates={taxRates}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

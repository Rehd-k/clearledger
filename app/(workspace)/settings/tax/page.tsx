import { redirect } from "next/navigation";

import { CreateTaxRateForm } from "@/components/master-data/create-tax-rate-form";
import { TaxRatesTable } from "@/components/master-data/tax-rates-table";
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
import { listTaxRates } from "@/lib/services/taxRateService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function TaxRatesPage() {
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

  const [rates, liabilityAccounts, assetAccounts] = await Promise.all([
    listTaxRates(ctx.organizationId),
    listAccountOptions(ctx.organizationId, {
      categories: ["LIABILITY"],
      postableOnly: true,
    }),
    listAccountOptions(ctx.organizationId, {
      categories: ["ASSET"],
      postableOnly: true,
    }),
  ]);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Tax rates</h1>
        <p className="text-muted-foreground">
          VAT is added to invoice and bill totals. WHT is withheld: vendor bills
          credit WHT Payable, and customer receipts debit WHT Receivable.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Configured rates</CardTitle>
          <CardDescription>
            {rates.length} rate{rates.length === 1 ? "" : "s"} · searchable
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TaxRatesTable rates={rates} />
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Add tax rate</CardTitle>
            <CardDescription>
              VAT: 2200 Tax Payable and 1210 Tax Receivable. WHT: 2210 WHT
              Payable and 1220 WHT Receivable.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateTaxRateForm
              liabilityAccounts={liabilityAccounts}
              assetAccounts={assetAccounts}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

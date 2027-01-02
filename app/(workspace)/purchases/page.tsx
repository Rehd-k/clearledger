import { redirect } from "next/navigation";

import { BillsTable } from "@/components/purchases/bills-table";
import { RecordBillForm } from "@/components/purchases/record-bill-form";
import { RecordDisbursementForm } from "@/components/purchases/record-disbursement-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireTenantContext } from "@/lib/auth/session";
import { resolveWorkspaceFiscalYear } from "@/lib/fiscal-year/workspace";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { listAccountOptions } from "@/lib/services/accountOptions";
import { listCatalogItems } from "@/lib/services/catalogItemService";
import { listContacts } from "@/lib/services/contactService";
import { listPayments } from "@/lib/services/paymentService";
import { listTaxRates } from "@/lib/services/taxRateService";
import { listVendorBills } from "@/lib/services/vendorBillService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function PurchasesPage() {
  const ctx = await requireTenantContext();

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.PURCHASES_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.PURCHASES_BILLS_AND_PAY);

  if (!canView) {
    redirect("/dashboard");
  }

  const canManagePermission = hasPermission(
    ctx.permissions,
    PERMISSIONS.PURCHASES_BILLS_AND_PAY,
  );

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const range = { from: fiscalYear.startDate, to: fiscalYear.endDate };
  const canManage = canManagePermission && !fiscalYear.isLocked;

  const [
    bills,
    payments,
    contacts,
    catalogItems,
    taxRates,
    expenseAccounts,
    bankAccounts,
  ] = await Promise.all([
    listVendorBills(ctx.organizationId, range),
    listPayments(ctx.organizationId, "DISBURSEMENT", range),
    listContacts(ctx.organizationId),
    listCatalogItems(ctx.organizationId),
    listTaxRates(ctx.organizationId),
    listAccountOptions(ctx.organizationId, {
      categories: ["EXPENSE"],
      postableOnly: true,
    }),
    listAccountOptions(ctx.organizationId, {
      categories: ["ASSET"],
      postableOnly: true,
    }),
  ]);

  const vendors = contacts.filter(
    (c) => c.contactType === "VENDOR" || c.contactType === "BOTH",
  );
  const openBills = bills.filter(
    (bill) => bill.status === "ISSUED" || bill.status === "PARTIAL",
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Purchases</h1>
        <p className="text-muted-foreground">
          {fiscalYear.name} vendor bills and disbursements (Dr Expense + Tax /
          Cr AP).
        </p>
      </div>

      <Tabs defaultValue="bills">
        <TabsList>
          <TabsTrigger value="bills">Bills</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          {canManage ? <TabsTrigger value="record">Record bill</TabsTrigger> : null}
          {canManage ? <TabsTrigger value="pay">Pay</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="bills" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Vendor bills</CardTitle>
              <CardDescription>
                {bills.length} bill{bills.length === 1 ? "" : "s"} · click
                number for PDF
              </CardDescription>
            </CardHeader>
            <CardContent>
              <BillsTable bills={bills} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Disbursements</CardTitle>
              <CardDescription>
                {payments.length} payment{payments.length === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {payments.length ? (
                payments.map((payment) => (
                  <div
                    key={payment.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b py-2"
                  >
                    <span>
                      {payment.paymentNumber} · {payment.contactName} ·{" "}
                      {payment.paymentDate}
                    </span>
                    <span className="tabular-nums">{payment.amount}</span>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground">No payments yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canManage ? (
          <TabsContent value="record" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Record vendor bill</CardTitle>
                <CardDescription>
                  VAT increases the bill. Optional WHT reduces the amount
                  payable and credits WHT Payable.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecordBillForm
                  vendors={vendors}
                  catalogItems={catalogItems}
                  expenseAccounts={expenseAccounts}
                  taxRates={taxRates}
                />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canManage ? (
          <TabsContent value="pay" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Record payment</CardTitle>
                <CardDescription>Dr AP / Cr Bank with allocations</CardDescription>
              </CardHeader>
              <CardContent>
                <RecordDisbursementForm
                  vendors={vendors}
                  openBills={openBills}
                  bankAccounts={bankAccounts}
                />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

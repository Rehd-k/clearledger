import { redirect } from "next/navigation";

import { InvoicesTable } from "@/components/sales/invoices-table";
import { IssueInvoiceForm } from "@/components/sales/issue-invoice-form";
import { RecordReceiptForm } from "@/components/sales/record-receipt-form";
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
import { listArAging, listInvoices } from "@/lib/services/invoiceService";
import { listPayments } from "@/lib/services/paymentService";
import { listTaxRates } from "@/lib/services/taxRateService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function SalesPage() {
  const ctx = await requireTenantContext();

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.SALES_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.SALES_INVOICE_AND_RECEIPT);

  if (!canView) {
    redirect("/dashboard");
  }

  const canManagePermission = hasPermission(
    ctx.permissions,
    PERMISSIONS.SALES_INVOICE_AND_RECEIPT,
  );

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const range = { from: fiscalYear.startDate, to: fiscalYear.endDate };
  const canManage = canManagePermission && !fiscalYear.isLocked;

  const [
    invoices,
    aging,
    receipts,
    contacts,
    catalogItems,
    taxRates,
    incomeAccounts,
    bankAccounts,
  ] = await Promise.all([
    listInvoices(ctx.organizationId, range),
    listArAging(ctx.organizationId),
    listPayments(ctx.organizationId, "RECEIPT", range),
    listContacts(ctx.organizationId),
    listCatalogItems(ctx.organizationId),
    listTaxRates(ctx.organizationId),
    listAccountOptions(ctx.organizationId, {
      categories: ["REVENUE"],
      postableOnly: true,
    }),
    listAccountOptions(ctx.organizationId, {
      categories: ["ASSET"],
      postableOnly: true,
    }),
  ]);

  const customers = contacts.filter(
    (c) => c.contactType === "CUSTOMER" || c.contactType === "BOTH",
  );
  const openInvoices = invoices.filter(
    (invoice) => invoice.status === "ISSUED" || invoice.status === "PARTIAL",
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Sales</h1>
        <p className="text-muted-foreground">
          {fiscalYear.name} invoices and receipts (Dr AR / Cr Revenue + Tax).
          Open balances still feed AR aging across years.
        </p>
      </div>

      <Tabs defaultValue="invoices">
        <TabsList>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="aging">AR aging</TabsTrigger>
          <TabsTrigger value="receipts">Receipts</TabsTrigger>
          {canManage ? <TabsTrigger value="issue">Issue</TabsTrigger> : null}
          {canManage ? <TabsTrigger value="receive">Receive</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="invoices" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>
                {invoices.length} document{invoices.length === 1 ? "" : "s"} ·
                click number for PDF
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvoicesTable invoices={invoices} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="aging" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>AR aging</CardTitle>
              <CardDescription>
                Open invoices sorted by due date · {aging.length} outstanding
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvoicesTable invoices={aging} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receipts" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Receipts</CardTitle>
              <CardDescription>
                {receipts.length} receipt{receipts.length === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {receipts.length ? (
                receipts.map((receipt) => (
                  <div
                    key={receipt.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b py-2"
                  >
                    <span>
                      <a
                        className="font-medium underline-offset-2 hover:underline"
                        href={`/api/pdf/receipt/${receipt.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {receipt.paymentNumber}
                      </a>{" "}
                      · {receipt.contactName} · {receipt.paymentDate}
                    </span>
                    <span className="tabular-nums">
                      Cash {receipt.amount}
                      {receipt.whtAmount !== "0.0000"
                        ? ` · WHT ${receipt.whtAmount}`
                        : ""}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground">No receipts yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canManage ? (
          <TabsContent value="issue" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Issue invoice</CardTitle>
                <CardDescription>
                  VAT is added to the invoice total. Optional WHT is withheld on
                  receipt and posted to WHT Receivable.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <IssueInvoiceForm
                  customers={customers}
                  catalogItems={catalogItems}
                  incomeAccounts={incomeAccounts}
                  taxRates={taxRates}
                />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canManage ? (
          <TabsContent value="receive" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Record receipt</CardTitle>
                <CardDescription>
                  Partial or full allocation · cash is net of WHT · Dr Bank +
                  WHT Receivable / Cr AR
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecordReceiptForm
                  customers={customers}
                  openInvoices={openInvoices}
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

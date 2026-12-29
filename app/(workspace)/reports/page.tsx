import Link from "next/link";
import { redirect } from "next/navigation";

import { AnalyticsCharts } from "@/components/reports/analytics-charts";
import { StatementTable } from "@/components/reports/statement-table";
import { Badge } from "@/components/ui/badge";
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
import { hasAnyPermission, hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  buildApAgingReport,
  buildArAgingReport,
} from "@/lib/services/agingService";
import {
  buildAnalytics,
  buildBalanceSheet,
  buildCashFlow,
  buildProfitAndLoss,
  buildTrialBalance,
} from "@/lib/services/reportService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

type PageProps = {
  searchParams: Promise<{ from?: string; to?: string; variant?: string }>;
};

function parseDateParam(value: string | undefined, fallback: Date): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  return fallback;
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export default async function ReportsPage({ searchParams }: PageProps) {
  const ctx = await requireTenantContext();
  const params = await searchParams;

  const canStatements = hasPermission(
    ctx.permissions,
    PERMISSIONS.REPORTS_FINANCIAL_STATEMENTS,
  );
  const canLimited = hasPermission(ctx.permissions, PERMISSIONS.REPORTS_LIMITED);
  const canAging = hasPermission(ctx.permissions, PERMISSIONS.REPORTS_AGING);
  const canPayroll = hasPermission(ctx.permissions, PERMISSIONS.REPORTS_PAYROLL);
  const canExport = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.REPORTS_FINANCIAL_STATEMENTS,
  ]);

  const canView = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.REPORTS_FINANCIAL_STATEMENTS,
    PERMISSIONS.REPORTS_LIMITED,
    PERMISSIONS.REPORTS_AGING,
    PERMISSIONS.REPORTS_PAYROLL,
    PERMISSIONS.REPORTS_EXPORT,
  ]);
  if (!canView) {
    redirect("/dashboard");
  }

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const today = new Date();
  const defaultTo =
    fiscalYear.id === fiscalYear.currentId
      ? new Date(
          Date.UTC(
            today.getUTCFullYear(),
            today.getUTCMonth(),
            today.getUTCDate(),
          ),
        )
      : fiscalYear.endDate;
  const from = parseDateParam(params.from, fiscalYear.startDate);
  const to = parseDateParam(params.to, defaultTo);
  const fromIso = toIso(from);
  const toIsoDate = toIso(to);
  const variant =
    params.variant === "UNADJUSTED" ? "UNADJUSTED" : "ADJUSTED";
  const fyStart = fiscalYear.startDate;

  const showFull = canStatements || canLimited;
  const showAging = canAging || canStatements;

  const [tb, pnl, bs, cf, analytics, arAging, apAging] = await Promise.all([
    showFull
      ? buildTrialBalance(ctx.organizationId, to, variant)
      : Promise.resolve(null),
    showFull
      ? buildProfitAndLoss(ctx.organizationId, { from, to })
      : Promise.resolve(null),
    canStatements
      ? buildBalanceSheet(ctx.organizationId, to, fyStart)
      : Promise.resolve(null),
    canStatements
      ? buildCashFlow(ctx.organizationId, { from, to })
      : Promise.resolve(null),
    canStatements
      ? buildAnalytics(ctx.organizationId, { from, to })
      : Promise.resolve(null),
    showAging
      ? buildArAgingReport(ctx.organizationId, to)
      : Promise.resolve(null),
    showAging
      ? buildApAgingReport(ctx.organizationId, to)
      : Promise.resolve(null),
  ]);

  const exportQuery = `from=${fromIso}&to=${toIsoDate}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
          <p className="text-muted-foreground">
            Defaults to {fiscalYear.name}. Statutory statements from posted
            journals only — charts and exports reconcile to the Trial Balance.
          </p>
        </div>
        {canExport ? (
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/reports/xlsx?${exportQuery}`}
              className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
            >
              Download XLSX
            </a>
            <a
              href={`/api/reports/pack?${exportQuery}`}
              className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
            >
              Report pack PDF
            </a>
          </div>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Period</CardTitle>
          <CardDescription>
            Date range drives P&amp;L, cash flow, and analytics. Trial Balance
            and Balance Sheet are as-of the end date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">From</span>
              <input
                type="date"
                name="from"
                defaultValue={fromIso}
                className="block h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">To</span>
              <input
                type="date"
                name="to"
                defaultValue={toIsoDate}
                className="block h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              />
            </label>
            {showFull ? (
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">TB variant</span>
                <select
                  name="variant"
                  defaultValue={variant}
                  className="block h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                >
                  <option value="ADJUSTED">Adjusted</option>
                  <option value="UNADJUSTED">Unadjusted</option>
                </select>
              </label>
            ) : null}
            <button
              type="submit"
              className="inline-flex h-8 items-center rounded-lg bg-foreground px-3 text-sm text-background"
            >
              Refresh
            </button>
          </form>
        </CardContent>
      </Card>

      <Tabs
        defaultValue={
          showFull ? "trial" : showAging ? "aging" : canPayroll ? "payroll" : "trial"
        }
      >
        <TabsList>
          {showFull ? <TabsTrigger value="trial">Trial Balance</TabsTrigger> : null}
          {showFull ? <TabsTrigger value="pnl">P&amp;L</TabsTrigger> : null}
          {canStatements ? (
            <TabsTrigger value="balance">Balance Sheet</TabsTrigger>
          ) : null}
          {canStatements ? (
            <TabsTrigger value="cash">Cash Flow</TabsTrigger>
          ) : null}
          {showAging ? <TabsTrigger value="aging">Aging</TabsTrigger> : null}
          {canStatements ? (
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          ) : null}
          {canPayroll ? <TabsTrigger value="payroll">Payroll</TabsTrigger> : null}
        </TabsList>

        {tb ? (
          <TabsContent value="trial" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Trial Balance · {tb.variant}
                  <Badge variant={tb.balanced ? "secondary" : "destructive"}>
                    {tb.balanced ? "Balanced" : "Out of balance"}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  As of {tb.asOf} · Debits {tb.totalDebit} · Credits{" "}
                  {tb.totalCredit}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Code</th>
                        <th className="py-2 pr-3 font-medium">Account</th>
                        <th className="py-2 pr-3 font-medium text-right">
                          Debit
                        </th>
                        <th className="py-2 font-medium text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tb.lines.map((line) => (
                        <tr key={line.accountId} className="border-b last:border-0">
                          <td className="py-1.5 pr-3">
                            <Link
                              href={`/accounts/${line.accountId}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {line.code}
                            </Link>
                          </td>
                          <td className="py-1.5 pr-3">
                            <Link
                              href={`/accounts/${line.accountId}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {line.name}
                            </Link>
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">
                            {line.debit}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {line.credit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-medium">
                        <td className="pt-3" colSpan={2}>
                          Totals
                        </td>
                        <td className="pt-3 text-right tabular-nums">
                          {tb.totalDebit}
                        </td>
                        <td className="pt-3 text-right tabular-nums">
                          {tb.totalCredit}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {pnl ? (
          <TabsContent value="pnl" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Profit &amp; Loss</CardTitle>
                <CardDescription>
                  {pnl.from} → {pnl.to} · Net income {pnl.netIncome}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    Revenue · {pnl.totalRevenue}
                  </h3>
                  <StatementTable lines={pnl.revenue} />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    Expenses · {pnl.totalExpenses}
                  </h3>
                  <StatementTable lines={pnl.expenses} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {bs ? (
          <TabsContent value="balance" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Balance Sheet
                  <Badge variant={bs.balanced ? "secondary" : "destructive"}>
                    {bs.balanced ? "Assets = L+E" : "Does not balance"}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  As of {bs.asOf} · FY from {bs.from} · Assets {bs.totalAssets} ·
                  L+E {bs.liabilitiesAndEquity}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 lg:grid-cols-3">
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    Assets · {bs.totalAssets}
                  </h3>
                  <StatementTable lines={bs.assets} />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    Liabilities · {bs.totalLiabilities}
                  </h3>
                  <StatementTable lines={bs.liabilities} />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    Equity · {bs.totalEquity}
                  </h3>
                  <StatementTable lines={bs.equity} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {cf ? (
          <TabsContent value="cash" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Cash Flow (Indirect)
                  <Badge variant={cf.reconciled ? "secondary" : "outline"}>
                    {cf.reconciled
                      ? "Reconciles to cash"
                      : "Model vs cash delta differs"}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {cf.from} → {cf.to} · Opening {cf.openingCash} · Closing{" "}
                  {cf.closingCash} · Net change {cf.netCashChange}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Section</th>
                        <th className="py-2 pr-3 font-medium">Line</th>
                        <th className="py-2 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cf.lines.map((line) => (
                        <tr key={line.key} className="border-b last:border-0">
                          <td className="py-1.5 pr-3 capitalize">
                            {line.section}
                          </td>
                          <td className="py-1.5 pr-3">{line.label}</td>
                          <td className="py-1.5 text-right tabular-nums">
                            {line.amount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {arAging && apAging ? (
          <TabsContent value="aging" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>AR Aging</CardTitle>
                <CardDescription>
                  As of {arAging.asOf} · Total {arAging.total}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-5 text-sm">
                  <div>Current {arAging.buckets.current}</div>
                  <div>1–30 {arAging.buckets.days1to30}</div>
                  <div>31–60 {arAging.buckets.days31to60}</div>
                  <div>61–90 {arAging.buckets.days61to90}</div>
                  <div>90+ {arAging.buckets.days90plus}</div>
                </div>
                <AgingRowsTable rows={arAging.rows} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>AP Aging</CardTitle>
                <CardDescription>
                  As of {apAging.asOf} · Total {apAging.total}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-5 text-sm">
                  <div>Current {apAging.buckets.current}</div>
                  <div>1–30 {apAging.buckets.days1to30}</div>
                  <div>31–60 {apAging.buckets.days31to60}</div>
                  <div>61–90 {apAging.buckets.days61to90}</div>
                  <div>90+ {apAging.buckets.days90plus}</div>
                </div>
                <AgingRowsTable rows={apAging.rows} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {analytics ? (
          <TabsContent value="analytics" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Executive analytics</CardTitle>
                <CardDescription>
                  Recharts views for {analytics.from} → {analytics.to}. Expense
                  labels open the account dashboard.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AnalyticsCharts analytics={analytics} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canPayroll ? (
          <TabsContent value="payroll" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Payroll reports</CardTitle>
                <CardDescription>
                  Detailed payslips live under Payroll. Statutory financials
                  include summarised wage journals only.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <a
                  href="/payroll"
                  className="text-sm underline-offset-2 hover:underline"
                >
                  Open payroll module →
                </a>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

function AgingRowsTable({
  rows,
}: {
  rows: Array<{
    id: string;
    documentNumber: string;
    contactCode: string;
    contactName: string;
    dueDate: string;
    daysOutstanding: number;
    bucket: string;
    balanceDue: string;
  }>;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No open balances.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Document</th>
            <th className="py-2 pr-3 font-medium">Contact</th>
            <th className="py-2 pr-3 font-medium">Due</th>
            <th className="py-2 pr-3 font-medium text-right">Days</th>
            <th className="py-2 pr-3 font-medium">Bucket</th>
            <th className="py-2 font-medium text-right">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b last:border-0">
              <td className="py-1.5 pr-3">{row.documentNumber}</td>
              <td className="py-1.5 pr-3">
                {row.contactCode} · {row.contactName}
              </td>
              <td className="py-1.5 pr-3">{row.dueDate}</td>
              <td className="py-1.5 pr-3 text-right">{row.daysOutstanding}</td>
              <td className="py-1.5 pr-3">{row.bucket}</td>
              <td className="py-1.5 text-right tabular-nums">{row.balanceDue}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

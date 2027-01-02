import Link from "next/link";

import { AccountDashboardCharts } from "@/components/accounts/account-dashboard-charts";
import { AccountLedgerTable } from "@/components/accounts/account-ledger-table";
import { EditAccountClassificationForm } from "@/components/accounts/edit-account-classification-form";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  AccountCounterpartDto,
  AccountDashboardDto,
} from "@/lib/services/accountDashboardService";

type Props = {
  dashboard: AccountDashboardDto;
  canOpenJournals: boolean;
  canEdit?: boolean;
};

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="surface-panel-tint px-4 py-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-2 font-heading text-2xl font-semibold tabular-nums">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function CounterpartTable({
  rows,
  emptyLabel,
  dateQuery,
}: {
  rows: AccountCounterpartDto[];
  emptyLabel: string;
  dateQuery: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Account</th>
            <th className="py-2 pr-3 font-medium">Last date</th>
            <th className="py-2 pr-3 font-medium text-right">Lines</th>
            <th className="py-2 font-medium text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.accountId} className="border-b last:border-0">
              <td className="py-1.5 pr-3">
                <Link
                  href={`/accounts/${row.accountId}${dateQuery}`}
                  className="underline-offset-2 hover:underline"
                >
                  <span className="text-muted-foreground">{row.code}</span>{" "}
                  {row.name}
                </Link>
              </td>
              <td className="py-1.5 pr-3 font-mono text-xs">{row.lastDate}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">
                {row.lineCount}
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums">
                {row.amount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AccountDashboard({
  dashboard,
  canOpenJournals,
  canEdit = false,
}: Props) {
  const { account } = dashboard;
  const dateQuery = `?from=${dashboard.from}&to=${dashboard.to}`;
  const hasChildren = dashboard.children.length > 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${account.code} · ${account.name}`}
        description={`${account.category} · normal ${account.normalBalance.toLowerCase()} · ${dashboard.from} → ${dashboard.to} · ${dashboard.currency}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/accounts"
              className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
            >
              Chart of accounts
            </Link>
            <Link
              href={`/canvas?focus=${account.id}`}
              className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
            >
              Canvas
            </Link>
            {canOpenJournals ? (
              <Link
                href="/journals"
                className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
              >
                Journals
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/accounts" className="text-muted-foreground hover:underline">
          Accounts
        </Link>
        {dashboard.breadcrumbs.map((crumb, index) => (
          <span key={crumb.id} className="flex items-center gap-2">
            <span className="text-muted-foreground">/</span>
            {index === dashboard.breadcrumbs.length - 1 ? (
              <span className="font-medium">
                {crumb.code} {crumb.name}
              </span>
            ) : (
              <Link
                href={`/accounts/${crumb.id}${dateQuery}`}
                className="hover:underline"
              >
                {crumb.code} {crumb.name}
              </Link>
            )}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{account.category}</Badge>
        {account.subCategory ? (
          <Badge variant="outline">{account.subCategory}</Badge>
        ) : null}
        {account.isSystemAccount ? <Badge variant="outline">System</Badge> : null}
        {!account.allowDirectPosting ? (
          <Badge variant="outline">Header · rolled up</Badge>
        ) : null}
        {hasChildren ? (
          <Badge variant="outline">
            {dashboard.children.length} sub-account
            {dashboard.children.length === 1 ? "" : "s"}
          </Badge>
        ) : null}
      </div>

      {canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>IFRS classification</CardTitle>
            <CardDescription>
              Liquidity, cash-flow, and income classes drive the statement of
              financial position, income statement, and cash flows.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EditAccountClassificationForm account={account} />
          </CardContent>
        </Card>
      ) : null}

      {account.description ? (
        <p className="max-w-3xl text-sm text-muted-foreground">
          {account.description}
        </p>
      ) : null}

      <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
        <CardHeader>
          <CardTitle className="font-heading">Period</CardTitle>
          <CardDescription>
            Opening is the signed rolled balance the day before From. Closing is
            as of To. Money in and money out follow this account&apos;s normal
            side.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">From</span>
              <input
                type="date"
                name="from"
                defaultValue={dashboard.from}
                className="block h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">To</span>
              <input
                type="date"
                name="to"
                defaultValue={dashboard.to}
                className="block h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-8 items-center rounded-lg bg-foreground px-3 text-sm text-background"
            >
              Refresh
            </button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi label="Opening" value={dashboard.openingBalance} />
        <Kpi label="Money in" value={dashboard.moneyIn} hint={`Debit ${dashboard.periodDebit} · Credit ${dashboard.periodCredit}`} />
        <Kpi label="Money out" value={dashboard.moneyOut} />
        <Kpi label="Net movement" value={dashboard.netMovement} />
        <Kpi label="Closing" value={dashboard.closingBalance} />
        <Kpi
          label="Posted lines"
          value={String(dashboard.lineCount)}
          hint={
            dashboard.ledgerTruncated
              ? "Showing the first 10,000 lines in range"
              : undefined
          }
        />
      </div>

      <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
        <CardHeader>
          <CardTitle className="font-heading">Charts</CardTitle>
          <CardDescription>
            Running balance, monthly in vs out, and counterpart mix for{" "}
            {dashboard.from} → {dashboard.to}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AccountDashboardCharts
            balanceSeries={dashboard.balanceSeries}
            monthly={dashboard.monthly}
            sources={dashboard.sources}
            destinations={dashboard.destinations}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
          <CardHeader>
            <CardTitle className="font-heading">Where it came from</CardTitle>
            <CardDescription>
              Counterpart accounts on journals that increased this account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CounterpartTable
              rows={dashboard.sources}
              emptyLabel="No incoming counterparts in this range."
              dateQuery={dateQuery}
            />
          </CardContent>
        </Card>
        <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
          <CardHeader>
            <CardTitle className="font-heading">Where it went</CardTitle>
            <CardDescription>
              Counterpart accounts on journals that decreased this account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CounterpartTable
              rows={dashboard.destinations}
              emptyLabel="No outgoing counterparts in this range."
              dateQuery={dateQuery}
            />
          </CardContent>
        </Card>
      </div>

      {hasChildren ? (
        <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
          <CardHeader>
            <CardTitle className="font-heading">Sub-accounts</CardTitle>
            <CardDescription>
              Rolled balances as of {dashboard.to}. Open a child for its own
              dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Account</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium text-right">Debit</th>
                    <th className="py-2 pr-3 font-medium text-right">Credit</th>
                    <th className="py-2 font-medium text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.children.map((child) => (
                    <tr key={child.id} className="border-b last:border-0">
                      <td className="py-1.5 pr-3">
                        <Link
                          href={`/accounts/${child.id}${dateQuery}`}
                          className="underline-offset-2 hover:underline"
                        >
                          <span className="text-muted-foreground">
                            {child.code}
                          </span>{" "}
                          {child.name}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-3">{child.category}</td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                        {child.rolledDebit}
                      </td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                        {child.rolledCredit}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums">
                        {child.signedBalance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {dashboard.bankAccounts.length > 0 ? (
        <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
          <CardHeader>
            <CardTitle className="font-heading">Linked bank accounts</CardTitle>
            <CardDescription>
              Cash GL links for this account and its descendants.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dashboard.bankAccounts.map((bank) => (
              <div
                key={bank.id}
                className="flex flex-col gap-1 rounded-lg border px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium">{bank.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {bank.bankName || "Bank"}
                    {bank.accountNumber ? ` · ${bank.accountNumber}` : ""} ·{" "}
                    {bank.glAccountCode} {bank.glAccountName}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="font-mono text-sm tabular-nums">
                    {bank.glBalance} {bank.currency}
                  </p>
                  <Link
                    href="/banking"
                    className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
                  >
                    Banking
                  </Link>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8">
        <CardHeader>
          <CardTitle className="font-heading">Ledger</CardTitle>
          <CardDescription>
            Posted lines from {dashboard.from} to {dashboard.to}, with running
            balance from the opening amount.
            {hasChildren
              ? " Parent totals include descendant postings."
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AccountLedgerTable
            lines={dashboard.ledger}
            showPostedAccount={hasChildren || !account.allowDirectPosting}
          />
        </CardContent>
      </Card>
    </div>
  );
}

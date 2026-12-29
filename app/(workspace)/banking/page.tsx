import Link from "next/link";
import { redirect } from "next/navigation";

import { CreateBankAccountForm } from "@/components/banking/create-bank-account-form";
import { PdfStatementImport } from "@/components/banking/pdf-statement-import";
import { ReconciliationWorkspace } from "@/components/banking/reconciliation-workspace";
import { StartReconciliationForm } from "@/components/banking/start-reconciliation-form";
import { StatementImportForm } from "@/components/banking/statement-import-form";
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
import { listAccountOptions } from "@/lib/services/accountOptions";
import {
  listBankAccounts,
  listUnlinkedCashGlOptions,
} from "@/lib/services/bankAccountService";
import {
  getReconciliation,
  listReconciliations,
  listUnreconciledJournalLines,
} from "@/lib/services/reconciliationService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

const BANKING_TABS = new Set([
  "accounts",
  "history",
  "start",
  "import",
  "workspace",
]);

type PageProps = {
  searchParams: Promise<{ recon?: string; tab?: string }>;
};

export default async function BankingPage({ searchParams }: PageProps) {
  const ctx = await requireTenantContext();
  const params = await searchParams;

  const canView = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.BANKING_VIEW,
    PERMISSIONS.BANKING_DRAFT,
    PERMISSIONS.BANKING_RECONCILE,
  ]);
  if (!canView) {
    redirect("/dashboard");
  }

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const canDraft =
    !fiscalYear.isLocked &&
    hasAnyPermission(ctx.permissions, [
      PERMISSIONS.BANKING_DRAFT,
      PERMISSIONS.BANKING_RECONCILE,
    ]);
  const canReconcile =
    !fiscalYear.isLocked &&
    hasPermission(ctx.permissions, PERMISSIONS.BANKING_RECONCILE);

  const [bankAccounts, unlinkedGl, reconciliations, offsetAccounts] =
    await Promise.all([
      listBankAccounts(ctx.organizationId),
      listUnlinkedCashGlOptions(ctx.organizationId),
      listReconciliations(ctx.organizationId),
      listAccountOptions(ctx.organizationId, {
        postableOnly: true,
      }),
    ]);

  let activeRecon = null as Awaited<ReturnType<typeof getReconciliation>> | null;
  let unreconciledLines: Awaited<
    ReturnType<typeof listUnreconciledJournalLines>
  > = [];

  const reconId =
    params.recon ||
    reconciliations.find((r) => r.status === "OPEN")?.id ||
    null;

  if (reconId) {
    try {
      activeRecon = await getReconciliation(ctx.organizationId, reconId);
      unreconciledLines = await listUnreconciledJournalLines(
        ctx.organizationId,
        activeRecon.glAccountId,
      );
    } catch {
      activeRecon = null;
    }
  }

  const requestedTab =
    params.tab && BANKING_TABS.has(params.tab) ? params.tab : null;
  const defaultTab =
    requestedTab ?? (activeRecon ? "workspace" : "accounts");

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Banking</h1>
        <p className="text-muted-foreground">
          {fiscalYear.name}: link cash GL accounts, upload statements, extract
          transactions, and post them into the accounts.
        </p>
      </div>

      <Tabs
        key={`${defaultTab}:${reconId ?? "none"}:${params.tab ?? ""}`}
        defaultValue={defaultTab}
      >
        <TabsList>
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="history">Reconciliations</TabsTrigger>
          {canDraft ? <TabsTrigger value="start">Start</TabsTrigger> : null}
          {canDraft ? <TabsTrigger value="import">Import</TabsTrigger> : null}
          <TabsTrigger value="workspace">Workspace</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Bank accounts</CardTitle>
              <CardDescription>
                1:1 with postable cash/bank asset GL accounts ·{" "}
                {bankAccounts.length} linked
              </CardDescription>
            </CardHeader>
            <CardContent>
              {bankAccounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No bank accounts yet.
                </p>
              ) : (
                <div className="overflow-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="p-2 font-medium">Name</th>
                        <th className="p-2 font-medium">GL</th>
                        <th className="p-2 font-medium">Bank</th>
                        <th className="p-2 text-right font-medium">
                          GL balance
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {bankAccounts.map((a) => (
                        <tr key={a.id} className="border-b last:border-0">
                          <td className="p-2">
                            <Link
                              href={`/accounts/${a.glAccountId}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {a.name}
                            </Link>
                          </td>
                          <td className="p-2 font-mono text-xs">
                            <Link
                              href={`/accounts/${a.glAccountId}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {a.glAccountCode} · {a.glAccountName}
                            </Link>
                          </td>
                          <td className="p-2 text-muted-foreground">
                            {a.bankName || "—"}
                            {a.accountNumber ? ` · ${a.accountNumber}` : ""}
                          </td>
                          <td className="p-2 text-right font-mono tabular-nums">
                            {a.glBalance}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {canReconcile ? (
            <Card>
              <CardHeader>
                <CardTitle>Link bank account</CardTitle>
                <CardDescription>
                  Choose an unlinked cash/bank GL leaf
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreateBankAccountForm glOptions={unlinkedGl} />
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Reconciliation history</CardTitle>
              <CardDescription>
                Open and completed statement reconciliations
              </CardDescription>
            </CardHeader>
            <CardContent>
              {reconciliations.length === 0 ? (
                <p className="text-sm text-muted-foreground">None yet.</p>
              ) : (
                <div className="overflow-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="p-2 font-medium">Date</th>
                        <th className="p-2 font-medium">Account</th>
                        <th className="p-2 font-medium">Status</th>
                        <th className="p-2 text-right font-medium">Ending</th>
                        <th className="p-2 text-right font-medium">Variance</th>
                        <th className="p-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {reconciliations.map((r) => (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="p-2">{r.statementDate}</td>
                          <td className="p-2">{r.bankAccountName}</td>
                          <td className="p-2">{r.status}</td>
                          <td className="p-2 text-right font-mono tabular-nums">
                            {r.endingBalance}
                          </td>
                          <td className="p-2 text-right font-mono tabular-nums">
                            {r.variance}
                          </td>
                          <td className="p-2">
                            <Link
                              href={`/banking?recon=${r.id}`}
                              className="text-sm underline-offset-4 hover:underline"
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canDraft ? (
          <TabsContent value="start" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Start reconciliation</CardTitle>
                <CardDescription>
                  Enter statement starting and ending balances
                </CardDescription>
              </CardHeader>
              <CardContent>
                <StartReconciliationForm bankAccounts={bankAccounts} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canDraft ? (
          <TabsContent value="import" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Import statement</CardTitle>
                <CardDescription>
                  Upload a PDF to extract transactions, review the accounts, then
                  post. CSV and OFX/QFX are still supported
                  {activeRecon
                    ? ` · attaching to open recon ${activeRecon.statementDate}`
                    : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                <PdfStatementImport
                  bankAccounts={bankAccounts}
                  offsetAccounts={offsetAccounts}
                  reconciliationId={activeRecon?.id}
                  defaultBankAccountId={activeRecon?.bankAccountId}
                  canReconcile={canReconcile}
                />
                <div className="border-t pt-6">
                  <h3 className="mb-4 text-sm font-medium">CSV or OFX import</h3>
                  <StatementImportForm
                    bankAccounts={bankAccounts}
                    reconciliationId={activeRecon?.id}
                    defaultBankAccountId={activeRecon?.bankAccountId}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        <TabsContent value="workspace" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Reconciliation workspace</CardTitle>
              <CardDescription>
                Split-screen match · statement ↔ unreconciled journal lines
              </CardDescription>
            </CardHeader>
            <CardContent>
              {activeRecon ? (
                <ReconciliationWorkspace
                  reconciliation={activeRecon}
                  unreconciledLines={unreconciledLines}
                  offsetAccounts={offsetAccounts.filter(
                    (account) => account.id !== activeRecon.glAccountId,
                  )}
                  canReconcile={canReconcile}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Start a reconciliation (or open one from history) to use the
                  workspace.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

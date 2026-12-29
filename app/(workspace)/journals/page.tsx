import { redirect } from "next/navigation";

import { GeneralLedgerTable } from "@/components/journals/general-ledger-table";
import { JournalEntriesTable } from "@/components/journals/journal-entries-table";
import { JournalEntryForm } from "@/components/journals/journal-entry-form";
import { PeriodStatusControls } from "@/components/journals/period-status-controls";
import { YearEndCloseWizard } from "@/components/journals/year-end-close-wizard";
import { PageHeader } from "@/components/layout/page-header";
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
import { listAccountsTree } from "@/lib/services/accountService";
import type { AccountDto } from "@/lib/services/accountService";
import {
  listGeneralLedger,
  listJournalEntries,
} from "@/lib/services/journalService";
import { listOpenPeriods } from "@/lib/services/periodService";
import {
  listFiscalYears,
  previewYearEndClose,
  type ClosingPreviewDto,
} from "@/lib/services/yearEndCloseService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

function flattenPostable(nodes: AccountDto[]) {
  const out: {
    id: string;
    code: string;
    name: string;
    category: string;
  }[] = [];
  const walk = (list: AccountDto[]) => {
    for (const node of list) {
      if (node.allowDirectPosting) {
        out.push({
          id: node.id,
          code: node.code,
          name: node.name,
          category: node.category,
        });
      }
      if (node.children.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

export default async function JournalsPage() {
  const ctx = await requireTenantContext();

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.JOURNAL_CREATE_DRAFT) ||
    hasPermission(ctx.permissions, PERMISSIONS.JOURNAL_POST_AND_VOID);

  if (!canView) {
    redirect("/dashboard");
  }

  const canPostPermission = hasPermission(
    ctx.permissions,
    PERMISSIONS.JOURNAL_POST_AND_VOID,
  );
  const canManagePeriods = hasPermission(
    ctx.permissions,
    PERMISSIONS.PERIOD_OPEN_CLOSE_LOCK,
  );

  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const range = { from: fiscalYear.startDate, to: fiscalYear.endDate };
  const canPost = canPostPermission && !fiscalYear.isLocked;

  const [accountsTree, entries, ledger, periods, fiscalYears] =
    await Promise.all([
      listAccountsTree(ctx.organizationId),
      listJournalEntries(ctx.organizationId, range),
      listGeneralLedger(ctx.organizationId, range),
      listOpenPeriods(ctx.organizationId),
      listFiscalYears(ctx.organizationId),
    ]);

  const postableAccounts = flattenPostable(accountsTree);
  const periodRows = periods
    .filter((period) => period.fiscalYearId === fiscalYear.id)
    .map((period) => ({
      id: period.id,
      name: period.name,
      status: period.status,
      fiscalYearName: period.fiscalYear.name,
    }));

  const fyOptions = fiscalYears.map((fy) => ({
    id: fy.id,
    name: fy.name,
    startDate: fy.startDate.toISOString().slice(0, 10),
    endDate: fy.endDate.toISOString().slice(0, 10),
    isClosed: fy.isClosed,
  }));

  const previews: Record<string, ClosingPreviewDto> = {};
  for (const fy of fiscalYears) {
    previews[fy.id] = await previewYearEndClose(ctx.organizationId, fy.id);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Journals"
        description={`Double-entry general ledger for ${fiscalYear.name} (${fiscalYear.startDateIso} → ${fiscalYear.endDateIso}). Balanced lines only; open periods only.`}
      />

      <Tabs defaultValue={fiscalYear.isLocked ? "entries" : "compose"}>
        <TabsList className="bg-muted/70">
          {!fiscalYear.isLocked ? (
            <TabsTrigger value="compose">New entry</TabsTrigger>
          ) : null}
          <TabsTrigger value="entries">Entries</TabsTrigger>
          <TabsTrigger value="ledger">General ledger</TabsTrigger>
          <TabsTrigger value="periods">Periods</TabsTrigger>
        </TabsList>

        {!fiscalYear.isLocked ? (
          <TabsContent value="compose" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Journal entry grid</CardTitle>
                <CardDescription>
                  Multi-line keyboard entry. Debits must equal credits in base
                  currency. Sequence format: JE-YYYY-NNNN.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {postableAccounts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Seed a Chart of Accounts first, and use accounts that allow
                    direct posting.
                  </p>
                ) : canPost ? (
                  <JournalEntryForm accounts={postableAccounts} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Viewing only — posting requires `journal:post_and_void`.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        <TabsContent value="entries" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Posted entries</CardTitle>
              <CardDescription>
                Showing {fiscalYear.name}. Void creates a linked reversing entry;
                originals stay immutable.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <JournalEntriesTable entries={entries} canVoid={canPost} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ledger" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>General ledger</CardTitle>
              <CardDescription>
                Posted lines only (voided originals excluded; reversals appear as
                their own posted lines).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GeneralLedgerTable lines={ledger} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="periods" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Accounting periods</CardTitle>
              <CardDescription>
                Flow: OPEN → SOFT_CLOSED → LOCKED. Soft-closed and locked periods
                reject new posts. LOCKED is final (`period:open_close_lock`).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PeriodStatusControls
                periods={periodRows}
                canManage={canManagePeriods}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Year-end closing wizard</CardTitle>
              <CardDescription>
                Preview P&amp;L sub-heads, post one closing journal into Retained
                Earnings, lock the FY, and open the next calendar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <YearEndCloseWizard
                fiscalYears={fyOptions}
                previews={previews}
                canManage={canManagePeriods}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

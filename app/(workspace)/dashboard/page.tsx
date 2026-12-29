import { requireTenantContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { resolveWorkspaceFiscalYear } from "@/lib/fiscal-year/workspace";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function DashboardPage() {
  const ctx = await requireTenantContext();
  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);

  const [organization, latestAudit, accountCount, journalCount] =
    await Promise.all([
      prisma.organization.findUniqueOrThrow({
        where: { id: ctx.organizationId },
      }),
      prisma.auditLog.findFirst({
        where: { organizationId: ctx.organizationId },
        orderBy: { createdAt: "desc" },
      }),
      prisma.account.count({ where: { organizationId: ctx.organizationId } }),
      prisma.journalEntry.count({
        where: {
          organizationId: ctx.organizationId,
          entryDate: {
            gte: fiscalYear.startDate,
            lte: fiscalYear.endDate,
          },
        },
      }),
    ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description={`Welcome back. Viewing ${fiscalYear.name} for ${organization.name}.`}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="surface-panel-tint px-4 py-4">
          <p className="text-xs font-medium tracking-wide text-primary uppercase">
            Accounts
          </p>
          <p className="mt-2 font-heading text-3xl font-semibold text-primary tabular-nums">
            {accountCount}
          </p>
        </div>
        <div className="surface-panel-tint px-4 py-4">
          <p className="text-xs font-medium tracking-wide text-warm-foreground uppercase">
            Journal entries · {fiscalYear.name}
          </p>
          <p className="mt-2 font-heading text-3xl font-semibold text-warm tabular-nums">
            {journalCount}
          </p>
        </div>
        <div className="surface-panel-tint px-4 py-4">
          <p className="text-xs font-medium tracking-wide uppercase" style={{ color: "var(--cool)" }}>
            Base currency
          </p>
          <p className="mt-2 font-heading text-3xl font-semibold tracking-tight" style={{ color: "var(--cool)" }}>
            {organization.baseCurrency}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="surface-panel-tint border-0 bg-card/90 shadow-sm">
          <CardHeader>
            <CardTitle className="font-heading">Organization</CardTitle>
            <CardDescription>
              Active tenant from your session context.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="text-muted-foreground">Name:</span>{" "}
              {organization.name}
            </p>
            <p>
              <span className="text-muted-foreground">Currency:</span>{" "}
              <span className="font-mono">{organization.baseCurrency}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Role:</span>{" "}
              <span className="chip-cool inline-flex align-middle">
                {ctx.roleName.replaceAll("_", " ")}
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="surface-panel-tint border-0 bg-card/90 shadow-sm">
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div className="space-y-1.5">
              <CardTitle className="font-heading">Latest audit event</CardTitle>
              <CardDescription>
                Append-only AuditLog for this organization.
              </CardDescription>
            </div>
            <Badge
              className={
                latestAudit
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }
            >
              {latestAudit ? "Recorded" : "None"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {latestAudit ? (
              <>
                <p>
                  <span className="text-muted-foreground">Action:</span>{" "}
                  {latestAudit.action}
                </p>
                <p>
                  <span className="text-muted-foreground">Entity:</span>{" "}
                  {latestAudit.entityType} · {latestAudit.entityId}
                </p>
                <p>
                  <span className="text-muted-foreground">At:</span>{" "}
                  <span className="font-mono text-xs">
                    {latestAudit.createdAt.toISOString()}
                  </span>
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">No audit rows yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

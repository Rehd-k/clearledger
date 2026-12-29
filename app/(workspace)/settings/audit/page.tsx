import { Suspense } from "react";
import { redirect } from "next/navigation";

import { ForbiddenProbe } from "@/components/settings/forbidden-probe";
import { Badge } from "@/components/ui/badge";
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
import { prisma } from "@/lib/db/prisma";

export default function AuditLogPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-muted-foreground">
          Append-only mutations for this organization. Forbidden RBAC attempts appear as
          `rbac.forbidden`.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent events</CardTitle>
          <CardDescription>Latest 50 entries.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Suspense fallback={<RecentAuditEventsFallback />}>
            <RecentAuditEvents />
          </Suspense>
        </CardContent>
      </Card>

      <ForbiddenProbe />
    </div>
  );
}

function RecentAuditEventsFallback() {
  return <p className="text-sm text-muted-foreground">Loading recent events…</p>;
}

async function RecentAuditEvents() {
  const ctx = await requireTenantContext();

  if (!hasPermission(ctx.permissions, PERMISSIONS.AUDIT_VIEW_LOGS)) {
    redirect("/dashboard");
  }

  const logs = await prisma.auditLog.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      actor: { select: { name: true, email: true } },
    },
  });

  if (logs.length === 0) {
    return <p className="text-sm text-muted-foreground">No audit rows yet.</p>;
  }

  return (
    <>
      {logs.map((log) => (
        <div key={log.id} className="space-y-1 border-b border-border/70 py-3 last:border-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{log.action}</Badge>
            <span className="text-xs text-muted-foreground">
              {log.createdAt.toISOString()}
            </span>
          </div>
          <p className="text-sm">
            {log.actor.name} · {log.entityType} · {log.entityId}
          </p>
          <p className="text-xs text-muted-foreground">{log.actor.email}</p>
        </div>
      ))}
    </>
  );
}

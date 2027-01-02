import { redirect } from "next/navigation";

import { DemoSeedForm } from "@/components/settings/demo-seed-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantContext } from "@/lib/auth/session";
import { canManageTeam } from "@/lib/permissions/nav";

export const instant = false;

export default async function DataSettingsPage() {
  const ctx = await requireTenantContext();

  if (!canManageTeam(ctx.permissions)) {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Data & tools</h1>
        <p className="text-muted-foreground">
          Org backup export and one-click demo seed. Requires
          `org:manage_users_roles`.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Records retention</CardTitle>
          <CardDescription>
            CAMA 2020 section 375 requires accounting records to be preserved
            for six years from the date they were made. Keep posted journals,
            invoices, bills, bank statements, and backups for at least that
            period.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Backup export</CardTitle>
          <CardDescription>
            Download a full-tenant JSON or CSV pack (no password hashes). Rate
            limited. Pair with nightly `scripts/backup-db.mjs` for PostgreSQL
            dumps.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <a
            href="/api/backup/json"
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-2.5 text-sm hover:bg-muted"
          >
            Download JSON
          </a>
          <a
            href="/api/backup/csv"
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-2.5 text-sm hover:bg-muted"
          >
            Download CSV
          </a>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Seed demo company</CardTitle>
          <CardDescription>
            Populates sample master data and balanced journals for walkthroughs.
            Idempotent on demo codes / journal keys.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DemoSeedForm />
        </CardContent>
      </Card>
    </div>
  );
}

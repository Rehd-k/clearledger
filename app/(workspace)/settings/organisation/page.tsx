import { redirect } from "next/navigation";

import { OrganizationProfileForm } from "@/components/settings/organization-profile-form";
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
import { getOrganizationProfile } from "@/lib/services/organizationProfileService";

export const instant = false;

export default async function OrganisationSettingsPage() {
  const ctx = await requireTenantContext();
  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_MANAGE);
  if (!canView) {
    redirect("/dashboard");
  }

  const profile = await getOrganizationProfile(ctx.organizationId);
  const canEdit = hasPermission(
    ctx.permissions,
    PERMISSIONS.MASTER_DATA_MANAGE,
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Organisation</h1>
        <p className="text-muted-foreground">
          Legal identity, reporting framework, and accounting policies used on
          the IFRS for SMEs financial statements.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reporting profile</CardTitle>
          <CardDescription>
            These details appear on the statement of financial position, income
            statement, and notes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrganizationProfileForm profile={profile} canEdit={canEdit} />
        </CardContent>
      </Card>
    </div>
  );
}

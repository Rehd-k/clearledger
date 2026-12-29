import { redirect } from "next/navigation";

import { ForbiddenProbe } from "@/components/settings/forbidden-probe";
import { InviteMemberForm } from "@/components/settings/invite-member-form";
import { MemberRowActions } from "@/components/settings/member-row-actions";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantContext } from "@/lib/auth/session";
import { canManageTeam } from "@/lib/permissions/nav";
import { listTeamMembers } from "@/lib/services/membershipService";
import { listOrganizationRoles } from "@/lib/services/roleService";

export default async function TeamSettingsPage() {
  const ctx = await requireTenantContext();

  if (!canManageTeam(ctx.permissions)) {
    redirect("/dashboard");
  }

  const [members, roles] = await Promise.all([
    listTeamMembers(ctx.organizationId),
    listOrganizationRoles(ctx.organizationId),
  ]);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Team & Roles</h1>
        <p className="text-muted-foreground">
          Invite members, assign system roles, and suspend access. Requires
          `org:manage_users_roles`.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invite member</CardTitle>
          <CardDescription>
            Creates the user if needed and adds an ACTIVE membership in this organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteMemberForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>
            {members.length} membership{members.length === 1 ? "" : "s"} in this tenant.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {members.map((member) => (
            <div
              key={member.id}
              className="flex flex-col gap-3 border-b border-border/70 py-4 last:border-0 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="space-y-1 text-sm">
                <p className="font-medium">{member.user.name}</p>
                <p className="text-muted-foreground">{member.user.email}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge variant="secondary">{member.role.name}</Badge>
                  <Badge variant={member.status === "ACTIVE" ? "default" : "destructive"}>
                    {member.status}
                  </Badge>
                </div>
              </div>
              <MemberRowActions
                membershipId={member.id}
                currentRole={member.role.name}
                status={member.status}
                isSelf={member.userId === ctx.userId}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>System roles</CardTitle>
          <CardDescription>
            Seeded from the Stage 2 permission matrix ({roles.length} roles).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {roles.map((role) => (
            <div key={role.id} className="space-y-1">
              <p className="font-medium">
                {role.name}{" "}
                {role.isSystemRole ? (
                  <span className="text-muted-foreground">(system)</span>
                ) : null}
              </p>
              <p className="break-words text-muted-foreground">
                {role.permissions.join(", ")}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <ForbiddenProbe />
    </div>
  );
}

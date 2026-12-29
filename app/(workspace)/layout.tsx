import { Suspense } from "react";

import { CommandPalette } from "@/components/layout/command-palette";
import { FiscalYearLockBanner } from "@/components/layout/fiscal-year-lock-banner";
import { FiscalYearSwitcher } from "@/components/layout/fiscal-year-switcher";
import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { ViewModeToggle } from "@/components/layout/view-mode-toggle";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { WorkspaceSidebar } from "@/components/layout/workspace-sidebar";
import { requireTenantContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { resolveWorkspaceFiscalYear } from "@/lib/fiscal-year/workspace";
import { hasAnyPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";

/** Auth/session reads are request-bound; allow blocking until Stage 10 caching pass. */
export const instant = false;

async function WorkspaceChrome({ children }: { children: React.ReactNode }) {
  const ctx = await requireTenantContext();

  const [organization, user, fiscalYear] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { name: true, baseCurrency: true },
    }),
    prisma.user.findUniqueOrThrow({
      where: { id: ctx.userId },
      select: { name: true, email: true },
    }),
    resolveWorkspaceFiscalYear(ctx.organizationId),
  ]);

  const canAccessCoa = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.COA_VIEW,
    PERMISSIONS.COA_CREATE_EDIT_NEST,
  ]);

  const header = (
    <div className="flex h-14 items-center justify-between gap-3 px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <MobileNav permissions={ctx.permissions} />
        <div className="min-w-0 lg:hidden">
          <p className="font-heading truncate text-base font-semibold tracking-tight text-primary">
            ClearLedger
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {organization.name} · {organization.baseCurrency}
          </p>
        </div>
        <div className="hidden min-w-0 lg:block">
          <p className="truncate text-sm font-medium">{organization.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="chip-cool mr-1.5 inline-flex align-middle">
              {ctx.roleName.replaceAll("_", " ")}
            </span>
            {organization.baseCurrency}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <FiscalYearSwitcher
          selectedId={fiscalYear.id}
          options={fiscalYear.options}
        />
        <CommandPalette />
        <ViewModeToggle canAccessCoa={canAccessCoa} />
        <UserMenu
          name={user.name}
          email={user.email}
          roleName={ctx.roleName}
        />
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      sidebar={
        <WorkspaceSidebar
          permissions={ctx.permissions}
          organizationName={organization.name}
          baseCurrency={organization.baseCurrency}
        />
      }
      header={header}
      banner={
        <FiscalYearLockBanner
          fiscalYearName={fiscalYear.name}
          startDateIso={fiscalYear.startDateIso}
          endDateIso={fiscalYear.endDateIso}
          isLocked={fiscalYear.isLocked}
        />
      }
    >
      {children}
    </WorkspaceShell>
  );
}

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full flex-1 items-center justify-center px-6 py-16 text-sm text-muted-foreground">
          Loading workspace…
        </div>
      }
    >
      <WorkspaceChrome>{children}</WorkspaceChrome>
    </Suspense>
  );
}

import "server-only";

import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";

export type ServiceContext = {
  userId: string;
  organizationId: string;
  membershipId: string;
  roleName: string;
  permissions: string[];
};

export async function getSessionOrNull() {
  return auth();
}

export async function requireSession() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }
  return session;
}

/** Tenant-scoped context for lib/services — never trust client-passed org IDs. */
export async function requireTenantContext(): Promise<ServiceContext> {
  const session = await requireSession();

  if (
    !session.organizationId ||
    !session.membershipId ||
    !session.roleName
  ) {
    redirect("/onboarding");
  }

  return {
    userId: session.user.id,
    organizationId: session.organizationId,
    membershipId: session.membershipId,
    roleName: session.roleName,
    permissions: session.permissions ?? [],
  };
}

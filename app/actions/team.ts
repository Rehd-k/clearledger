"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import {
  changeMemberRole,
  inviteMember,
  setMemberStatus,
} from "@/lib/services/membershipService";
import {
  changeRoleSchema,
  inviteMemberSchema,
  setStatusSchema,
} from "@/lib/validators/team";

export type TeamActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
};

export async function inviteMemberAction(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
  } catch (error) {
    const forbidden = toForbiddenResult(error);
    if (forbidden) {
      return { ...forbidden, error: forbidden.message };
    }
    throw error;
  }

  const parsed = inviteMemberSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    roleName: formData.get("roleName"),
    temporaryPassword: formData.get("temporaryPassword"),
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the invite details." };
  }

  try {
    await inviteMember(ctx, parsed.data);
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ALREADY_MEMBER") {
        return { ok: false, code: "ERROR", error: "That user is already a member." };
      }
      if (error.message === "ROLE_NOT_FOUND") {
        return { ok: false, code: "ERROR", error: "Selected role was not found." };
      }
    }
    return { ok: false, code: "ERROR", error: "Invite failed. Please try again." };
  }

  revalidatePath("/settings/team");
  return { ok: true, message: "Member invited." };
}

export async function changeMemberRoleAction(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
  } catch (error) {
    const forbidden = toForbiddenResult(error);
    if (forbidden) {
      return { ...forbidden, error: forbidden.message };
    }
    throw error;
  }

  const parsed = changeRoleSchema.safeParse({
    membershipId: formData.get("membershipId"),
    roleName: formData.get("roleName"),
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid role change request." };
  }

  try {
    await changeMemberRole(ctx, parsed.data);
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "CANNOT_DEMOTE_SELF") {
        return {
          ok: false,
          code: "ERROR",
          error: "You cannot change your own Chief Accountant role here.",
        };
      }
      if (error.message === "MEMBERSHIP_NOT_FOUND") {
        return { ok: false, code: "ERROR", error: "Member not found." };
      }
    }
    return { ok: false, code: "ERROR", error: "Role change failed." };
  }

  revalidatePath("/settings/team");
  return { ok: true, message: "Role updated." };
}

export async function setMemberStatusAction(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
  } catch (error) {
    const forbidden = toForbiddenResult(error);
    if (forbidden) {
      return { ...forbidden, error: forbidden.message };
    }
    throw error;
  }

  const parsed = setStatusSchema.safeParse({
    membershipId: formData.get("membershipId"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Invalid status change." };
  }

  try {
    await setMemberStatus(ctx, parsed.data);
  } catch (error) {
    if (error instanceof Error && error.message === "CANNOT_SUSPEND_SELF") {
      return { ok: false, code: "ERROR", error: "You cannot suspend yourself." };
    }
    return { ok: false, code: "ERROR", error: "Status change failed." };
  }

  revalidatePath("/settings/team");
  return {
    ok: true,
    message: parsed.data.status === "SUSPENDED" ? "Member suspended." : "Member reactivated.",
  };
}

/** Stage 2 acceptance probe — restricted action for non-chief roles. */
export async function probeManageUsersAction(): Promise<TeamActionState> {
  const ctx = await requireTenantContext();

  try {
    await requirePermission(ctx, PERMISSIONS.ORG_MANAGE_USERS_ROLES);
  } catch (error) {
    const forbidden = toForbiddenResult(error);
    if (forbidden) {
      return { ...forbidden, error: forbidden.message };
    }
    throw error;
  }

  return { ok: true, message: "Permission granted." };
}

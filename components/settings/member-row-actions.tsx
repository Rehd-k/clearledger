"use client";

import { useActionState } from "react";

import {
  changeMemberRoleAction,
  setMemberStatusAction,
  type TeamActionState,
} from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions/roles";

const initialState: TeamActionState = { ok: false };

const fieldClassName =
  "h-8 min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function MemberRowActions({
  membershipId,
  currentRole,
  status,
  isSelf,
}: {
  membershipId: string;
  currentRole: string;
  status: "ACTIVE" | "SUSPENDED";
  isSelf: boolean;
}) {
  const [roleState, roleAction, rolePending] = useActionState(
    changeMemberRoleAction,
    initialState,
  );
  const [statusState, statusAction, statusPending] = useActionState(
    setMemberStatusAction,
    initialState,
  );

  return (
    <div className="flex flex-col items-end gap-2">
      <form action={roleAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="membershipId" value={membershipId} />
        <select
          name="roleName"
          defaultValue={currentRole}
          disabled={isSelf}
          className={fieldClassName}
        >
          {SYSTEM_ROLE_NAMES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" variant="outline" disabled={isSelf || rolePending}>
          {rolePending ? "Saving…" : "Update role"}
        </Button>
      </form>

      <form action={statusAction}>
        <input type="hidden" name="membershipId" value={membershipId} />
        <input
          type="hidden"
          name="status"
          value={status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"}
        />
        <Button
          type="submit"
          size="sm"
          variant={status === "ACTIVE" ? "destructive" : "secondary"}
          disabled={isSelf || statusPending}
        >
          {statusPending
            ? "Updating…"
            : status === "ACTIVE"
              ? "Suspend"
              : "Reactivate"}
        </Button>
      </form>

      {roleState.error || statusState.error ? (
        <p className="max-w-xs text-right text-xs text-destructive" role="alert">
          {roleState.error || statusState.error}
        </p>
      ) : null}
    </div>
  );
}

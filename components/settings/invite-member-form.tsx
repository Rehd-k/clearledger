"use client";

import { useActionState } from "react";

import { inviteMemberAction, type TeamActionState } from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions/roles";

const initialState: TeamActionState = { ok: false };

const fieldClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function InviteMemberForm() {
  const [state, formAction, pending] = useActionState(inviteMemberAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <input id="name" name="name" required className={fieldClassName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <input
            id="email"
            name="email"
            type="email"
            required
            className={fieldClassName}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="roleName">Role</Label>
          <select id="roleName" name="roleName" required className={fieldClassName}>
            {SYSTEM_ROLE_NAMES.filter((name) => name !== "CHIEF_ACCOUNTANT").map(
              (name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="temporaryPassword">Temporary password</Label>
          <input
            id="temporaryPassword"
            name="temporaryPassword"
            type="password"
            required
            minLength={8}
            className={fieldClassName}
          />
        </div>
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.code === "FORBIDDEN" ? `FORBIDDEN (${state.permission})` : state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Inviting…" : "Invite member"}
      </Button>
    </form>
  );
}

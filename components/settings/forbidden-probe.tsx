"use client";

import { useState, useTransition } from "react";

import { probeManageUsersAction } from "@/app/actions/team";
import { Button } from "@/components/ui/button";

export function ForbiddenProbe() {
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-2 rounded-lg border border-border/80 p-4">
      <p className="text-sm text-muted-foreground">
        Stage 2 probe: call a Server Action that requires `org:manage_users_roles`.
        Auditors and assistants should receive structured FORBIDDEN (also audited).
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          startTransition(async () => {
            const response = await probeManageUsersAction();
            if (response.code === "FORBIDDEN") {
              setResult(`FORBIDDEN · ${response.permission}`);
            } else if (response.ok) {
              setResult("Granted");
            } else {
              setResult(response.error ?? "Error");
            }
          });
        }}
      >
        {pending ? "Checking…" : "Probe manage-users permission"}
      </Button>
      {result ? <p className="text-sm font-medium">{result}</p> : null}
    </div>
  );
}

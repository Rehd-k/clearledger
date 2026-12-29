"use client";

import { useActionState } from "react";

import { seedCoaAction, type AccountActionState } from "@/app/actions/accounts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { CoaTemplateId } from "@/lib/services/coa-templates";

const initialState: AccountActionState = { ok: false };

const fieldClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type TemplateOption = {
  id: CoaTemplateId;
  name: string;
  description: string;
};

export function SeedCoaForm({ templates }: { templates: TemplateOption[] }) {
  const [state, formAction, pending] = useActionState(seedCoaAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="templateId">Chart template</Label>
        <select
          id="templateId"
          name="templateId"
          required
          defaultValue={templates[0]?.id}
          className={fieldClassName}
        >
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </select>
        <ul className="space-y-2 text-sm text-muted-foreground">
          {templates.map((template) => (
            <li key={template.id}>
              <span className="font-medium text-foreground">{template.name}:</span>{" "}
              {template.description}
            </li>
          ))}
        </ul>
      </div>

      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.code === "FORBIDDEN"
            ? `FORBIDDEN (${state.permission})`
            : state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Seeding…" : "Seed Chart of Accounts"}
      </Button>
    </form>
  );
}

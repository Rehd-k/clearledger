"use client";

import { useActionState, useMemo } from "react";

import {
  reparentAccountAction,
  type AccountActionState,
} from "@/app/actions/accounts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { AccountDto } from "@/lib/services/accountService";

const initialState: AccountActionState = { ok: false };

const fieldClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function flattenAccounts(nodes: AccountDto[]): AccountDto[] {
  const out: AccountDto[] = [];
  const walk = (list: AccountDto[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: AccountDto | null;
  accounts: AccountDto[];
};

export function ReparentAccountDialog({
  open,
  onOpenChange,
  account,
  accounts,
}: Props) {
  const [state, formAction, pending] = useActionState(
    async (prev: AccountActionState, formData: FormData) => {
      const result = await reparentAccountAction(prev, formData);
      if (result.ok) {
        onOpenChange(false);
      }
      return result;
    },
    initialState,
  );

  const flat = useMemo(() => flattenAccounts(accounts), [accounts]);

  const blockedIds = useMemo(() => {
    if (!account) return new Set<string>();
    const blocked = new Set<string>([account.id]);
    const walk = (node: AccountDto) => {
      for (const child of node.children) {
        blocked.add(child.id);
        walk(child);
      }
    };
    walk(account);
    return blocked;
  }, [account]);

  const candidates = useMemo(() => {
    if (!account) return [];
    return flat.filter(
      (row) =>
        row.category === account.category &&
        !blockedIds.has(row.id) &&
        row.id !== account.parentId,
    );
  }, [account, blockedIds, flat]);

  if (!account) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reparent account</DialogTitle>
          <DialogDescription>
            Move{" "}
            <span className="font-medium text-foreground">
              {account.code} — {account.name}
            </span>{" "}
            under a new parent in the same category. Nesting under self or a
            descendant is blocked.
          </DialogDescription>
        </DialogHeader>

        <form
          key={account.id}
          action={formAction}
          className="space-y-4"
        >
          <input type="hidden" name="accountId" value={account.id} />
          <div className="space-y-2">
            <Label htmlFor="newParentId">New parent</Label>
            <select
              id="newParentId"
              name="newParentId"
              className={fieldClassName}
              defaultValue={account.parentId ?? ""}
            >
              <option value="">— Root (no parent) —</option>
              {candidates.map((row) => (
                <option key={row.id} value={row.id}>
                  {"· ".repeat(row.depth)}
                  {row.code} — {row.name}
                </option>
              ))}
            </select>
          </div>

          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {state.code === "FORBIDDEN"
                ? `FORBIDDEN (${state.permission})`
                : state.error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Reparent"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

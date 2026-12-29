"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AccountDto } from "@/lib/services/accountService";
import { useWorkspaceViewStore } from "@/lib/stores/workspace-view";

export type CanvasAllocationLink = {
  id: string;
  label: string;
};

type Props = {
  account: AccountDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
  allocations?: CanvasAllocationLink[];
  onUnlink?: (edgeId: string) => void;
  onAddSubHead?: (parent: AccountDto) => void;
};

export function CanvasInspector({
  account,
  open,
  onOpenChange,
  canEdit,
  allocations = [],
  onUnlink,
  onAddSubHead,
}: Props) {
  const router = useRouter();
  const setFocusedAccountId = useWorkspaceViewStore((s) => s.setFocusedAccountId);
  const setViewMode = useWorkspaceViewStore((s) => s.setViewMode);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{account?.name ?? "Account"}</SheetTitle>
          <SheetDescription>
            {account
              ? `${account.code} · ${account.category} · depth ${account.depth}`
              : "Select a card on the canvas"}
          </SheetDescription>
        </SheetHeader>

        {account ? (
          <div className="mt-6 space-y-6 px-4 pb-6">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-muted-foreground">Rolled debit</p>
                <p className="font-mono tabular-nums">{account.rolledDebit}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Rolled credit</p>
                <p className="font-mono tabular-nums">{account.rolledCredit}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Own debit</p>
                <p className="font-mono tabular-nums">{account.ownDebit}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Own credit</p>
                <p className="font-mono tabular-nums">{account.ownCredit}</p>
              </div>
            </div>

            {account.description ? (
              <p className="text-sm text-muted-foreground">{account.description}</p>
            ) : null}

            {allocations.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Allocation links</p>
                <ul className="space-y-2">
                  {allocations.map((link) => (
                    <li
                      key={link.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                    >
                      <span className="min-w-0 truncate text-sm">{link.label}</span>
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onUnlink?.(link.id)}
                        >
                          Unlink
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                onClick={() => router.push(`/accounts/${account.id}`)}
              >
                Open dashboard
              </Button>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onAddSubHead?.(account)}
                >
                  + Sub-Head
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push(`/journals?accountId=${account.id}`)}
              >
                + Journal Entry
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setFocusedAccountId(account.id);
                  setViewMode("TABLE");
                  router.push(`/accounts?focus=${account.id}`);
                }}
              >
                View in Table
              </Button>
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

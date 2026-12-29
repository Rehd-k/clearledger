"use client";

import { useState } from "react";
import { MenuIcon } from "lucide-react";

import { WorkspaceNav } from "@/components/layout/workspace-nav";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export function MobileNav({ permissions }: { permissions: string[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            aria-label="Open navigation"
          />
        }
      >
        <MenuIcon className="size-4" />
      </SheetTrigger>
      <SheetContent side="left" className="w-[18rem] overflow-hidden bg-sidebar p-0">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-28"
          style={{
            background:
              "radial-gradient(ellipse 90% 100% at 0% 0%, color-mix(in oklch, var(--primary) 30%, transparent), transparent 70%)",
          }}
        />
        <SheetHeader className="relative border-b border-sidebar-border px-4 py-4">
          <SheetTitle className="font-heading flex items-center gap-2.5 text-left text-lg tracking-tight">
            <span className="brand-mark flex size-8 items-center justify-center rounded-lg text-xs font-semibold text-primary-foreground">
              CL
            </span>
            ClearLedger
          </SheetTitle>
        </SheetHeader>
        <WorkspaceNav
          permissions={permissions}
          onNavigate={() => setOpen(false)}
          className="h-[calc(100%-4.5rem)]"
        />
      </SheetContent>
    </Sheet>
  );
}

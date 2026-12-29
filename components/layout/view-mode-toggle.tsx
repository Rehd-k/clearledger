"use client";

import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  useWorkspaceViewStore,
  type ViewMode,
} from "@/lib/stores/workspace-view";

type Props = {
  canAccessCoa: boolean;
};

export function ViewModeToggle({ canAccessCoa }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const setViewMode = useWorkspaceViewStore((s) => s.setViewMode);
  const lastTablePath = useWorkspaceViewStore((s) => s.lastTablePath);
  const setLastTablePath = useWorkspaceViewStore((s) => s.setLastTablePath);
  const focusedAccountId = useWorkspaceViewStore(
    (s) => s.filters.focusedAccountId,
  );

  if (!canAccessCoa) return null;

  const active: ViewMode = pathname.startsWith("/canvas") ? "CANVAS" : "TABLE";

  const go = (mode: ViewMode) => {
    setViewMode(mode);
    if (mode === "CANVAS") {
      if (!pathname.startsWith("/canvas") && pathname) {
        setLastTablePath(pathname);
      }
      const focus = focusedAccountId
        ? `?focus=${encodeURIComponent(focusedAccountId)}`
        : "";
      router.push(`/canvas${focus}`);
      return;
    }

    const target =
      lastTablePath && !lastTablePath.startsWith("/canvas")
        ? lastTablePath
        : "/dashboard";
    router.push(target);
  };

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg bg-muted/70 p-0.5 ring-1 ring-border/80"
      role="group"
      aria-label="App mode"
    >
      <Button
        type="button"
        size="sm"
        variant={active === "CANVAS" ? "default" : "ghost"}
        className="h-7 px-2.5"
        onClick={() => go("CANVAS")}
      >
        Canvas
      </Button>
      <Button
        type="button"
        size="sm"
        variant={active === "TABLE" ? "default" : "ghost"}
        className="h-7 px-2.5"
        onClick={() => go("TABLE")}
      >
        Tables
      </Button>
    </div>
  );
}

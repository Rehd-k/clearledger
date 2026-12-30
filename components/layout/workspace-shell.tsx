"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { useWorkspaceViewStore } from "@/lib/stores/workspace-view";

type Props = {
  sidebar: ReactNode;
  header: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
};

/**
 * Two app modes:
 * - Canvas (`/canvas`): fullscreen spatial workspace, no sidebar
 * - Tables (everything else): regular pages with sidebar (Canvas is not a nav item)
 */
export function WorkspaceShell({ sidebar, header, banner, children }: Props) {
  const pathname = usePathname();
  const isCanvas = pathname.startsWith("/canvas");
  const setViewMode = useWorkspaceViewStore((s) => s.setViewMode);
  const setLastTablePath = useWorkspaceViewStore((s) => s.setLastTablePath);

  useEffect(() => {
    if (isCanvas) {
      setViewMode("CANVAS");
      return;
    }
    setViewMode("TABLE");
    if (pathname && !pathname.startsWith("/canvas")) {
      setLastTablePath(pathname);
    }
  }, [isCanvas, pathname, setLastTablePath, setViewMode]);

  if (isCanvas) {
    return (
      <div className="flex h-svh flex-col overflow-hidden">
        <header className="glass-header z-30 h-14 shrink-0">{header}</header>
        {/* Explicit height — React Flow needs a real sized parent, not only flex-1. */}
        <div className="relative h-[calc(100svh-3.5rem)] w-full overflow-hidden">
          {children}
        </div>
      </div>
    );
  }

  return (
    // The window scrolls; the header and sidebar stick to the viewport.
    // `overflow-hidden` on these wrappers would stop `position: sticky` working.
    <div className="flex min-h-svh flex-1 overflow-x-clip">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-header sticky top-0 z-30 shrink-0">
          {header}
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 py-8 md:px-6">
          {banner}
          {children}
        </main>
      </div>
    </div>
  );
}

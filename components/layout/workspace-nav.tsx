"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3Icon,
  BookOpenIcon,
  DatabaseIcon,
  FileSpreadsheetIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  PackageIcon,
  PercentIcon,
  ReceiptIcon,
  Settings2Icon,
  ShieldIcon,
  ShoppingCartIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";

import { ScrollArea } from "@/components/ui/scroll-area";
import {
  filterNavForPermissions,
  type NavItem,
} from "@/lib/permissions/nav";
import { cn } from "cn";

const NAV_ICONS: Record<string, LucideIcon> = {
  "/dashboard": LayoutDashboardIcon,
  "/accounts": BookOpenIcon,
  "/journals": FileSpreadsheetIcon,
  "/contacts": UsersIcon,
  "/catalog": PackageIcon,
  "/sales": ReceiptIcon,
  "/purchases": ShoppingCartIcon,
  "/banking": LandmarkIcon,
  "/payroll": WalletIcon,
  "/reports": BarChart3Icon,
  "/settings/tax": PercentIcon,
  "/settings/team": Settings2Icon,
  "/settings/data": DatabaseIcon,
  "/settings/audit": ShieldIcon,
};

const NAV_GROUPS: { label: string; hrefs: string[] }[] = [
  {
    label: "Workspace",
    hrefs: ["/dashboard", "/accounts", "/journals"],
  },
  {
    label: "Commerce",
    hrefs: ["/contacts", "/catalog", "/sales", "/purchases"],
  },
  {
    label: "Money",
    hrefs: ["/banking", "/payroll", "/reports"],
  },
  {
    label: "Admin",
    hrefs: [
      "/settings/tax",
      "/settings/team",
      "/settings/data",
      "/settings/audit",
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href);
  const Icon = NAV_ICONS[item.href] ?? LayoutDashboardIcon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn(
        "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-all duration-200",
        active
          ? "nav-active-glow font-medium text-sidebar-accent-foreground ring-1 ring-primary/20"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
      )}
    >
      <span
        className={cn(
          "flex size-7 items-center justify-center rounded-md transition-colors",
          active
            ? "bg-primary/15 text-sidebar-primary"
            : "bg-transparent text-muted-foreground group-hover:bg-warm/15 group-hover:text-warm-foreground",
        )}
      >
        <Icon className="size-4 shrink-0" />
      </span>
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

export function WorkspaceNav({
  permissions,
  onNavigate,
  className,
}: {
  permissions: string[];
  onNavigate?: () => void;
  className?: string;
}) {
  const items = filterNavForPermissions(permissions);
  const byHref = new Map(items.map((item) => [item.href, item]));

  return (
    <ScrollArea className={cn("h-full", className)}>
      <nav className="flex flex-col gap-5 px-3 py-3">
        {NAV_GROUPS.map((group) => {
          const groupItems = group.hrefs
            .map((href) => byHref.get(href))
            .filter((item): item is NavItem => Boolean(item));
          if (groupItems.length === 0) return null;

          return (
            <div key={group.label} className="space-y-1">
              <p className="px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {groupItems.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </nav>
    </ScrollArea>
  );
}

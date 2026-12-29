"use client";

import { LogOutIcon } from "lucide-react";

import { logoutAction } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type UserMenuProps = {
  name: string;
  email: string;
  roleName: string;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function UserMenu({ name, email, roleName }: UserMenuProps) {
  return (
    <div className="flex items-center gap-1">
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-2 px-1.5"
            />
          }
        >
          <Avatar size="sm">
            <AvatarFallback className="bg-primary/15 text-primary">
              {initials(name) || "CL"}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-28 truncate text-left text-sm md:inline">
            {name}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel className="space-y-1 font-normal">
            <p className="truncate text-sm font-medium text-foreground">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
            <Badge variant="secondary" className="mt-1 font-normal">
              {roleName.replaceAll("_", " ")}
            </Badge>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <form action={logoutAction} className="p-1">
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start gap-1.5 px-1.5 font-normal"
            >
              <LogOutIcon className="size-4" />
              Sign out
            </Button>
          </form>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

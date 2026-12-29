"use client";

import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { searchWorkspaceAction } from "@/app/actions/search";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import type { SearchHit } from "@/lib/services/searchService";

const KIND_LABEL: Record<SearchHit["kind"], string> = {
  nav: "Navigation",
  account: "Accounts",
  contact: "Contacts",
  invoice: "Invoices",
  journal: "Journals",
  employee: "Payroll",
};

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    startTransition(async () => {
      const result = await searchWorkspaceAction(query);
      if (result.ok) setHits(result.hits);
      else setHits([]);
    });
  }, [open, query]);

  function go(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  const groups = Object.entries(
    hits.reduce<Record<string, SearchHit[]>>((acc, hit) => {
      const key = KIND_LABEL[hit.kind];
      (acc[key] ??= []).push(hit);
      return acc;
    }, {}),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="hidden min-w-44 justify-between gap-3 bg-background/70 text-muted-foreground shadow-none sm:inline-flex"
        onClick={() => setOpen(true)}
      >
        <span>Search workspace…</span>
        <CommandShortcut className="rounded-md border border-border/80 bg-muted/60 px-1.5 py-0.5 text-[10px]">
          ⌘K
        </CommandShortcut>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="sm:hidden"
        onClick={() => setOpen(true)}
        aria-label="Search"
      >
        <SearchIcon className="size-4" />
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search ClearLedger"
        description="Jump to pages, accounts, contacts, invoices, and journals."
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search accounts, invoices, contacts…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>
              {pending ? "Searching…" : "No matches."}
            </CommandEmpty>
            {groups.map(([label, items]) => (
              <CommandGroup key={label} heading={label}>
                {items.map((hit) => (
                  <CommandItem
                    key={`${hit.kind}:${hit.id}`}
                    value={`${hit.title} ${hit.subtitle ?? ""} ${hit.href}`}
                    onSelect={() => go(hit.href)}
                  >
                    <span className="truncate">{hit.title}</span>
                    {hit.subtitle ? (
                      <span className="ml-2 truncate text-xs text-muted-foreground">
                        {hit.subtitle}
                      </span>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

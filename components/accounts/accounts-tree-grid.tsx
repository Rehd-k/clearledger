"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  columnFilteringFeature,
  createColumnHelper,
  createExpandedRowModel,
  createFilteredRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowExpandingFeature,
  tableFeatures,
  useTable,
  type ExpandedState,
} from "@tanstack/react-table";

import { ReparentAccountDialog } from "@/components/accounts/reparent-account-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AccountDto } from "@/lib/services/accountService";
import { useWorkspaceViewStore } from "@/lib/stores/workspace-view";

const features = tableFeatures({
  rowExpandingFeature,
  expandedRowModel: createExpandedRowModel(),
  globalFilteringFeature,
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
  },
});

const columnHelper = createColumnHelper<typeof features, AccountDto>();

const fieldClassName =
  "h-8 w-full max-w-sm min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type Props = {
  accounts: AccountDto[];
  canEdit: boolean;
};

export function AccountsTreeGrid({ accounts, canEdit }: Props) {
  const search = useWorkspaceViewStore((s) => s.filters.search);
  const setSearch = useWorkspaceViewStore((s) => s.setSearch);
  const [globalFilter, setGlobalFilter] = useState(search);
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [reparentTarget, setReparentTarget] = useState<AccountDto | null>(null);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.display({
          id: "account",
          header: "Account",
          cell: ({ row }) => {
            const account = row.original;
            const canExpand = row.getCanExpand();
            return (
              <div
                className="flex min-w-0 items-center gap-1.5"
                style={{ paddingLeft: `${row.depth * 1.25}rem` }}
              >
                {canExpand ? (
                  <button
                    type="button"
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={row.getToggleExpandedHandler()}
                    aria-label={row.getIsExpanded() ? "Collapse" : "Expand"}
                  >
                    {row.getIsExpanded() ? (
                      <ChevronDown className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </button>
                ) : (
                  <span className="inline-flex size-6" aria-hidden />
                )}
                <Link
                  href={`/accounts/${account.id}`}
                  className="truncate font-medium underline-offset-2 hover:underline"
                >
                  <span className="text-muted-foreground">{account.code}</span>{" "}
                  {account.name}
                </Link>
              </div>
            );
          },
        }),
        columnHelper.accessor("category", {
          header: "Category",
          cell: ({ getValue }) => (
            <Badge variant="secondary">{getValue()}</Badge>
          ),
        }),
        columnHelper.accessor("normalBalance", {
          header: "Normal",
          cell: ({ getValue }) => (
            <span className="text-xs tracking-wide text-muted-foreground">
              {getValue()}
            </span>
          ),
        }),
        columnHelper.accessor("depth", {
          header: "Depth",
        }),
        columnHelper.display({
          id: "flags",
          header: "Flags",
          cell: ({ row }) => (
            <div className="flex flex-wrap gap-1">
              {row.original.isSystemAccount ? (
                <Badge variant="outline">System</Badge>
              ) : null}
              {!row.original.allowDirectPosting ? (
                <Badge variant="outline">No posting</Badge>
              ) : null}
            </div>
          ),
        }),
        columnHelper.accessor("rolledDebit", {
          header: "Rolled Dr",
          cell: ({ getValue }) => (
            <span className="font-mono text-xs tabular-nums">{getValue()}</span>
          ),
        }),
        columnHelper.accessor("rolledCredit", {
          header: "Rolled Cr",
          cell: ({ getValue }) => (
            <span className="font-mono text-xs tabular-nums">{getValue()}</span>
          ),
        }),
        ...(canEdit
          ? [
              columnHelper.display({
                id: "actions",
                header: "",
                cell: ({ row }) => (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setReparentTarget(row.original)}
                  >
                    Reparent
                  </Button>
                ),
              }),
            ]
          : []),
      ]),
    [canEdit],
  );

  const table = useTable({
    features,
    data: accounts,
    columns,
    state: {
      expanded: globalFilter ? true : expanded,
      globalFilter,
    },
    onExpandedChange: setExpanded,
    onGlobalFilterChange: setGlobalFilter,
    getSubRows: (row) => row.children,
    getRowId: (row) => row.id,
    filterFromLeafRows: true,
    globalFilterFn: "includesString",
    autoResetExpanded: false,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={globalFilter}
          onChange={(event) => {
            const value = event.target.value;
            setGlobalFilter(value);
            setSearch(value);
          }}
          placeholder="Search code or name…"
          className={fieldClassName}
          aria-label="Search accounts"
        />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => table.toggleAllRowsExpanded(true)}
          >
            Expand all
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setExpanded({});
              table.toggleAllRowsExpanded(false);
            }}
          >
            Collapse all
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id}>
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                No accounts match this search.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {canEdit ? (
        <ReparentAccountDialog
          open={Boolean(reparentTarget)}
          onOpenChange={(open) => {
            if (!open) setReparentTarget(null);
          }}
          account={reparentTarget}
          accounts={accounts}
        />
      ) : null}
    </div>
  );
}

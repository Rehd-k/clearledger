"use client";

import { useMemo, useState } from "react";
import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";

import { searchFieldClassName } from "@/components/master-data/field-styles";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CatalogItemDto } from "@/lib/services/catalogItemService";

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
  },
});

const columnHelper = createColumnHelper<typeof features, CatalogItemDto>();

type Props = {
  items: CatalogItemDto[];
};

export function CatalogItemsTable({ items }: Props) {
  const [globalFilter, setGlobalFilter] = useState("");

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("sku", {
          header: "SKU",
          cell: ({ getValue }) => (
            <span className="font-medium">{getValue()}</span>
          ),
        }),
        columnHelper.accessor("name", { header: "Name" }),
        columnHelper.accessor("itemType", {
          header: "Type",
          cell: ({ getValue }) => <Badge variant="secondary">{getValue()}</Badge>,
        }),
        columnHelper.accessor("unitPrice", {
          header: "Unit price",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{getValue()}</span>
          ),
        }),
        columnHelper.display({
          id: "income",
          header: "Income GL",
          cell: ({ row }) => {
            const item = row.original;
            if (!item.incomeAccountCode) return "—";
            return `${item.incomeAccountCode} · ${item.incomeAccountName}`;
          },
        }),
        columnHelper.display({
          id: "expense",
          header: "Expense GL",
          cell: ({ row }) => {
            const item = row.original;
            if (!item.expenseAccountCode) return "—";
            return `${item.expenseAccountCode} · ${item.expenseAccountName}`;
          },
        }),
        columnHelper.display({
          id: "tax",
          header: "Default tax",
          cell: ({ row }) => {
            const item = row.original;
            if (!item.defaultTaxRateCode) return "—";
            return `${item.defaultTaxRateCode} · ${item.defaultTaxRateName}`;
          },
        }),
        columnHelper.accessor("isActive", {
          header: "Status",
          cell: ({ getValue }) => (
            <Badge variant={getValue() ? "default" : "outline"}>
              {getValue() ? "Active" : "Inactive"}
            </Badge>
          ),
        }),
      ]),
    [],
  );

  const table = useTable({
    features,
    data: items,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getRowId: (row) => row.id,
    globalFilterFn: "includesString",
  });

  return (
    <div className="space-y-3">
      <input
        type="search"
        value={globalFilter}
        onChange={(event) => setGlobalFilter(event.target.value)}
        placeholder="Search catalog…"
        className={searchFieldClassName}
        aria-label="Search catalog"
      />
      <div className="overflow-x-auto rounded-lg border">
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
                  className="h-20 text-center text-muted-foreground"
                >
                  No catalog items yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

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
import type { TaxRateDto } from "@/lib/services/taxRateService";

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
  },
});

const columnHelper = createColumnHelper<typeof features, TaxRateDto>();

type Props = {
  rates: TaxRateDto[];
};

export function TaxRatesTable({ rates }: Props) {
  const [globalFilter, setGlobalFilter] = useState("");

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("code", {
          header: "Code",
          cell: ({ getValue }) => (
            <span className="font-medium">{getValue()}</span>
          ),
        }),
        columnHelper.accessor("name", { header: "Name" }),
        columnHelper.accessor("taxType", {
          header: "Type",
          cell: ({ getValue }) => <Badge variant="secondary">{getValue()}</Badge>,
        }),
        columnHelper.accessor("ratePercent", {
          header: "Rate %",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{getValue()}</span>
          ),
        }),
        columnHelper.display({
          id: "payable",
          header: "Payable GL",
          cell: ({ row }) => {
            const rate = row.original;
            if (!rate.payableAccountCode) return "—";
            return `${rate.payableAccountCode} · ${rate.payableAccountName}`;
          },
        }),
        columnHelper.display({
          id: "receivable",
          header: "Receivable GL",
          cell: ({ row }) => {
            const rate = row.original;
            if (!rate.receivableAccountCode) return "—";
            return `${rate.receivableAccountCode} · ${rate.receivableAccountName}`;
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
    data: rates,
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
        placeholder="Search tax rates…"
        className={searchFieldClassName}
        aria-label="Search tax rates"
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
                  No tax rates yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

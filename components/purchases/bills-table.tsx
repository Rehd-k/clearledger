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
import type { VendorBillDto } from "@/lib/services/vendorBillService";

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString },
});

const columnHelper = createColumnHelper<typeof features, VendorBillDto>();

export function BillsTable({ bills }: { bills: VendorBillDto[] }) {
  const [globalFilter, setGlobalFilter] = useState("");
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("billNumber", {
          header: "Number",
          cell: ({ row }) => (
            <a
              className="font-medium underline-offset-2 hover:underline"
              href={`/api/pdf/bill/${row.original.id}`}
              target="_blank"
              rel="noreferrer"
            >
              {row.original.billNumber}
            </a>
          ),
        }),
        columnHelper.accessor("contactName", { header: "Vendor" }),
        columnHelper.accessor("billDate", { header: "Bill date" }),
        columnHelper.accessor("dueDate", { header: "Due" }),
        columnHelper.accessor("status", {
          header: "Status",
          cell: ({ getValue }) => <Badge variant="secondary">{getValue()}</Badge>,
        }),
        columnHelper.accessor("taxTotal", {
          header: "VAT",
          cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
        }),
        columnHelper.accessor("whtTotal", {
          header: "WHT",
          cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
        }),
        columnHelper.accessor("total", {
          header: "Payable",
          cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
        }),
        columnHelper.accessor("balanceDue", {
          header: "Balance",
          cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
        }),
        columnHelper.accessor("journalEntryNumber", {
          header: "JE",
          cell: ({ getValue }) => getValue() || "—",
        }),
        columnHelper.display({
          id: "attachments",
          header: "Files",
          cell: ({ row }) => {
            const attachments = row.original.attachments;
            if (!attachments.length) {
              return <span className="text-muted-foreground">—</span>;
            }
            return (
              <div className="flex flex-col gap-1">
                {attachments.map((attachment) => (
                  <a
                    key={attachment.id}
                    href={`/api/attachments/expense/${attachment.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary underline-offset-2 hover:underline"
                  >
                    {attachment.kind === "MEMO" ? "Memo" : "Receipt"} ·{" "}
                    {attachment.fileName}
                  </a>
                ))}
              </div>
            );
          },
        }),
      ]),
    [],
  );

  const table = useTable({
    features,
    data: bills,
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
        placeholder="Search bills…"
        className={searchFieldClassName}
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => (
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
                  No vendor bills yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

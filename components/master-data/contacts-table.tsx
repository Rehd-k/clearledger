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

import { ContactProfileDrawer } from "@/components/master-data/contact-profile-drawer";
import { searchFieldClassName } from "@/components/master-data/field-styles";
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
import type { ContactDto } from "@/lib/services/contactService";

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
  },
});

const columnHelper = createColumnHelper<typeof features, ContactDto>();

type Props = {
  contacts: ContactDto[];
};

export function ContactsTable({ contacts }: Props) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [selected, setSelected] = useState<ContactDto | null>(null);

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
        columnHelper.accessor("contactType", {
          header: "Type",
          cell: ({ getValue }) => <Badge variant="secondary">{getValue()}</Badge>,
        }),
        columnHelper.accessor("email", {
          header: "Email",
          cell: ({ getValue }) => getValue() || "—",
        }),
        columnHelper.accessor("paymentTermsDays", {
          header: "Terms",
          cell: ({ getValue }) => `${getValue()}d`,
        }),
        columnHelper.accessor("creditLimit", {
          header: "Credit limit",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{getValue()}</span>
          ),
        }),
        columnHelper.accessor("balanceOutstanding", {
          header: "Balance",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{getValue()}</span>
          ),
        }),
        columnHelper.display({
          id: "actions",
          header: "",
          cell: ({ row }) => (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelected(row.original)}
            >
              Profile
            </Button>
          ),
        }),
      ]),
    [],
  );

  const table = useTable({
    features,
    data: contacts,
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
        placeholder="Search contacts…"
        className={searchFieldClassName}
        aria-label="Search contacts"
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
                  No contacts yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <ContactProfileDrawer
        contact={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}

"use client";

import { type ColumnDef } from "@tanstack/react-table";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { AdvancedDataTable } from "~/components/tables/advanced-data-table";
import { AdvancedDataTableColumnHeader } from "~/components/tables/advanced-data-table-header";

type Registration =
  RouterOutputs["governance"]["meeting"]["registrations"][number];

type Row = Registration & { displayName: string };

const columns: ColumnDef<Row>[] = [
  {
    accessorKey: "displayName",
    size: 220,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Name" />
    ),
    cell: ({ row }) => (
      <span className="text-sm font-medium">{row.original.displayName}</span>
    ),
  },
  {
    id: "email",
    size: 240,
    accessorFn: (row) => row.user.email,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Email" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">{row.original.user.email}</span>
    ),
  },
  {
    accessorKey: "code",
    size: 140,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Code" />
    ),
    cell: ({ row }) => (
      <span className="font-mono text-sm">{row.original.code}</span>
    ),
  },
  {
    accessorKey: "createdAt",
    size: 220,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Registered" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {formatGovernanceDateTime(row.original.createdAt)}
      </span>
    ),
  },
  {
    accessorKey: "checkedInAt",
    size: 220,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Checked in" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.checkedInAt
          ? formatGovernanceDateTime(row.original.checkedInAt)
          : "Not yet"}
      </span>
    ),
  },
];

export function RegistrationsTable({
  registrations,
  capacity,
}: {
  registrations: Registration[];
  capacity: number | null;
}) {
  const rows: Row[] = registrations.map((r) => ({
    ...r,
    displayName: r.user.name ?? r.user.username ?? "Member",
  }));

  const checkedIn = registrations.filter((r) => r.checkedInAt).length;

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          Registrations ({registrations.length}
          {capacity !== null ? ` of ${capacity}` : ""}
          {checkedIn > 0 ? `, ${checkedIn} checked in` : ""})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nobody has registered yet.
          </p>
        ) : (
          <AdvancedDataTable
            searchKey="displayName"
            searchPlaceholder="Search by name"
            columns={columns}
            mobileHiddenColumnIds={["email", "createdAt"]}
            data={rows}
          />
        )}
      </CardContent>
    </Card>
  );
}

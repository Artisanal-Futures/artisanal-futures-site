"use client";

import { type ColumnDef } from "@tanstack/react-table";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDate } from "~/lib/governance/dates";
import {
  implementationStatusLabel,
  progressLabel,
} from "~/lib/governance/implementation";
import { AdvancedDataTableColumnHeader } from "~/components/tables/advanced-data-table-header";
import { RowCellIdDisplay } from "~/app/admin/_components/row-cell-id-display";

export type ImplementationRow =
  RouterOutputs["governance"]["implementation"]["adminList"][number];

export const implementationColumns: ColumnDef<ImplementationRow>[] = [
  {
    accessorKey: "title",
    size: 340,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Proposal" />
    ),
    cell: ({ row }) => (
      <RowCellIdDisplay
        id={row.original.reference}
        label={row.original.title}
        href={`/admin/governance/proposals/${row.original.id}`}
      />
    ),
  },
  {
    id: "process",
    accessorFn: (row) => row.processTitle,
    size: 200,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Process" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">{row.original.processTitle}</span>
    ),
  },
  {
    id: "status",
    accessorFn: (row) => row.status,
    size: 160,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.tracked
          ? implementationStatusLabel(row.original.status)
          : "Not tracked"}
        {!row.original.accepted && " (no longer accepted)"}
      </span>
    ),
  },
  {
    id: "progress",
    accessorFn: (row) => row.progress,
    size: 140,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Progress" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">{progressLabel(row.original.progress)}</span>
    ),
  },
  {
    id: "updated",
    accessorFn: (row) => row.updatedAt?.getTime() ?? 0,
    size: 140,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Last update" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.updatedAt
          ? formatGovernanceDate(row.original.updatedAt)
          : "None"}
      </span>
    ),
  },
];

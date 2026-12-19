"use client";

import { type ColumnDef } from "@tanstack/react-table";

import type { RouterOutputs } from "~/trpc/react";
import {
  displayState,
  displayStateLabel,
  proposalStateLabel,
} from "~/lib/governance/display-state";
import { AdvancedDataTableColumnHeader } from "~/components/tables/advanced-data-table-header";
import { RowCellIdDisplay } from "~/app/admin/_components/row-cell-id-display";

export type ValuationRow =
  RouterOutputs["governance"]["valuation"]["list"][number];

export const proposalColumns: ColumnDef<ValuationRow>[] = [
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
    id: "state",
    accessorFn: (row) => displayState(row),
    size: 160,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Public state" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {displayStateLabel(displayState(row.original))}
        {row.original.hiddenAt && " (hidden)"}
      </span>
    ),
  },
  {
    id: "draft",
    accessorFn: (row) => row.draftState ?? "",
    size: 140,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Draft answer" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.draftState
          ? proposalStateLabel(row.original.draftState)
          : "None"}
      </span>
    ),
  },
  {
    accessorKey: "supportsCount",
    size: 110,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Supports" />
    ),
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">
        {row.original.supportsCount}
      </span>
    ),
  },
  {
    id: "valuators",
    accessorFn: (row) => row.valuators.length,
    size: 200,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Evaluators" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.valuators.length === 0
          ? "Unassigned"
          : row.original.valuators
              .map((v) => v.name ?? v.username ?? "Staff")
              .join(", ")}
      </span>
    ),
  },
];

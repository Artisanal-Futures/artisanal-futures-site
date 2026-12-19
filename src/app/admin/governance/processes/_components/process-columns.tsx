"use client";

import Link from "next/link";
import { type ColumnDef } from "@tanstack/react-table";
import { PencilIcon } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";
import { phaseLabel } from "~/lib/governance/phase-rules";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { AdvancedDataTableColumnHeader } from "~/components/tables/advanced-data-table-header";
import { RowCellIdDisplay } from "~/app/admin/_components/row-cell-id-display";

export type ProcessColumnEntry =
  RouterOutputs["governance"]["process"]["adminList"][number];

export const processColumns: ColumnDef<ProcessColumnEntry>[] = [
  {
    accessorKey: "title",
    size: 320,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Title" />
    ),
    cell: ({ row }) => (
      <RowCellIdDisplay
        id={row.original.slug}
        label={row.original.title}
        href={`/admin/governance/processes/${row.original.id}`}
      />
    ),
  },
  {
    accessorKey: "phase",
    size: 180,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Phase" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">{phaseLabel(row.original.phase)}</span>
    ),
  },
  {
    id: "proposals",
    size: 120,
    accessorFn: (row) => row._count.proposals,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Proposals" />
    ),
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">
        {row.original._count.proposals}
      </span>
    ),
  },
  {
    id: "actions",
    size: 120,
    enableSorting: false,
    cell: ({ row }) => (
      <Link
        href={`/admin/governance/processes/${row.original.id}`}
        className={cn(buttonVariants({ variant: "outline" }), "h-11 text-sm")}
      >
        <PencilIcon className="mr-1 h-4 w-4" aria-hidden /> Edit
      </Link>
    ),
  },
];

"use client";

import Link from "next/link";
import { type ColumnDef } from "@tanstack/react-table";
import { PencilIcon } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { meetingTypeLabel } from "~/lib/governance/meetings";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { AdvancedDataTableColumnHeader } from "~/components/tables/advanced-data-table-header";
import { RowCellIdDisplay } from "~/app/admin/_components/row-cell-id-display";

export type MeetingColumnEntry =
  RouterOutputs["governance"]["meeting"]["adminList"][number];

function statusLabel(m: MeetingColumnEntry): string {
  if (m.closedAt) return "Closed";
  if (m.hiddenAt) return "Hidden";
  return m.publishedAt ? "Published" : "Draft";
}

export const meetingColumns: ColumnDef<MeetingColumnEntry>[] = [
  {
    accessorKey: "title",
    size: 300,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Title" />
    ),
    cell: ({ row }) => (
      <RowCellIdDisplay
        id={row.original.process?.title ?? meetingTypeLabel(row.original.type)}
        label={row.original.title}
        href={`/admin/governance/meetings/${row.original.id}`}
      />
    ),
  },
  {
    accessorKey: "startsAt",
    size: 220,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Starts" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">
        {formatGovernanceDateTime(row.original.startsAt)}
      </span>
    ),
  },
  {
    id: "status",
    size: 120,
    accessorFn: statusLabel,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => (
      <span className="text-sm">{statusLabel(row.original)}</span>
    ),
  },
  {
    id: "registrations",
    size: 140,
    accessorFn: (row) => row.registrationsCount,
    header: ({ column }) => (
      <AdvancedDataTableColumnHeader column={column} title="Registered" />
    ),
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">
        {row.original.registrationsEnabled
          ? `${row.original.registrationsCount}${
              row.original.capacity !== null
                ? ` of ${row.original.capacity}`
                : ""
            }`
          : "Not needed"}
      </span>
    ),
  },
  {
    id: "actions",
    size: 120,
    enableSorting: false,
    cell: ({ row }) => (
      <Link
        href={`/admin/governance/meetings/${row.original.id}`}
        className={cn(buttonVariants({ variant: "outline" }), "h-11 text-sm")}
      >
        <PencilIcon className="mr-1 h-4 w-4" aria-hidden /> Edit
      </Link>
    ),
  },
];

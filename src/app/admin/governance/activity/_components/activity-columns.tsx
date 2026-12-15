import type { ReactNode } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";

export type ActivityRow =
  RouterOutputs["governance"]["activity"]["list"]["items"][number];

export type ActivityColumn = {
  id: string;
  header: string;
  className?: string;
  cell: (row: ActivityRow) => ReactNode;
};

export const activityColumns: ActivityColumn[] = [
  {
    id: "when",
    header: "When",
    className: "whitespace-nowrap",
    cell: (row) => (
      <time
        dateTime={row.createdAt.toISOString()}
        title={formatGovernanceDateTime(row.createdAt)}
      >
        {formatDistanceToNow(row.createdAt, { addSuffix: true })}
      </time>
    ),
  },
  {
    id: "who",
    header: "Who",
    cell: (row) =>
      row.actorId
        ? (row.actorName ?? "Former member")
        : row.action === "moderation.auto_hide"
          ? "Automatic"
          : "System",
  },
  {
    id: "action",
    header: "Action",
    cell: (row) => row.label,
  },
  {
    id: "description",
    header: "Description",
    className: "min-w-64 whitespace-normal",
    cell: (row) => row.description,
  },
  {
    id: "target",
    header: "Target",
    cell: (row) =>
      row.href ? (
        <Link
          href={row.href}
          className="text-primary inline-flex h-11 items-center underline underline-offset-2"
        >
          Open {row.targetType}
        </Link>
      ) : null,
  },
];

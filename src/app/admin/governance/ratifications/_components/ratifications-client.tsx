"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { RatificationStatus } from "~/lib/governance/ratification";
import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { RATIFICATION_STATUS_LABELS } from "~/lib/governance/ratification";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { NativeSelect } from "~/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";

type Row =
  RouterOutputs["governance"]["ratification"]["adminList"]["items"][number];

type Props = {
  items: Row[];
  total: number;
  page: number;
  pageSize: number;
  status?: RatificationStatus;
};

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "CLOSED", label: "Closed" },
  { value: "CANCELLED", label: "Cancelled" },
];

function whenCell(row: Row) {
  if (row.status === "OPEN") {
    return `Closes ${formatGovernanceDateTime(row.closesAt)}`;
  }
  if (row.status === "CANCELLED" && row.cancelledAt) {
    return `Cancelled ${formatGovernanceDateTime(row.cancelledAt)}`;
  }
  return row.closedAt ? `Closed ${formatGovernanceDateTime(row.closedAt)}` : "";
}

function resultCell(row: Row) {
  if (row.status === "OPEN") return "Hidden until the vote closes";
  if (row.status === "CANCELLED") return "No result";
  const label = RATIFICATION_STATUS_LABELS[row.displayStatus];
  return row.tallies
    ? `${label}: ${row.tallies.yes} yes, ${row.tallies.no} no, ${row.tallies.abstain} abstain`
    : label;
}

export function RatificationsClient({
  items,
  total,
  page,
  pageSize,
  status,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / pageSize));

  function hrefFor(next: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  }

  const linkClass = cn(buttonVariants({ variant: "outline" }), "h-11");

  return (
    <div className="space-y-4 py-4">
      <div className="space-y-1">
        <label htmlFor="ratification-status" className="text-sm font-medium">
          Status
        </label>
        <NativeSelect
          id="ratification-status"
          className="h-11"
          value={status ?? ""}
          onChange={(e) =>
            router.push(
              hrefFor({ status: e.target.value || undefined, page: undefined }),
            )
          }
        >
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </NativeSelect>
      </div>

      {items.length === 0 ? (
        <p className="text-muted-foreground py-8 text-sm">
          {status
            ? "No member votes match this filter."
            : "No member votes yet. Open an accepted proposal to start one."}
        </p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proposal</TableHead>
                <TableHead>Process</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Closes or closed</TableHead>
                <TableHead>Turnout</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Link
                      href={`/admin/governance/proposals/${row.proposal.id}`}
                      className="text-primary inline-flex min-h-11 flex-col justify-center underline-offset-2 hover:underline"
                    >
                      {row.proposal.reference && (
                        <span className="font-mono text-sm">
                          {row.proposal.reference}
                        </span>
                      )}
                      <span className="text-sm">{row.proposal.title}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">{row.process.title}</TableCell>
                  <TableCell className="text-sm">
                    {RATIFICATION_STATUS_LABELS[row.displayStatus]}
                  </TableCell>
                  <TableCell className="text-sm">{whenCell(row)}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap">
                    {row.votedCount} of {row.eligibleCount}
                  </TableCell>
                  <TableCell className="text-sm">{resultCell(row)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pages > 1 && (
        <nav
          aria-label="Member vote pages"
          className="flex flex-wrap items-center gap-3"
        >
          {page > 1 && (
            <Link
              href={hrefFor({
                page: page - 1 === 1 ? undefined : String(page - 1),
              })}
              className={linkClass}
            >
              Previous
            </Link>
          )}
          <span className="text-sm">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link
              href={hrefFor({ page: String(page + 1) })}
              className={linkClass}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { ActivityRow } from "./activity-columns";
import type { ActionGroup } from "~/lib/governance/activity-log";
import { ACTION_GROUP_LABELS } from "~/lib/governance/activity-log";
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

import { activityColumns } from "./activity-columns";

type Props = {
  items: ActivityRow[];
  total: number;
  page: number;
  pageSize: number;
  actors: { id: string; name: string }[];
  group?: ActionGroup;
  actorId?: string;
  targetId?: string;
};

export function ActivityClient({
  items,
  total,
  page,
  pageSize,
  actors,
  group,
  actorId,
  targetId,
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

  function setFilter(key: "group" | "actor", value: string) {
    router.push(hrefFor({ [key]: value || undefined, page: undefined }));
  }

  const linkClass = cn(buttonVariants({ variant: "outline" }), "h-11");

  return (
    <div className="space-y-4 py-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1">
          <label htmlFor="activity-group" className="text-sm font-medium">
            Area
          </label>
          <NativeSelect
            id="activity-group"
            className="h-11"
            value={group ?? ""}
            onChange={(e) => setFilter("group", e.target.value)}
          >
            <option value="">All areas</option>
            {(Object.keys(ACTION_GROUP_LABELS) as ActionGroup[]).map((g) => (
              <option key={g} value={g}>
                {ACTION_GROUP_LABELS[g]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <label htmlFor="activity-actor" className="text-sm font-medium">
            Who
          </label>
          <NativeSelect
            id="activity-actor"
            className="h-11"
            value={actorId ?? ""}
            onChange={(e) => setFilter("actor", e.target.value)}
          >
            <option value="">Everyone</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        {targetId && (
          <Link
            href={hrefFor({ targetId: undefined, page: undefined })}
            className={linkClass}
          >
            Show all targets
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-muted-foreground py-8 text-sm">No activity yet.</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                {activityColumns.map((col) => (
                  <TableHead key={col.id}>{col.header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  {activityColumns.map((col) => (
                    <TableCell key={col.id} className={col.className}>
                      {col.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pages > 1 && (
        <nav
          aria-label="Activity pages"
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

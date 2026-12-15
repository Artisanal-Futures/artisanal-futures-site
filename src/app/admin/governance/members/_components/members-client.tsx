"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDate } from "~/lib/governance/dates";
import { api } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";

import { BlockMemberDialog } from "./block-member-dialog";

type Row = RouterOutputs["governance"]["block"]["list"][number];

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function MembersClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const utils = api.useUtils();
  // `target` outlives `open` so the title stays put while the dialog
  // animates closed.
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Row | null>(null);

  const unblock = api.governance.block.unblock.useMutation({
    onSuccess: async (r) => {
      toast.success(
        `Unblocked. Restored ${count(r.restoredProposals, "proposal", "proposals")} and ${count(r.restoredComments, "comment", "comments")}.`,
      );
      setOpen(false);
      await utils.governance.block.list.invalidate();
      router.refresh();
    },
    onError: (e) => {
      toast.error(e.message);
      setOpen(false);
    },
  });

  return (
    <div className="space-y-4 py-4">
      <div className="flex justify-end">
        <BlockMemberDialog />
      </div>

      {rows.length === 0 ? (
        <p className="text-muted-foreground py-8 text-sm">No one is blocked.</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Blocked</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Hidden content</TableHead>
                <TableHead className="bg-background sticky right-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.userId}>
                  <TableCell>
                    <div className="font-medium">
                      {row.name ?? row.username ?? "Unnamed member"}
                    </div>
                    {row.username && (
                      <div className="text-muted-foreground text-sm">
                        @{row.username}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="whitespace-nowrap">
                      {formatGovernanceDate(row.blockedAt)}
                    </div>
                    <div className="text-muted-foreground text-sm">
                      by {row.blockedBy ?? "former staff member"}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-64 min-w-40 break-words whitespace-normal">
                    {row.reason?.trim() ? row.reason : "No reason given"}
                  </TableCell>
                  <TableCell>
                    <div className="whitespace-nowrap">
                      {count(row.hiddenProposals, "proposal", "proposals")}
                    </div>
                    <div className="whitespace-nowrap">
                      {count(row.hiddenComments, "comment", "comments")}
                    </div>
                  </TableCell>
                  {/* Pinned so Unblock stays visible when the table scrolls. */}
                  <TableCell className="bg-background sticky right-0">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => {
                        setTarget(row);
                        setOpen(true);
                      }}
                    >
                      Unblock
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !unblock.isPending) setOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Unblock {target?.name ?? target?.username ?? "this member"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Their proposals and comments come back, except anything moderators
              hid separately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={unblock.isPending}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              className="h-11"
              disabled={unblock.isPending}
              onClick={() =>
                target && unblock.mutate({ userId: target.userId })
              }
            >
              {unblock.isPending ? "Unblocking..." : "Unblock"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

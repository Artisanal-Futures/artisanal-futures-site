"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button, buttonVariants } from "~/components/ui/button";

type Props = {
  proposalId: string;
  canEdit: boolean;
  editRemainingMs: number | null;
  canWithdraw: boolean;
};

function formatRemaining(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

export function AuthorActions({
  proposalId,
  canEdit,
  editRemainingMs,
  canWithdraw,
}: Props) {
  const router = useRouter();
  const withdraw = api.governance.proposal.withdraw.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="space-y-1">
          <Link
            href={`/governance/proposals/${proposalId}/edit`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}
          >
            <Pencil className="mr-1 size-4" aria-hidden />
            Edit proposal
          </Link>
          {editRemainingMs !== null && (
            <p className="text-muted-foreground text-sm">
              You can edit for {formatRemaining(editRemainingMs)} more.
            </p>
          )}
        </div>
      )}

      {canWithdraw && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" className="h-11 w-full">
              Withdraw proposal
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Withdraw this proposal?</AlertDialogTitle>
              <AlertDialogDescription>
                It stays visible as withdrawn, and you cannot undo this.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11">Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="h-11"
                disabled={withdraw.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  withdraw.mutate({ id: proposalId });
                }}
              >
                {withdraw.isPending ? "Withdrawing" : "Withdraw"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

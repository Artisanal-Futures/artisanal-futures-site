"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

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
import { Button } from "~/components/ui/button";

type Props = {
  emendationId: string;
  amendableId: string;
  /** The amendable's version shown in the comparison; accepting pins it. */
  amendableVersion: number | null;
  canReact: boolean;
  canWithdraw: boolean;
  canPromote: boolean;
};

function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  pendingLabel,
  pending,
  variant = "outline",
  onConfirm,
  conflict = null,
  onReload,
}: {
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  variant?: "default" | "outline" | "ghost";
  onConfirm: () => void;
  /** Server message when the confirm lost a race; swaps confirm for Reload. */
  conflict?: string | null;
  onReload?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant={variant} className="h-11 w-full">
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {conflict && (
          <p className="text-destructive text-sm" role="alert">
            {conflict}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
          {conflict && onReload ? (
            <Button
              type="button"
              className="h-11"
              onClick={() => {
                setOpen(false);
                onReload();
              }}
            >
              Reload
            </Button>
          ) : (
            <AlertDialogAction
              className="h-11"
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                onConfirm();
              }}
            >
              {pending ? pendingLabel : confirmLabel}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function AmendmentActions({
  emendationId,
  amendableId,
  amendableVersion,
  canReact,
  canWithdraw,
  canPromote,
}: Props) {
  const router = useRouter();
  const onError = (error: { message: string }) => toast.error(error.message);

  const [acceptConflict, setAcceptConflict] = useState<string | null>(null);
  const accept = api.governance.amendment.accept.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.push(`/governance/proposals/${amendableId}`);
    },
    onError: (error) => {
      if (error.data?.code === "CONFLICT") setAcceptConflict(error.message);
      else onError(error);
    },
  });
  const reject = api.governance.amendment.reject.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.refresh();
    },
    onError,
  });
  const withdraw = api.governance.amendment.withdraw.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.refresh();
    },
    onError,
  });
  const promote = api.governance.amendment.promote.useMutation({
    onSuccess: ({ message, proposalId }) => {
      toast.success(message);
      router.push(`/governance/proposals/${proposalId}`);
    },
    onError,
  });

  return (
    <div className="space-y-3">
      {canReact && amendableVersion !== null && (
        <>
          <ConfirmButton
            label="Accept amendment"
            variant="default"
            title="Accept this amendment?"
            description="Your proposal's title and text will be replaced with the amended version. This cannot be undone."
            confirmLabel="Accept"
            pendingLabel="Accepting"
            pending={accept.isPending}
            onConfirm={() =>
              accept.mutate({ emendationId, expectedVersion: amendableVersion })
            }
            conflict={acceptConflict}
            onReload={() => {
              setAcceptConflict(null);
              accept.reset();
              router.refresh();
            }}
          />
          <ConfirmButton
            label="Reject amendment"
            title="Reject this amendment?"
            description="Your proposal stays as it is. The amender can turn a rejected amendment into a proposal of their own."
            confirmLabel="Reject"
            pendingLabel="Rejecting"
            pending={reject.isPending}
            onConfirm={() => reject.mutate({ emendationId })}
          />
        </>
      )}
      {canWithdraw && (
        <ConfirmButton
          label="Withdraw amendment"
          variant="ghost"
          title="Withdraw this amendment?"
          description="It stays visible as withdrawn and can no longer be accepted. This cannot be undone."
          confirmLabel="Withdraw"
          pendingLabel="Withdrawing"
          pending={withdraw.isPending}
          onConfirm={() => withdraw.mutate({ emendationId })}
        />
      )}
      {canPromote && (
        <ConfirmButton
          label="Publish as a new proposal"
          variant="default"
          title="Publish this as a new proposal?"
          description="A new proposal with this title and text is published under your name. It counts toward your proposal limit."
          confirmLabel="Publish proposal"
          pendingLabel="Publishing"
          pending={promote.isPending || promote.isSuccess}
          onConfirm={() => promote.mutate({ emendationId })}
        />
      )}
    </div>
  );
}

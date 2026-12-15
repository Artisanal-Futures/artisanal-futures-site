"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type {
  ModerationStatus,
  ModerationTargetKind,
} from "~/lib/governance/moderation";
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
  moderationId: string;
  status: ModerationStatus;
  kind: ModerationTargetKind;
};

const NOUNS: Record<ModerationTargetKind, string> = {
  proposal: "proposal",
  comment: "comment",
  meeting: "meeting",
};

function Confirm({
  trigger,
  title,
  description,
  action,
  variant = "default",
  pending,
  onConfirm,
}: {
  trigger: string;
  title: string;
  description: string;
  action: string;
  variant?: "default" | "outline" | "destructive";
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant={variant}
          className="h-11"
          disabled={pending}
        >
          {trigger}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
          <AlertDialogAction className="h-11" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ModerationActions({ moderationId, status, kind }: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const handlers = {
    onSuccess: async (result: { message: string }) => {
      toast.success(result.message);
      await utils.governance.moderation.pendingCount.invalidate();
      router.refresh();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const hide = api.governance.moderation.hide.useMutation(handlers);
  const unhide = api.governance.moderation.unhide.useMutation(handlers);
  const dismiss = api.governance.moderation.dismiss.useMutation(handlers);
  const pending = hide.isPending || unhide.isPending || dismiss.isPending;
  const noun = NOUNS[kind];

  if (status === "hidden") {
    return (
      <Confirm
        trigger="Make visible again"
        title={`Show this ${noun} again?`}
        description="Everyone will be able to see it. Later reports will not hide it automatically, but you can still hide it by hand."
        action="Make visible"
        variant="outline"
        pending={pending}
        onConfirm={() => unhide.mutate({ moderationId })}
      />
    );
  }

  return (
    <>
      <Confirm
        trigger="Hide"
        title={`Hide this ${noun}?`}
        description="Only staff will be able to see it, and its author will be told it was hidden. You can make it visible again from the Hidden tab."
        action="Hide"
        variant="destructive"
        pending={pending}
        onConfirm={() => hide.mutate({ moderationId })}
      />
      {status === "pending" && (
        <Confirm
          trigger="Dismiss reports"
          title="Dismiss these reports?"
          description={`The ${noun} stays visible, and later reports will not hide it automatically.`}
          action="Dismiss reports"
          variant="outline"
          pending={pending}
          onConfirm={() => dismiss.mutate({ moderationId })}
        />
      )}
    </>
  );
}

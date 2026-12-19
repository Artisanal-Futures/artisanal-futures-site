"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { BLOCK_REASON_MAX } from "~/lib/validators/governance-blocking";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";

type Props = {
  userId: string;
  name: string;
  onBack?: () => void;
  onDone: () => void;
};

export function BlockConfirmStep({ userId, name, onBack, onDone }: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const block = api.governance.block.block.useMutation({
    onSuccess: async (result) => {
      toast.success(
        `Blocked. Hid ${result.hiddenProposals} ${
          result.hiddenProposals === 1 ? "proposal" : "proposals"
        } and ${result.hiddenComments} ${
          result.hiddenComments === 1 ? "comment" : "comments"
        }.`,
      );
      await utils.governance.block.list.invalidate();
      router.refresh();
      onDone();
    },
    onError: (e) => setError(e.message),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        block.mutate({ userId, reason: reason.trim() || undefined });
      }}
    >
      <p className="text-sm">
        Block <span className="font-medium">{name}</span>? Their published
        proposals and comments will be hidden, and they won&apos;t be able to
        post, support, comment or register for meetings. You can unblock them at
        any time.
      </p>
      <div className="space-y-1">
        <Label htmlFor="block-reason">Reason (optional)</Label>
        <Textarea
          id="block-reason"
          value={reason}
          maxLength={BLOCK_REASON_MAX}
          rows={3}
          onChange={(e) => setReason(e.target.value)}
          aria-describedby="block-reason-count"
        />
        <p id="block-reason-count" className="text-muted-foreground text-sm">
          {reason.length} of {BLOCK_REASON_MAX} characters
        </p>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {onBack && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={onBack}
            disabled={block.isPending}
          >
            Back
          </Button>
        )}
        <Button
          type="submit"
          variant="destructive"
          className="h-11"
          disabled={block.isPending}
        >
          {block.isPending ? "Blocking..." : "Block member"}
        </Button>
      </div>
    </form>
  );
}

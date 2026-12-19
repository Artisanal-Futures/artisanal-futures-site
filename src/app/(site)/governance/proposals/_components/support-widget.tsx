"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ThumbsUp } from "lucide-react";
import { toast } from "sonner";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button, buttonVariants } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";

type SerializedAbility = { ok: boolean; message: string | null };

type Props = {
  proposalId: string;
  supportsOpen: boolean;
  supportsCount: number | null;
  threshold: number | null;
  thresholdProgress: number | null;
  supportLimit: number | null;
  supported: boolean;
  remainingSupports: number | null;
  signedIn: boolean;
  canParticipate: boolean;
  support: SerializedAbility;
  unsupport: SerializedAbility;
  signInHref: string;
};

export function SupportWidget(props: Props) {
  const router = useRouter();
  const onSettled = {
    onSuccess: () => router.refresh(),
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const add = api.governance.proposal.support.useMutation(onSettled);
  const remove = api.governance.proposal.unsupport.useMutation(onSettled);
  const pending = add.isPending || remove.isPending;

  const countText =
    props.supportsCount === null
      ? "Support counts are hidden until evaluation."
      : `${props.supportsCount} ${props.supportsCount === 1 ? "support" : "supports"}`;

  return (
    <div className="space-y-4">
      <p className="text-lg font-semibold" aria-live="polite">
        {countText}
      </p>

      {props.threshold !== null && props.thresholdProgress !== null && (
        <div className="space-y-2">
          <Progress
            value={props.thresholdProgress}
            aria-label="Progress toward the support threshold"
          />
          <p className="text-muted-foreground text-sm">
            {props.supportsCount} of {props.threshold} supports needed
          </p>
        </div>
      )}

      {props.supportsOpen && !props.signedIn && (
        <Link
          href={props.signInHref}
          className={cn(buttonVariants(), "h-11 w-full")}
        >
          Sign in to support
        </Link>
      )}

      {props.supportsOpen && props.signedIn && !props.canParticipate && (
        <p className="text-muted-foreground text-sm">
          {props.support.message}
        </p>
      )}

      {props.supportsOpen && props.signedIn && props.canParticipate && (
        <>
          {props.supported ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              aria-pressed
              disabled={pending || !props.unsupport.ok}
              onClick={() => remove.mutate({ proposalId: props.proposalId })}
            >
              <Check className="mr-1 size-4" aria-hidden />
              {remove.isPending ? "Removing" : "Supported. Remove support"}
            </Button>
          ) : props.support.ok ? (
            <Button
              type="button"
              className="h-11 w-full"
              aria-pressed={false}
              disabled={pending}
              onClick={() => add.mutate({ proposalId: props.proposalId })}
            >
              <ThumbsUp className="mr-1 size-4" aria-hidden />
              {add.isPending ? "Supporting" : "Support"}
            </Button>
          ) : (
            <p className="text-muted-foreground text-sm">
              {props.support.message}
            </p>
          )}

          {props.remainingSupports !== null && props.supportLimit !== null && (
            <p className="text-muted-foreground text-sm">
              You have {props.remainingSupports} of {props.supportLimit}{" "}
              supports left in this process.
            </p>
          )}
        </>
      )}
    </div>
  );
}

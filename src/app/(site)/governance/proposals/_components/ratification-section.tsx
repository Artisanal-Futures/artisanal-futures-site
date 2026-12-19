"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type {
  BallotChoice,
  RatificationSummary,
} from "~/lib/governance/ratification";
import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDate } from "~/lib/governance/dates";
import {
  BALLOT_CHOICE_LABELS,
  BALLOT_CHOICES,
} from "~/lib/governance/ratification";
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
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";

import {
  outcomeSentence,
  RatificationBadge,
  RatificationSummaryBlock,
} from "./ratification-parts";

export type RatificationData =
  RouterOutputs["governance"]["ratification"]["forProposal"];

function VoteForm({
  ratificationId,
  proposalId,
}: {
  ratificationId: string;
  proposalId: string;
}) {
  const router = useRouter();
  const utils = api.useUtils();
  const [choice, setChoice] = useState<BallotChoice | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [hint, setHint] = useState(false);

  const cast = api.governance.ratification.cast.useMutation({
    onSuccess: async () => {
      setConfirmOpen(false);
      toast.success("You voted. Your choice is secret.");
      await utils.governance.ratification.forProposal.invalidate({
        proposalId,
      });
      router.refresh();
    },
    onError: (error) => {
      setConfirmOpen(false);
      toast.error(error.message);
    },
  });

  return (
    <form
      className="max-w-md space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!choice) {
          setHint(true);
          return;
        }
        setConfirmOpen(true);
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Your vote</legend>
        <RadioGroup
          value={choice ?? ""}
          onValueChange={(v) => {
            setChoice(v as BallotChoice);
            setHint(false);
          }}
          aria-describedby={hint ? "vote-hint" : undefined}
        >
          {BALLOT_CHOICES.map((value) => (
            <Label
              key={value}
              htmlFor={`vote-${value}`}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 text-base font-normal",
                choice === value && "border-primary bg-muted",
              )}
            >
              <RadioGroupItem id={`vote-${value}`} value={value} />
              {BALLOT_CHOICE_LABELS[value]}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      {hint && (
        <p id="vote-hint" role="alert" className="text-sm text-red-700">
          Pick Yes, No or Abstain first.
        </p>
      )}
      <Button type="submit" className="h-11">
        Cast my vote
      </Button>
      <p className="text-muted-foreground text-sm">
        Your vote is secret and can&apos;t be changed.
      </p>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cast your vote?</AlertDialogTitle>
            <AlertDialogDescription>
              You are voting {choice ? BALLOT_CHOICE_LABELS[choice] : ""}. Your
              vote is secret and can&apos;t be changed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={cast.isPending}>
              Go back
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              disabled={cast.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (choice) cast.mutate({ ratificationId, choice });
              }}
            >
              {cast.isPending ? "Casting" : "Cast vote"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

function VoterNote({
  data,
  proposalId,
  ratificationId,
  returnTo,
}: {
  data: RatificationData;
  proposalId: string;
  ratificationId: string;
  returnTo: string;
}) {
  const { canVote, voted } = data.viewer;
  if (voted) {
    return (
      <p className="text-sm font-medium">You voted. Your choice is secret.</p>
    );
  }
  if (!canVote) return null;
  if (canVote.ok) {
    return <VoteForm ratificationId={ratificationId} proposalId={proposalId} />;
  }
  if (canVote.reason === "sign_in") {
    return (
      <p className="text-sm">
        <Link
          href={`/auth/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`}
          className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
        >
          Sign in to vote
        </Link>
      </p>
    );
  }
  return <p className="text-muted-foreground text-sm">{canVote.message}</p>;
}

function PastVote({ summary }: { summary: RatificationSummary }) {
  const when = summary.closedAt ?? summary.cancelledAt;
  const text =
    summary.status === "CANCELLED"
      ? `Cancelled${summary.cancelReason ? `: ${summary.cancelReason}` : "."}`
      : (outcomeSentence(summary) ?? "Closed.");
  return (
    <li className="space-y-1 py-3 text-sm">
      {when && (
        <p className="font-medium">
          {formatGovernanceDate(when)}, version {summary.proposalVersion}
        </p>
      )}
      <p>{text}</p>
    </li>
  );
}

/**
 * The secret member vote on an accepted proposal. Shows the vote form while
 * open, the result once closed, and earlier votes in a list.
 */
export function RatificationSection({
  proposalId,
  accepted,
  initialData,
}: {
  proposalId: string;
  /** The answer is public and the proposal was accepted. */
  accepted: boolean;
  initialData: RatificationData;
}) {
  const { data = initialData } =
    api.governance.ratification.forProposal.useQuery(
      { proposalId },
      { initialData },
    );
  const { latest, history } = data;
  const returnTo = `/governance/proposals/${proposalId}`;

  if (!latest && !(data.process.ratificationEnabled && accepted)) return null;

  return (
    <section aria-labelledby="ratification-heading" className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="ratification-heading" className="text-2xl font-semibold">
          Member vote
        </h2>
        <RatificationBadge status={data.displayStatus} />
      </div>

      {latest ? (
        <>
          <RatificationSummaryBlock summary={latest} />
          {latest.status === "OPEN" && (
            <VoterNote
              data={data}
              proposalId={proposalId}
              ratificationId={latest.id}
              returnTo={returnTo}
            />
          )}
        </>
      ) : (
        <p className="text-muted-foreground max-w-xl text-sm">
          This proposal was accepted. Members will get one secret vote on it
          once staff open the vote.
        </p>
      )}

      {history.length > 0 && (
        <details className="max-w-xl">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
            Earlier votes ({history.length})
          </summary>
          <ul className="divide-border divide-y border-t">
            {history.map((summary) => (
              <PastVote key={summary.id} summary={summary} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

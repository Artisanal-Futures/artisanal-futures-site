import { CircleCheck, CircleSlash, CircleX, Vote } from "lucide-react";

import type {
  BallotChoice,
  RatificationDisplayStatus,
  RatificationSummary,
} from "~/lib/governance/ratification";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import {
  BALLOT_CHOICE_LABELS,
  describeOutcome,
  RATIFICATION_STATUS_LABELS,
  tallyOutcome,
} from "~/lib/governance/ratification";
import { cn } from "~/lib/utils";

const BADGE_STYLES: Record<
  Exclude<RatificationDisplayStatus, "none">,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  open: {
    icon: Vote,
    className:
      "border-sky-700 text-sky-900 dark:border-sky-400 dark:text-sky-100",
  },
  passed: {
    icon: CircleCheck,
    className:
      "border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-100",
  },
  not_ratified: {
    icon: CircleX,
    className:
      "border-red-700 text-red-900 dark:border-red-400 dark:text-red-100",
  },
  cancelled: {
    icon: CircleSlash,
    className: "border-border text-muted-foreground",
  },
};

export function RatificationBadge({
  status,
  className,
}: {
  status: RatificationDisplayStatus;
  className?: string;
}) {
  if (status === "none") return null;
  const { icon: Icon, className: tone } = BADGE_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium",
        tone,
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {RATIFICATION_STATUS_LABELS[status]}
    </span>
  );
}

function percent(part: number, whole: number) {
  return whole <= 0 ? 0 : Math.round((part / whole) * 100);
}

function Bar({
  label,
  value,
  className,
}: {
  label: string;
  value: number;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-label={label}
      className="bg-muted h-2.5 w-full overflow-hidden rounded-full"
    >
      <div
        className={cn("h-full rounded-full", className ?? "bg-primary")}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

export function quorumText(summary: RatificationSummary) {
  if (summary.quorumRequired === 0) return "No minimum turnout is needed.";
  return `Quorum: ${summary.quorumRequired} ${
    summary.quorumRequired === 1 ? "vote" : "votes"
  } needed`;
}

/** Who has voted so far, never what they chose. */
export function TurnoutBar({
  summary,
  className,
}: {
  summary: RatificationSummary;
  className?: string;
}) {
  const share = percent(summary.votedCount, summary.eligibleCount);
  return (
    <div className={cn("space-y-1", className)}>
      <Bar label="Member vote turnout" value={share} />
      <p className="text-sm">
        {summary.votedCount} of {summary.eligibleCount} members have voted
      </p>
      <p className="text-muted-foreground text-sm">{quorumText(summary)}</p>
    </div>
  );
}

export function outcomeSentence(summary: RatificationSummary): string | null {
  if (summary.status !== "CLOSED" || !summary.tallies) return null;
  const { yes, no, abstain } = summary.tallies;
  const result = tallyOutcome({
    eligible: summary.eligibleCount,
    quorumPercent: summary.quorumPercent,
    passRule: summary.passRule,
    yes,
    no,
    abstain,
  });
  return describeOutcome({
    ...result,
    outcome: summary.outcome ?? result.outcome,
    eligible: summary.eligibleCount,
    yes,
    no,
    abstain,
  });
}

const CHOICE_BARS: { choice: BallotChoice; className: string }[] = [
  { choice: "YES", className: "bg-emerald-700" },
  { choice: "NO", className: "bg-red-700" },
  { choice: "ABSTAIN", className: "bg-zinc-600" },
];

export function ResultBars({
  summary,
  className,
}: {
  summary: RatificationSummary;
  className?: string;
}) {
  if (!summary.tallies) return null;
  const tallies = summary.tallies;
  const cast = tallies.yes + tallies.no + tallies.abstain;
  const quorumMet = cast >= summary.quorumRequired;
  const counts: Record<BallotChoice, number> = {
    YES: tallies.yes,
    NO: tallies.no,
    ABSTAIN: tallies.abstain,
  };
  return (
    <div className={cn("space-y-4", className)}>
      <ul className="space-y-3">
        {CHOICE_BARS.map(({ choice, className: tone }) => {
          const share = percent(counts[choice], cast);
          const label = BALLOT_CHOICE_LABELS[choice];
          return (
            <li key={choice} className="space-y-1">
              <p className="text-sm">
                <span className="font-medium">{label}</span>: {counts[choice]}{" "}
                {counts[choice] === 1 ? "vote" : "votes"} ({share}%)
              </p>
              <Bar
                label={`${label} share of votes`}
                value={share}
                className={tone}
              />
            </li>
          );
        })}
      </ul>
      <p className="text-sm">
        {quorumMet
          ? `Quorum met: ${cast} of ${summary.eligibleCount} members voted, ${summary.quorumRequired} needed.`
          : `Quorum not met: ${cast} of ${summary.eligibleCount} members voted, ${summary.quorumRequired} needed.`}
      </p>
    </div>
  );
}

export function ClosingLine({ summary }: { summary: RatificationSummary }) {
  if (summary.status === "OPEN") {
    return (
      <p className="text-sm">
        Voting closes{" "}
        <time dateTime={summary.closesAt.toISOString()} className="font-medium">
          {formatGovernanceDateTime(summary.closesAt)}
        </time>
        .
      </p>
    );
  }
  const when = summary.closedAt ?? summary.cancelledAt;
  if (!when) return null;
  return (
    <p className="text-muted-foreground text-sm">
      {summary.status === "CANCELLED" ? "Cancelled" : "Closed"}{" "}
      <time dateTime={when.toISOString()}>
        {formatGovernanceDateTime(when)}
      </time>
      .
    </p>
  );
}

/** Status, result or cancel note for one vote. Shared by the public page and admin. */
export function RatificationSummaryBlock({
  summary,
}: {
  summary: RatificationSummary;
}) {
  if (summary.status === "OPEN") {
    return (
      <div className="space-y-3">
        <ClosingLine summary={summary} />
        <TurnoutBar summary={summary} className="max-w-xl" />
      </div>
    );
  }
  if (summary.status === "CANCELLED") {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">This vote was cancelled.</p>
        {summary.cancelReason && (
          <p className="text-sm whitespace-pre-line">{summary.cancelReason}</p>
        )}
        <ClosingLine summary={summary} />
      </div>
    );
  }
  const sentence = outcomeSentence(summary);
  return (
    <div className="space-y-3">
      {sentence && <p className="text-sm">{sentence}</p>}
      <ResultBars summary={summary} className="max-w-xl" />
      <ClosingLine summary={summary} />
    </div>
  );
}

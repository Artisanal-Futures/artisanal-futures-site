import type { ProposalState } from "./constants";

import { type Viewer } from "./abilities";
import { isGovernanceStaff } from "./roles";

/*
 * Local unions mirroring the Prisma enums, so this module (and the tests)
 * never import from "generated/prisma".
 */
export type RatificationStatus = "OPEN" | "CLOSED" | "CANCELLED";
export type RatificationOutcome = "PASSED" | "FAILED_QUORUM" | "FAILED_VOTE";
export type BallotChoice = "YES" | "NO" | "ABSTAIN";
export type PassRule = "MAJORITY_OF_CAST" | "TWO_THIRDS_OF_CAST";

export const BALLOT_CHOICES = [
  "YES",
  "NO",
  "ABSTAIN",
] as const satisfies readonly BallotChoice[];
export const PASS_RULES = [
  "MAJORITY_OF_CAST",
  "TWO_THIRDS_OF_CAST",
] as const satisfies readonly PassRule[];
export const RATIFICATION_STATUSES = [
  "OPEN",
  "CLOSED",
  "CANCELLED",
] as const satisfies readonly RatificationStatus[];

export type RatificationDisplayStatus =
  | "none"
  | "open"
  | "passed"
  | "not_ratified"
  | "cancelled";

/* ------------------------------------------------------------------ */
/* Tally                                                               */
/* ------------------------------------------------------------------ */

/** Votes needed for quorum: at least 1 when there are voters and pct > 0. */
export function quorumRequired(
  eligible: number,
  quorumPercent: number,
): number {
  if (!Number.isFinite(eligible) || eligible <= 0) return 0;
  const pct = Number.isFinite(quorumPercent)
    ? Math.min(100, Math.max(0, quorumPercent))
    : 0;
  if (pct === 0) return 0;
  return Math.max(1, Math.ceil((eligible * pct) / 100));
}

export type TallyInput = {
  eligible: number;
  quorumPercent: number;
  passRule: PassRule;
  yes: number;
  no: number;
  abstain: number;
};

export type TallyResult = {
  outcome: RatificationOutcome;
  quorumRequired: number;
  cast: number;
  quorumMet: boolean;
};

export function tallyOutcome(input: TallyInput): TallyResult {
  const { eligible, quorumPercent, passRule, yes, no, abstain } = input;
  const cast = yes + no + abstain;
  const required = quorumRequired(eligible, quorumPercent);
  const quorumMet = cast >= required;

  let outcome: RatificationOutcome;
  if (!quorumMet) {
    outcome = "FAILED_QUORUM";
  } else if (passRule === "TWO_THIRDS_OF_CAST") {
    outcome = yes > 0 && 3 * yes >= 2 * (yes + no) ? "PASSED" : "FAILED_VOTE";
  } else {
    outcome = yes > no ? "PASSED" : "FAILED_VOTE";
  }

  return { outcome, quorumRequired: required, cast, quorumMet };
}

/* ------------------------------------------------------------------ */
/* Voting window                                                       */
/* ------------------------------------------------------------------ */

export const RATIFICATION_WINDOW = {
  defaultDays: 7,
  minDays: 1,
  maxDays: 60,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export type WindowCheck = { ok: true } | { ok: false; message: string };

export function validateClosesAt(
  closesAt: Date,
  now: Date,
  /** Dev test mode only: a shorter minimum window, in milliseconds. */
  options?: { minMs?: number },
): WindowCheck {
  const ms = closesAt.getTime() - now.getTime();
  if (Number.isNaN(ms)) return { ok: false, message: "Pick a closing time." };
  if (options?.minMs !== undefined) {
    if (ms < options.minMs) {
      return {
        ok: false,
        message: `Pick a closing time at least ${Math.ceil(options.minMs / 60000)} minutes away.`,
      };
    }
  } else if (ms < RATIFICATION_WINDOW.minDays * DAY_MS) {
    return {
      ok: false,
      message: `Pick a closing time at least ${RATIFICATION_WINDOW.minDays} day away.`,
    };
  }
  if (ms > RATIFICATION_WINDOW.maxDays * DAY_MS) {
    return {
      ok: false,
      message: `Pick a closing time no more than ${RATIFICATION_WINDOW.maxDays} days away.`,
    };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

export function ratificationStatusFor(
  latest: {
    status: RatificationStatus;
    outcome: RatificationOutcome | null;
  } | null,
): RatificationDisplayStatus {
  if (!latest) return "none";
  if (latest.status === "OPEN") return "open";
  if (latest.status === "CANCELLED") return "cancelled";
  return latest.outcome === "PASSED" ? "passed" : "not_ratified";
}

type StatusLike = {
  status: RatificationStatus;
  outcome: RatificationOutcome | null;
};

/**
 * The newest CLOSED vote from a list ordered newest first. A cancelled or
 * still open re-run does not replace the result of an earlier closed vote.
 */
export function latestClosedRatification<T extends StatusLike>(
  newestFirst: readonly T[],
): T | null {
  return newestFirst.find((row) => row.status === "CLOSED") ?? null;
}

/**
 * Where the proposal stands after its member votes: ratified, not ratified,
 * or null before any vote has closed. Null when the process has no votes.
 */
export function ratificationStanding(
  process: { ratificationEnabled: boolean },
  latestClosed: StatusLike | null,
): "passed" | "not_ratified" | null {
  if (!process.ratificationEnabled || !latestClosed) return null;
  const status = ratificationStatusFor(latestClosed);
  return status === "passed" || status === "not_ratified" ? status : null;
}

export type RatificationRow = {
  id: string;
  status: RatificationStatus;
  outcome: RatificationOutcome | null;
  proposalVersion: number;
  passRule: PassRule;
  quorumPercent: number;
  opensAt: Date;
  closesAt: Date;
  closedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  eligibleCount: number;
  votedCount: number;
  yesCount: number | null;
  noCount: number | null;
  abstainCount: number | null;
};

export type RatificationSummary = {
  id: string;
  status: RatificationStatus;
  outcome: RatificationOutcome | null;
  proposalVersion: number;
  passRule: PassRule;
  quorumPercent: number;
  opensAt: Date;
  closesAt: Date;
  closedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  eligibleCount: number;
  votedCount: number;
  quorumRequired: number;
  /** Only once the vote is CLOSED; null while open and after a cancel. */
  tallies: { yes: number; no: number; abstain: number } | null;
};

/** The public shape of a vote. Tallies never leave the server before close. */
export function summarizeRatification(
  row: RatificationRow,
): RatificationSummary {
  const closed = row.status === "CLOSED";
  return {
    id: row.id,
    status: row.status,
    outcome: closed ? row.outcome : null,
    proposalVersion: row.proposalVersion,
    passRule: row.passRule,
    quorumPercent: row.quorumPercent,
    opensAt: row.opensAt,
    closesAt: row.closesAt,
    closedAt: row.closedAt,
    cancelledAt: row.cancelledAt,
    cancelReason: row.status === "CANCELLED" ? row.cancelReason : null,
    eligibleCount: row.eligibleCount,
    votedCount: row.votedCount,
    quorumRequired: quorumRequired(row.eligibleCount, row.quorumPercent),
    tallies: closed
      ? {
          yes: row.yesCount ?? 0,
          no: row.noCount ?? 0,
          abstain: row.abstainCount ?? 0,
        }
      : null,
  };
}

/** Whether an OPEN vote is past its closing time and should be closed. */
export function isOverdue(
  ratification: { status: RatificationStatus; closesAt: Date },
  now: Date,
): boolean {
  return (
    ratification.status === "OPEN" &&
    ratification.closesAt.getTime() <= now.getTime()
  );
}

/** Ballot counts from a `groupBy` on choice; missing choices count 0. */
export function countsByChoice(
  groups: readonly { choice: BallotChoice; count: number }[],
): { yes: number; no: number; abstain: number } {
  const counts = { yes: 0, no: 0, abstain: 0 };
  for (const { choice, count } of groups) {
    if (choice === "YES") counts.yes += count;
    else if (choice === "NO") counts.no += count;
    else if (choice === "ABSTAIN") counts.abstain += count;
  }
  return counts;
}

/* ------------------------------------------------------------------ */
/* Abilities                                                           */
/* ------------------------------------------------------------------ */

export type OpenDenyReason =
  | "not_staff"
  | "disabled"
  | "not_accepted"
  | "answer_unpublished"
  | "not_published"
  | "withdrawn"
  | "hidden"
  | "is_emendation"
  | "already_open"
  | "already_passed";

export type OpenAbility = { ok: true } | { ok: false; reason: OpenDenyReason };

export const OPEN_DENY_COPY: Record<OpenDenyReason, string> = {
  not_staff: "Only staff can open a member vote.",
  disabled: "Member votes are not turned on for this process.",
  not_accepted: "Only accepted proposals can go to a member vote.",
  answer_unpublished: "Publish the answer before opening a member vote.",
  not_published: "This proposal has not been published yet.",
  withdrawn: "This proposal has been withdrawn.",
  hidden: "This proposal is hidden.",
  is_emendation: "Amendments do not go to a member vote.",
  already_open: "A member vote is already open for this proposal.",
  already_passed: "This proposal has already been ratified.",
};

export type CanOpenInput = {
  viewer: Viewer;
  process: { ratificationEnabled: boolean };
  proposal: {
    state: ProposalState;
    answerPublishedAt: Date | null;
    publishedAt: Date | null;
    withdrawnAt: Date | null;
    hiddenAt: Date | null;
    isEmendation: boolean;
  };
  latest: {
    status: RatificationStatus;
    outcome: RatificationOutcome | null;
  } | null;
};

export function canOpenRatification(args: CanOpenInput): OpenAbility {
  const { viewer, process, proposal, latest } = args;
  const deny = (reason: OpenDenyReason): OpenAbility => ({ ok: false, reason });

  if (!viewer || !isGovernanceStaff(viewer.role)) return deny("not_staff");
  if (!process.ratificationEnabled) return deny("disabled");
  if (proposal.state !== "ACCEPTED") return deny("not_accepted");
  if (!proposal.answerPublishedAt) return deny("answer_unpublished");
  if (!proposal.publishedAt) return deny("not_published");
  if (proposal.withdrawnAt) return deny("withdrawn");
  if (proposal.hiddenAt) return deny("hidden");
  if (proposal.isEmendation) return deny("is_emendation");
  const status = ratificationStatusFor(latest);
  if (status === "open") return deny("already_open");
  if (status === "passed") return deny("already_passed");
  return { ok: true };
}

export type VoteDenyReason = "closed" | "not_eligible" | "already_voted";

export type VoteAbility = { ok: true } | { ok: false; reason: VoteDenyReason };

export const VOTE_DENY_COPY: Record<VoteDenyReason, string> = {
  closed: "This vote is closed.",
  not_eligible: "You are not on the voter list for this vote.",
  already_voted: "You have already voted. Votes are final.",
};

/** Blocked members are allowed to vote, so no blocked flag is checked here. */
export function canVote(args: {
  ratification: { status: RatificationStatus; closesAt: Date };
  voter: { votedAt: Date | null } | null;
  now: Date;
}): VoteAbility {
  const { ratification, voter, now } = args;
  if (
    ratification.status !== "OPEN" ||
    now.getTime() >= ratification.closesAt.getTime()
  ) {
    return { ok: false, reason: "closed" };
  }
  if (!voter) return { ok: false, reason: "not_eligible" };
  if (voter.votedAt) return { ok: false, reason: "already_voted" };
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Labels and copy                                                     */
/* ------------------------------------------------------------------ */

export const BALLOT_CHOICE_LABELS: Record<BallotChoice, string> = {
  YES: "Yes",
  NO: "No",
  ABSTAIN: "Abstain",
};

export const PASS_RULE_LABELS: Record<PassRule, string> = {
  MAJORITY_OF_CAST: "More yes than no",
  TWO_THIRDS_OF_CAST: "Two thirds yes",
};

export const RATIFICATION_STATUS_LABELS: Record<
  RatificationDisplayStatus,
  string
> = {
  none: "No member vote",
  open: "Member vote open",
  passed: "Ratified",
  not_ratified: "Not ratified",
  cancelled: "Vote cancelled",
};

export function describeOutcome(
  result: TallyResult & {
    eligible: number;
    yes: number;
    no: number;
    abstain: number;
  },
): string {
  const { outcome, cast, eligible, yes, no, abstain } = result;
  const required = result.quorumRequired;
  if (outcome === "FAILED_QUORUM") {
    return `Not ratified: only ${cast} of ${eligible} members voted, short of the ${required} needed.`;
  }
  const head = outcome === "PASSED" ? "Ratified" : "Not ratified";
  return `${head}: ${yes} yes, ${no} no, ${abstain} abstain. ${cast} of ${eligible} members voted (quorum ${required}).`;
}

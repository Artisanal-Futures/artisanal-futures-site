import type { GovernanceRole, ProposalState } from "./constants";
import type { PhaseRules } from "./phase-rules";
import type { RatificationOutcome, RatificationStatus } from "./ratification";

import { ratificationStanding } from "./ratification";
import { isGovernanceStaff } from "./roles";

export const IMPLEMENTATION_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "PAUSED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type ImplementationStatus = (typeof IMPLEMENTATION_STATUSES)[number];

const STATUS_LABELS: Record<ImplementationStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function implementationStatusLabel(
  status: ImplementationStatus,
): string {
  return STATUS_LABELS[status];
}

/**
 * COMPLETED forces 100 and NOT_STARTED forces 0; anything else is rounded
 * and clamped to 0..100.
 */
export function normalizeProgress(
  status: ImplementationStatus,
  progress: number,
): number {
  if (status === "COMPLETED") return 100;
  if (status === "NOT_STARTED") return 0;
  if (!Number.isFinite(progress)) return 0;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export type ImplementationProposal = {
  state: ProposalState;
  publishedAt: Date | null;
  withdrawnAt: Date | null;
  hiddenAt: Date | null;
  isEmendation: boolean;
};

export type ImplementationRatification = {
  process: { ratificationEnabled: boolean };
  /** Newest CLOSED member vote (see `latestClosedRatification`). */
  latestClosed: {
    status: RatificationStatus;
    outcome: RatificationOutcome | null;
  } | null;
};

/**
 * True when a member vote in a ratification process failed and no later
 * vote has passed. Implementation is then hidden from the public; staff
 * still see it with a note.
 */
export function hiddenByRatification(
  ratification: ImplementationRatification,
): boolean {
  return (
    ratificationStanding(ratification.process, ratification.latestClosed) ===
    "not_ratified"
  );
}

/**
 * Implementation is public only for accepted, visible answers that were not
 * turned down by a member vote.
 */
export function implementationVisible(
  proposal: ImplementationProposal,
  rules: Pick<PhaseRules, "answersVisible">,
  ratification: ImplementationRatification,
): boolean {
  return (
    proposal.state === "ACCEPTED" &&
    rules.answersVisible &&
    proposal.publishedAt !== null &&
    proposal.withdrawnAt === null &&
    proposal.hiddenAt === null &&
    !proposal.isEmendation &&
    !hiddenByRatification(ratification)
  );
}

/** Only governance staff post implementation updates. */
export function canTrackImplementation(
  viewer: { role: GovernanceRole } | null | undefined,
  _proposal?: unknown,
): boolean {
  return !!viewer && isGovernanceStaff(viewer.role);
}

/** "60% complete" style label for the progress bar. */
export function progressLabel(progress: number): string {
  return `${progress}% complete`;
}

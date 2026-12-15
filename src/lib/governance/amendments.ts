import type { AmendmentState, AmendmentsVisibility } from "./constants";

export type AmendmentReaction = "accept" | "reject";

/**
 * Whether a viewer may see a published amendment. With PARTICIPANTS
 * visibility only the amender, the author of the amended proposal (who has
 * to respond) and staff see it, as in Decidim.
 */
export function amendmentVisible(
  visibility: AmendmentsVisibility,
  viewerId: string | null,
  amenderId: string,
  isStaff: boolean,
  amendableAuthorId: string | null = null,
): boolean {
  if (visibility === "ALL" || isStaff) return true;
  if (viewerId === null) return false;
  return viewerId === amenderId || viewerId === amendableAuthorId;
}

/** Reactions the state machine allows; who may react is checked in abilities. */
export function allowedReactions(state: AmendmentState): AmendmentReaction[] {
  return state === "EVALUATING" ? ["accept", "reject"] : [];
}

/** Rejected amendments that have not become a proposal yet. */
export function isPromotable(amendment: {
  state: AmendmentState;
  promotedProposalId: string | null;
}): boolean {
  return amendment.state === "REJECTED" && amendment.promotedProposalId === null;
}

/** Amendments other people see: drafts stay private to the amender. */
export function isPublicAmendmentState(state: AmendmentState): boolean {
  return state !== "DRAFT";
}

const LABELS: Record<AmendmentState, string> = {
  DRAFT: "Draft",
  EVALUATING: "Waiting for a response",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

export function amendmentStateLabel(state: AmendmentState): string {
  return LABELS[state];
}

import type { ProposalState } from "./constants";

export type DisplayState =
  | "withdrawn"
  | "not_answered"
  | "evaluating"
  | "accepted"
  | "rejected";

const STATE_TO_DISPLAY: Record<ProposalState, DisplayState> = {
  NOT_ANSWERED: "not_answered",
  EVALUATING: "evaluating",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
};

/** Withdrawal wins over any answer; otherwise the published state. */
export function displayState(proposal: {
  state: ProposalState;
  withdrawnAt: Date | null;
}): DisplayState {
  if (proposal.withdrawnAt) return "withdrawn";
  return STATE_TO_DISPLAY[proposal.state];
}

const DISPLAY_LABELS: Record<DisplayState, string> = {
  withdrawn: "Withdrawn",
  not_answered: "Not answered",
  evaluating: "Evaluating",
  accepted: "Accepted",
  rejected: "Rejected",
};

export function displayStateLabel(state: DisplayState): string {
  return DISPLAY_LABELS[state];
}

const PROPOSAL_STATE_LABELS: Record<ProposalState, string> = {
  NOT_ANSWERED: "Not answered",
  EVALUATING: "Evaluating",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
};

export function proposalStateLabel(state: ProposalState): string {
  return PROPOSAL_STATE_LABELS[state];
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}

/** "$12.50" style input to cents; null for blank or invalid input. */
export function dollarsToCents(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function centsToDollars(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

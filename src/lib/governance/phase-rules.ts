import { GOVERNANCE_PHASES, type GovernancePhase } from "./constants";

export type PhaseRules = {
  /** Non-staff can see the process and its content. */
  publiclyVisible: boolean;
  createProposals: boolean;
  officialProposals: boolean;
  authorEdit: boolean;
  withdraw: boolean;
  supports: boolean;
  supportCountsVisible: boolean;
  endorsements: boolean;
  /** Create, edit and vote on comments. Deleting your own is always allowed. */
  commentsOpen: boolean;
  createAmendments: boolean;
  reactToAmendments: boolean;
  promoteAmendments: boolean;
  valuation: boolean;
  publishAnswers: boolean;
  answersVisible: boolean;
};

const F = false;
const T = true;

/** Phase defaults before per-process switches are applied. */
export const PHASE_RULES: Record<GovernancePhase, PhaseRules> = {
  DRAFT: {
    publiclyVisible: F,
    createProposals: F,
    officialProposals: F,
    authorEdit: F,
    withdraw: F,
    supports: F,
    supportCountsVisible: F,
    endorsements: F,
    commentsOpen: F,
    createAmendments: F,
    reactToAmendments: F,
    promoteAmendments: F,
    valuation: F,
    publishAnswers: F,
    answersVisible: F,
  },
  COLLECTING: {
    publiclyVisible: T,
    createProposals: T,
    officialProposals: T,
    authorEdit: T,
    withdraw: T,
    supports: F,
    supportCountsVisible: T,
    endorsements: T,
    commentsOpen: T,
    createAmendments: T,
    reactToAmendments: T,
    promoteAmendments: T,
    valuation: T,
    publishAnswers: F,
    answersVisible: T,
  },
  SUPPORTING: {
    publiclyVisible: T,
    createProposals: F,
    officialProposals: T,
    authorEdit: T,
    withdraw: T,
    supports: T,
    supportCountsVisible: T,
    endorsements: T,
    commentsOpen: T,
    createAmendments: F,
    reactToAmendments: T,
    promoteAmendments: F,
    valuation: T,
    publishAnswers: F,
    answersVisible: T,
  },
  EVALUATING: {
    publiclyVisible: T,
    createProposals: F,
    officialProposals: T,
    authorEdit: F,
    withdraw: T,
    supports: F,
    supportCountsVisible: T,
    endorsements: F,
    commentsOpen: T,
    createAmendments: F,
    reactToAmendments: F,
    promoteAmendments: F,
    valuation: T,
    publishAnswers: T,
    answersVisible: T,
  },
  CLOSED: {
    publiclyVisible: T,
    createProposals: F,
    officialProposals: F,
    authorEdit: F,
    withdraw: F,
    supports: F,
    supportCountsVisible: T,
    endorsements: F,
    commentsOpen: F,
    createAmendments: F,
    reactToAmendments: F,
    promoteAmendments: F,
    valuation: T,
    publishAnswers: T,
    answersVisible: T,
  },
};

/** The process fields that switch phase rules off. */
export type ProcessSwitches = {
  phase: GovernancePhase;
  endorsementsEnabled: boolean;
  commentsEnabled: boolean;
  amendmentsEnabled: boolean;
  officialProposalsEnabled: boolean;
  hideSupportCountsDuringSupporting: boolean;
};

/** Phase defaults combined with the process switches. */
export function getEffectiveRules(process: ProcessSwitches): PhaseRules {
  const base = PHASE_RULES[process.phase];
  const hideCounts =
    process.hideSupportCountsDuringSupporting &&
    (process.phase === "COLLECTING" || process.phase === "SUPPORTING");
  return {
    ...base,
    officialProposals:
      base.officialProposals && process.officialProposalsEnabled,
    supportCountsVisible: base.supportCountsVisible && !hideCounts,
    endorsements: base.endorsements && process.endorsementsEnabled,
    commentsOpen: base.commentsOpen && process.commentsEnabled,
    createAmendments: base.createAmendments && process.amendmentsEnabled,
    reactToAmendments: base.reactToAmendments && process.amendmentsEnabled,
    promoteAmendments: base.promoteAmendments && process.amendmentsEnabled,
  };
}

export function phaseIndex(phase: GovernancePhase): number {
  return GOVERNANCE_PHASES.indexOf(phase);
}

export function nextPhase(phase: GovernancePhase): GovernancePhase | null {
  return GOVERNANCE_PHASES[phaseIndex(phase) + 1] ?? null;
}

export function isForwardTransition(
  from: GovernancePhase,
  to: GovernancePhase,
): boolean {
  return phaseIndex(to) > phaseIndex(from);
}

export type TransitionResult =
  | { ok: true }
  | { ok: false; reason: "same_phase" | "has_published_proposals" };

/**
 * Admins may move a process to any phase, except back to DRAFT once
 * proposals have been published (DRAFT hides the process from the public).
 */
export function canTransition(
  from: GovernancePhase,
  to: GovernancePhase,
  { publishedCount }: { publishedCount: number },
): TransitionResult {
  if (from === to) return { ok: false, reason: "same_phase" };
  if (to === "DRAFT" && publishedCount > 0) {
    return { ok: false, reason: "has_published_proposals" };
  }
  return { ok: true };
}

const PHASE_LABELS: Record<GovernancePhase, string> = {
  DRAFT: "Draft",
  COLLECTING: "Collecting proposals",
  SUPPORTING: "Supporting proposals",
  EVALUATING: "Evaluating proposals",
  CLOSED: "Results",
};

const PHASE_DESCRIPTIONS: Record<GovernancePhase, string> = {
  DRAFT: "Only staff can see this process while it is being set up.",
  COLLECTING:
    "Members can submit proposals, comment, endorse and suggest amendments.",
  SUPPORTING: "Participants can support the proposals they want to move forward.",
  EVALUATING: "Staff are reviewing proposals and publishing answers.",
  CLOSED: "This process has finished. Answers and results are published.",
};

export function phaseLabel(phase: GovernancePhase): string {
  return PHASE_LABELS[phase];
}

export function phaseDescription(phase: GovernancePhase): string {
  return PHASE_DESCRIPTIONS[phase];
}

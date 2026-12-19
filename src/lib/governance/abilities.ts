/**
 * Governance permission checks. Every function returns an `Ability` so the
 * UI can either hide an action or show why it is unavailable (no dead
 * controls), and the server can reject with the same reason.
 *
 * Pure: callers load the data and pass plain values in.
 */
import {
  type AmendmentState,
  type GovernanceRole,
  MAX_COMMENT_DEPTH,
  type ProposalState,
} from "./constants";
import { isWithinEditWindow } from "./edit-window";
import { getEffectiveRules, type ProcessSwitches } from "./phase-rules";
import { BLOCKED_PARTICIPATION_MESSAGE } from "./blocking";
import {
  canAuthorProposals,
  canParticipate,
  isGovernanceAdmin,
  isGovernanceStaff,
} from "./roles";

export type DenyReason =
  | "sign_in"
  | "guest_account"
  | "not_author_role"
  | "not_staff"
  | "not_admin"
  | "phase"
  | "proposal_limit_reached"
  | "not_owner"
  | "not_published"
  | "withdrawn"
  | "hidden"
  | "edit_window_expired"
  | "already_answered"
  | "has_supports"
  | "is_emendation"
  | "rejected"
  | "already_supported"
  | "not_supported"
  | "support_limit_reached"
  | "threshold_reached"
  | "own_proposal"
  | "max_depth"
  | "comment_removed"
  | "amendment_not_pending"
  | "amendment_not_rejected"
  | "already_promoted"
  | "not_amendable_owner"
  | "registrations_disabled"
  | "registration_closed"
  | "meeting_full"
  | "already_registered"
  | "not_registered"
  | "not_available"
  | "own_content"
  | "already_reported"
  | "blocked"
  | "block_self"
  | "block_staff"
  | "already_blocked"
  | "not_blocked";

export type Ability = { ok: true } | { ok: false; reason: DenyReason };

const OK: Ability = { ok: true };
const deny = (reason: DenyReason): Ability => ({ ok: false, reason });

/**
 * `blocked` is governance-only blocking: the viewer can still sign in and
 * read, but participation abilities deny with "blocked".
 */
export type Viewer = {
  id: string;
  role: GovernanceRole;
  blocked?: boolean;
} | null;

export type ProcessForAbilities = ProcessSwitches & {
  proposalLimitPerUser: number | null;
  editWindowMinutes: number | null;
  supportLimitPerUser: number | null;
  supportThreshold: number | null;
  canAccumulateBeyondThreshold: boolean;
};

export type ProposalForAbilities = {
  authorId: string;
  publishedAt: Date | null;
  withdrawnAt: Date | null;
  hiddenAt: Date | null;
  state: ProposalState;
  supportsCount: number;
  isEmendation: boolean;
  isOfficial: boolean;
  meetingId: string | null;
};

export type CommentForAbilities = {
  authorId: string;
  depth: number;
  deletedAt: Date | null;
  hiddenAt: Date | null;
};

export type AmendmentForAbilities = {
  amenderId: string;
  state: AmendmentState;
  promotedProposalId: string | null;
  emendation: { hiddenAt: Date | null };
};

export type MeetingForAbilities = {
  publishedAt: Date | null;
  hiddenAt: Date | null;
  startsAt: Date;
  registrationsEnabled: boolean;
  capacity: number | null;
  registrationsCount: number;
};

/* ------------------------------------------------------------------ */
/* Shared guards                                                       */
/* ------------------------------------------------------------------ */

/**
 * Signed in and not a guest, ignoring `blocked`. Used by the actions a
 * blocked user may still take (delete own comment, cancel registration,
 * withdraw, unfollow).
 */
function signedInParticipant(viewer: Viewer): Ability {
  if (!viewer) return deny("sign_in");
  if (!canParticipate(viewer.role)) return deny("guest_account");
  return OK;
}

function participant(viewer: Viewer): Ability {
  const p = signedInParticipant(viewer);
  if (!p.ok) return p;
  if (viewer!.blocked) return deny("blocked");
  return OK;
}

function author(viewer: Viewer): Ability {
  const p = participant(viewer);
  if (!p.ok) return p;
  if (!canAuthorProposals(viewer!.role)) return deny("not_author_role");
  return OK;
}

/** Published, not withdrawn, not hidden. */
function live(proposal: ProposalForAbilities): Ability {
  if (!proposal.publishedAt) return deny("not_published");
  if (proposal.hiddenAt) return deny("hidden");
  if (proposal.withdrawnAt) return deny("withdrawn");
  return OK;
}

function first(...checks: Array<() => Ability>): Ability {
  for (const check of checks) {
    const result = check();
    if (!result.ok) return result;
  }
  return OK;
}

/* ------------------------------------------------------------------ */
/* Proposals                                                           */
/* ------------------------------------------------------------------ */

export function canCreateProposal(
  viewer: Viewer,
  process: ProcessForAbilities,
  { authoredCount }: { authoredCount: number },
): Ability {
  return first(
    () => author(viewer),
    () => (getEffectiveRules(process).createProposals ? OK : deny("phase")),
    () =>
      process.proposalLimitPerUser !== null &&
      authoredCount >= process.proposalLimitPerUser
        ? deny("proposal_limit_reached")
        : OK,
  );
}

export function canCreateOfficialProposal(
  viewer: Viewer,
  process: ProcessForAbilities,
): Ability {
  if (!viewer) return deny("sign_in");
  if (!isGovernanceAdmin(viewer.role)) return deny("not_admin");
  return getEffectiveRules(process).officialProposals ? OK : deny("phase");
}

export function canEditProposal(
  viewer: Viewer,
  process: ProcessForAbilities,
  proposal: ProposalForAbilities,
  now: Date,
): Ability {
  return first(
    () => participant(viewer),
    () => (viewer!.id === proposal.authorId ? OK : deny("not_owner")),
    () => live(proposal),
    () => (getEffectiveRules(process).authorEdit ? OK : deny("phase")),
    () =>
      proposal.state === "NOT_ANSWERED" ? OK : deny("already_answered"),
    () =>
      isWithinEditWindow(proposal.publishedAt!, process.editWindowMinutes, now)
        ? OK
        : deny("edit_window_expired"),
  );
}

export function canWithdraw(
  viewer: Viewer,
  process: ProcessForAbilities,
  proposal: ProposalForAbilities,
): Ability {
  return first(
    () => signedInParticipant(viewer),
    () => (viewer!.id === proposal.authorId ? OK : deny("not_owner")),
    () => (proposal.isEmendation ? deny("is_emendation") : OK),
    () => live(proposal),
    () => (getEffectiveRules(process).withdraw ? OK : deny("phase")),
    () => (proposal.supportsCount === 0 ? OK : deny("has_supports")),
  );
}

export function canSupport(
  viewer: Viewer,
  process: ProcessForAbilities,
  proposal: ProposalForAbilities,
  {
    supported,
    userSupportsInProcess,
  }: { supported: boolean; userSupportsInProcess: number },
): Ability {
  return first(
    () => participant(viewer),
    () => (proposal.isEmendation ? deny("is_emendation") : OK),
    () => live(proposal),
    () => (getEffectiveRules(process).supports ? OK : deny("phase")),
    () => (proposal.state === "REJECTED" ? deny("rejected") : OK),
    () => (supported ? deny("already_supported") : OK),
    () =>
      process.supportLimitPerUser !== null &&
      userSupportsInProcess >= process.supportLimitPerUser
        ? deny("support_limit_reached")
        : OK,
    () =>
      process.supportThreshold !== null &&
      !process.canAccumulateBeyondThreshold &&
      proposal.supportsCount >= process.supportThreshold
        ? deny("threshold_reached")
        : OK,
  );
}

export function canUnsupport(
  viewer: Viewer,
  process: ProcessForAbilities,
  { supported }: { supported: boolean },
): Ability {
  return first(
    () => participant(viewer),
    () => (getEffectiveRules(process).supports ? OK : deny("phase")),
    () => (supported ? OK : deny("not_supported")),
  );
}

/** Endorsing is a toggle; the same check gates endorse and un-endorse. */
export function canEndorse(
  viewer: Viewer,
  process: ProcessForAbilities,
  proposal: ProposalForAbilities,
): Ability {
  return first(
    () => participant(viewer),
    () => live(proposal),
    () => (getEffectiveRules(process).endorsements ? OK : deny("phase")),
  );
}

export function canFollow(viewer: Viewer): Ability {
  return participant(viewer);
}

/** Blocked users may still unfollow. */
export function canUnfollow(viewer: Viewer): Ability {
  return signedInParticipant(viewer);
}

/* ------------------------------------------------------------------ */
/* Valuation and answers                                               */
/* ------------------------------------------------------------------ */

export function canValuate(
  viewer: Viewer,
  process: ProcessForAbilities,
): Ability {
  if (!viewer) return deny("sign_in");
  if (!isGovernanceStaff(viewer.role)) return deny("not_staff");
  return getEffectiveRules(process).valuation ? OK : deny("phase");
}

export function canPublishAnswer(
  viewer: Viewer,
  process: ProcessForAbilities,
): Ability {
  if (!viewer) return deny("sign_in");
  if (!isGovernanceAdmin(viewer.role)) return deny("not_admin");
  return getEffectiveRules(process).publishAnswers ? OK : deny("phase");
}

/* ------------------------------------------------------------------ */
/* Comments                                                            */
/* ------------------------------------------------------------------ */

/**
 * `commentsOpen` is resolved by the caller: process rules for proposals, or
 * `meeting.commentsEnabled` (and process rules when the meeting has one).
 */
export type CommentContext = { commentsOpen: boolean };

export function canComment(viewer: Viewer, ctx: CommentContext): Ability {
  return first(
    () => participant(viewer),
    () => (ctx.commentsOpen ? OK : deny("phase")),
  );
}

export function canReply(
  viewer: Viewer,
  ctx: CommentContext,
  parent: CommentForAbilities,
): Ability {
  return first(
    () => canComment(viewer, ctx),
    () => (parent.deletedAt || parent.hiddenAt ? deny("comment_removed") : OK),
    () => (parent.depth < MAX_COMMENT_DEPTH ? OK : deny("max_depth")),
  );
}

export function canEditComment(
  viewer: Viewer,
  ctx: CommentContext,
  comment: CommentForAbilities,
): Ability {
  return first(
    () => participant(viewer),
    () => (viewer!.id === comment.authorId ? OK : deny("not_owner")),
    () =>
      comment.deletedAt || comment.hiddenAt ? deny("comment_removed") : OK,
    () => (ctx.commentsOpen ? OK : deny("phase")),
  );
}

/** Authors can always delete their own comment, even when comments are closed. */
export function canDeleteComment(
  viewer: Viewer,
  comment: CommentForAbilities,
): Ability {
  return first(
    () => signedInParticipant(viewer),
    () => (viewer!.id === comment.authorId ? OK : deny("not_owner")),
    () => (comment.deletedAt ? deny("comment_removed") : OK),
  );
}

/* ------------------------------------------------------------------ */
/* Amendments                                                          */
/* ------------------------------------------------------------------ */

export function canAmend(
  viewer: Viewer,
  process: ProcessForAbilities,
  amendable: ProposalForAbilities,
): Ability {
  return first(
    () => author(viewer),
    () => (amendable.isEmendation ? deny("is_emendation") : OK),
    () => live(amendable),
    () => (viewer!.id === amendable.authorId ? deny("own_proposal") : OK),
    () => (getEffectiveRules(process).createAmendments ? OK : deny("phase")),
    () =>
      amendable.state === "NOT_ANSWERED" ? OK : deny("already_answered"),
  );
}

/**
 * The amended proposal's author accepts or rejects. Official and
 * meeting-born proposals have no participant author, so ADMIN decides.
 * Both proposals must still be live: hidden text never gets copied over.
 */
export function canReactToAmendment(
  viewer: Viewer,
  process: ProcessForAbilities,
  amendable: ProposalForAbilities,
  amendment: AmendmentForAbilities,
): Ability {
  return first(
    () => participant(viewer),
    () => {
      const adminOwned = amendable.isOfficial || amendable.meetingId !== null;
      const owner = adminOwned
        ? isGovernanceAdmin(viewer!.role)
        : viewer!.id === amendable.authorId;
      return owner ? OK : deny("not_amendable_owner");
    },
    () => (amendment.emendation.hiddenAt ? deny("hidden") : OK),
    () => live(amendable),
    () => (getEffectiveRules(process).reactToAmendments ? OK : deny("phase")),
    () =>
      amendment.state === "EVALUATING" ? OK : deny("amendment_not_pending"),
  );
}

export function canPromoteAmendment(
  viewer: Viewer,
  process: ProcessForAbilities,
  amendment: AmendmentForAbilities,
): Ability {
  return first(
    () => author(viewer),
    () => (viewer!.id === amendment.amenderId ? OK : deny("not_owner")),
    () => (amendment.emendation.hiddenAt ? deny("hidden") : OK),
    () =>
      amendment.state === "REJECTED" ? OK : deny("amendment_not_rejected"),
    () => (amendment.promotedProposalId ? deny("already_promoted") : OK),
    () => (getEffectiveRules(process).promoteAmendments ? OK : deny("phase")),
  );
}

/** The amender may withdraw an amendment while it waits for a response. */
export function canWithdrawAmendment(
  viewer: Viewer,
  amendment: AmendmentForAbilities,
): Ability {
  return first(
    () => signedInParticipant(viewer),
    () => (viewer!.id === amendment.amenderId ? OK : deny("not_owner")),
    () =>
      amendment.state === "EVALUATING" ? OK : deny("amendment_not_pending"),
  );
}

/* ------------------------------------------------------------------ */
/* Meetings                                                            */
/* ------------------------------------------------------------------ */

function meetingAvailable(meeting: MeetingForAbilities): Ability {
  if (!meeting.publishedAt || meeting.hiddenAt) return deny("not_available");
  return OK;
}

export function canRegister(
  viewer: Viewer,
  meeting: MeetingForAbilities,
  { registered, now }: { registered: boolean; now: Date },
): Ability {
  return first(
    () => participant(viewer),
    () => meetingAvailable(meeting),
    () =>
      meeting.registrationsEnabled ? OK : deny("registrations_disabled"),
    () => (registered ? deny("already_registered") : OK),
    () =>
      meeting.startsAt.getTime() > now.getTime()
        ? OK
        : deny("registration_closed"),
    () =>
      meeting.capacity !== null &&
      meeting.registrationsCount >= meeting.capacity
        ? deny("meeting_full")
        : OK,
  );
}

export function canCancelRegistration(
  viewer: Viewer,
  meeting: MeetingForAbilities,
  { registered, now }: { registered: boolean; now: Date },
): Ability {
  return first(
    () => signedInParticipant(viewer),
    () => (registered ? OK : deny("not_registered")),
    () =>
      meeting.startsAt.getTime() > now.getTime()
        ? OK
        : deny("registration_closed"),
  );
}

/* ------------------------------------------------------------------ */
/* Moderation                                                          */
/* ------------------------------------------------------------------ */

/** `authorId` is null for content without a participant author (meetings). */
export function canReport(
  viewer: Viewer,
  target: { authorId: string | null },
  { alreadyReported }: { alreadyReported: boolean },
): Ability {
  return first(
    () => participant(viewer),
    () => (viewer!.id === target.authorId ? deny("own_content") : OK),
    () => (alreadyReported ? deny("already_reported") : OK),
  );
}

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

const DENY_MESSAGES: Record<DenyReason, string> = {
  sign_in: "Sign in to take part.",
  guest_account:
    "Guest accounts can read but not take part. Contact us to upgrade your account.",
  not_author_role: "Only cooperative members can create proposals and amendments.",
  not_staff: "Only staff can do this.",
  not_admin: "Only administrators can do this.",
  phase: "This is not available in the current phase.",
  proposal_limit_reached:
    "You have reached the proposal limit for this process.",
  not_owner: "Only the author can do this.",
  not_published: "This proposal has not been published yet.",
  withdrawn: "This proposal has been withdrawn.",
  hidden: "This content has been hidden by moderators.",
  edit_window_expired: "The time to edit this proposal has passed.",
  already_answered: "This proposal has already been answered.",
  has_supports: "Proposals with supports cannot be withdrawn.",
  is_emendation: "This is not available for amendments.",
  rejected: "Rejected proposals cannot be supported.",
  already_supported: "You already support this proposal.",
  not_supported: "You do not support this proposal.",
  support_limit_reached: "You have no supports left in this process.",
  threshold_reached: "This proposal has reached the support threshold.",
  own_proposal: "You cannot amend your own proposal. Edit it instead.",
  max_depth: "Replies cannot go any deeper. Reply to an earlier comment instead.",
  comment_removed: "This comment has been removed.",
  amendment_not_pending: "This amendment is no longer waiting for a response.",
  amendment_not_rejected: "Only rejected amendments can become proposals.",
  already_promoted: "This amendment has already become a proposal.",
  not_amendable_owner:
    "Only the author of the amended proposal can respond to amendments.",
  registrations_disabled: "This meeting does not take registrations.",
  registration_closed: "Registration for this meeting has closed.",
  meeting_full: "This meeting is full.",
  already_registered: "You are already registered.",
  not_registered: "You are not registered for this meeting.",
  not_available: "This meeting is not available.",
  own_content: "You cannot report your own content.",
  already_reported: "You already reported this.",
  blocked: BLOCKED_PARTICIPATION_MESSAGE,
  block_self: "You can't block yourself.",
  block_staff: "Staff members can't be blocked.",
  already_blocked: "This member is already blocked.",
  not_blocked: "This member isn't blocked.",
};

export function denyMessage(reason: DenyReason): string {
  return DENY_MESSAGES[reason];
}

/** Convenience for serializing abilities to the client. */
export function abilityMessage(ability: Ability): string | null {
  return ability.ok ? null : denyMessage(ability.reason);
}

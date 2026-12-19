import { TRPCError } from "@trpc/server";

import type { Viewer } from "~/lib/governance/abilities";
import type { CommentTargetKind } from "~/lib/governance/comment-rules";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { isGovernanceStaff } from "~/lib/governance/roles";
import type { CommentTargetInput } from "~/lib/validators/governance-comments";

import { assertProposalVisible, emendationOwnerInclude } from "./proposal-view";
import type { GovernanceDb } from "./types";

export type ResolvedCommentTarget = {
  kind: CommentTargetKind;
  proposalId: string | null;
  meetingId: string | null;
  processId: string | null;
  /** Participant author of the target; null for meetings and official proposals. */
  ownerId: string | null;
  commentsOpen: boolean;
};

export function commentTargetWhere(target: CommentTargetInput) {
  return "proposalId" in target
    ? { proposalId: target.proposalId }
    : { meetingId: target.meetingId };
}

export function targetFromComment(comment: {
  proposalId: string | null;
  meetingId: string | null;
}): CommentTargetInput {
  if (comment.proposalId) return { proposalId: comment.proposalId };
  if (comment.meetingId) return { meetingId: comment.meetingId };
  throw new TRPCError({ code: "NOT_FOUND", message: "Comment not found." });
}

const notFound = (what: string) =>
  new TRPCError({ code: "NOT_FOUND", message: `${what} not found.` });

/**
 * Loads a comment target, enforcing visibility, and resolves whether
 * comments are open on it. Proposals follow their process rules and must
 * be live; meetings need `commentsEnabled` and, when they belong to a
 * process, that process's rules.
 */
export async function loadCommentTarget(
  db: GovernanceDb,
  target: CommentTargetInput,
  viewer: Viewer,
): Promise<ResolvedCommentTarget> {
  const isStaff = !!viewer && isGovernanceStaff(viewer.role);

  if ("proposalId" in target) {
    const proposal = await db.governanceProposal.findUnique({
      where: { id: target.proposalId },
      include: { process: true, ...emendationOwnerInclude },
    });
    if (!proposal) throw notFound("Proposal");
    assertProposalVisible(viewer, proposal);
    if (!proposal.publishedAt) throw notFound("Proposal");

    const live = !proposal.hiddenAt && !proposal.withdrawnAt;
    return {
      kind: "proposal",
      proposalId: proposal.id,
      meetingId: null,
      processId: proposal.processId,
      ownerId:
        proposal.isOfficial || proposal.meetingId ? null : proposal.authorId,
      commentsOpen: live && getEffectiveRules(proposal.process).commentsOpen,
    };
  }

  const meeting = await db.governanceMeeting.findUnique({
    where: { id: target.meetingId },
    include: { process: true },
  });
  if (!meeting) throw notFound("Meeting");
  const visible =
    (meeting.publishedAt !== null && meeting.hiddenAt === null) || isStaff;
  const processVisible = meeting.process?.phase !== "DRAFT" || isStaff;
  if (!visible || !processVisible) throw notFound("Meeting");

  const processOpen = meeting.process
    ? getEffectiveRules(meeting.process).commentsOpen
    : true;
  return {
    kind: "meeting",
    proposalId: null,
    meetingId: meeting.id,
    processId: meeting.processId,
    ownerId: null,
    commentsOpen:
      meeting.commentsEnabled &&
      meeting.publishedAt !== null &&
      meeting.hiddenAt === null &&
      processOpen,
  };
}

/** Adjusts the stored `commentsCount` on the comment's target. */
export async function adjustCommentsCount(
  db: GovernanceDb,
  target: { proposalId: string | null; meetingId: string | null },
  delta: number,
): Promise<void> {
  if (delta === 0) return;
  const data = {
    commentsCount: delta > 0 ? { increment: delta } : { decrement: -delta },
  };
  if (target.proposalId) {
    await db.governanceProposal.update({
      where: { id: target.proposalId },
      data,
    });
  } else if (target.meetingId) {
    await db.governanceMeeting.update({
      where: { id: target.meetingId },
      data,
    });
  }
}

type CommentCountTarget = { proposalId: string | null; meetingId: string | null };

/**
 * Soft-deletes a comment and keeps the target's `commentsCount` right. A
 * comment counts while it is neither deleted nor hidden; each update states
 * the full condition so a concurrent hide or delete on the same row is
 * re-checked by Postgres after its lock, and the count moves at most once.
 * Returns false when the comment was already deleted.
 */
export async function markCommentDeleted(
  db: GovernanceDb,
  comment: { id: string } & CommentCountTarget,
  at: Date,
): Promise<boolean> {
  const counted = await db.governanceComment.updateMany({
    where: { id: comment.id, deletedAt: null, hiddenAt: null },
    data: { deletedAt: at },
  });
  if (counted.count > 0) {
    await adjustCommentsCount(db, comment, -1);
    return true;
  }
  const uncounted = await db.governanceComment.updateMany({
    where: { id: comment.id, deletedAt: null },
    data: { deletedAt: at },
  });
  return uncounted.count > 0;
}

/**
 * Hides (`hiddenAt` set) or restores (`null`) a comment, adjusting the
 * target's `commentsCount` only when the comment's visibility really
 * changes. Same race-safe pattern as `markCommentDeleted`.
 */
export async function setCommentHidden(
  db: GovernanceDb,
  comment: { id: string } & CommentCountTarget,
  hiddenAt: Date | null,
): Promise<boolean> {
  const hiding = hiddenAt !== null;
  const fromState = hiding ? { hiddenAt: null } : { hiddenAt: { not: null } };
  const counted = await db.governanceComment.updateMany({
    where: { id: comment.id, deletedAt: null, ...fromState },
    data: { hiddenAt },
  });
  if (counted.count > 0) {
    await adjustCommentsCount(db, comment, hiding ? -1 : 1);
    return true;
  }
  const uncounted = await db.governanceComment.updateMany({
    where: { id: comment.id, ...fromState },
    data: { hiddenAt },
  });
  return uncounted.count > 0;
}

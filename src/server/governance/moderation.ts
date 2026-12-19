import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { Viewer } from "~/lib/governance/abilities";
import type { ReportReason } from "~/lib/governance/constants";
import type { ModerationTargetKind } from "~/lib/governance/moderation";
import type { ModerationTargetInput } from "~/lib/validators/governance-moderation";
import { excerptForLog } from "~/lib/governance/activity-log";
import { afterReport, moderationTargetKind } from "~/lib/governance/moderation";
import { excerpt } from "~/lib/governance/plain-text";

import { logGovernanceAction } from "./activity-log";
import { isGovernanceBlocked } from "./blocking";
import {
  loadCommentTarget,
  setCommentHidden,
  targetFromComment,
} from "./comment-target";
import { publicMeetingWhere } from "./meetings";
import { assertProposalVisible, emendationOwnerInclude } from "./proposal-view";

export type ReportTarget = {
  kind: ModerationTargetKind;
  id: string;
  /** Who wrote the content; for meetings, the admin who created it. */
  authorId: string | null;
};

/** What a CONTENT_HIDDEN notification needs about the hidden content. */
export type HiddenContent = {
  kind: ModerationTargetKind;
  targetId: string;
  authorId: string | null;
  title: string;
  url: string;
};

const notFound = (what: string) =>
  new TRPCError({ code: "NOT_FOUND", message: `${what} not found.` });

export const alreadyReportedError = () =>
  new TRPCError({ code: "CONFLICT", message: "You already reported this." });

type ModerationKey =
  | { proposalId: string }
  | { commentId: string }
  | { meetingId: string };

export function moderationWhere(
  target: Pick<ReportTarget, "kind" | "id">,
): ModerationKey {
  switch (target.kind) {
    case "proposal":
      return { proposalId: target.id };
    case "comment":
      return { commentId: target.id };
    case "meeting":
      return { meetingId: target.id };
  }
}

/**
 * Resolves a report target the viewer is allowed to see. Removed comments
 * and unpublished content cannot be reported.
 */
export async function loadReportTarget(
  db: GovernanceDb,
  target: ModerationTargetInput,
  viewer: Viewer,
): Promise<ReportTarget> {
  if ("proposalId" in target) {
    const proposal = await db.governanceProposal.findUnique({
      where: { id: target.proposalId },
      include: {
        process: { select: { phase: true, amendmentsVisibility: true } },
        ...emendationOwnerInclude,
      },
    });
    if (!proposal?.publishedAt) throw notFound("Proposal");
    assertProposalVisible(viewer, proposal);
    return { kind: "proposal", id: proposal.id, authorId: proposal.authorId };
  }

  if ("commentId" in target) {
    const comment = await db.governanceComment.findUnique({
      where: { id: target.commentId },
      select: {
        id: true,
        authorId: true,
        proposalId: true,
        meetingId: true,
        deletedAt: true,
        hiddenAt: true,
      },
    });
    if (!comment || comment.deletedAt || comment.hiddenAt) {
      throw notFound("Comment");
    }
    await loadCommentTarget(db, targetFromComment(comment), viewer);
    return { kind: "comment", id: comment.id, authorId: comment.authorId };
  }

  const meeting = await db.governanceMeeting.findFirst({
    where: { id: target.meetingId, ...publicMeetingWhere(viewer) },
    select: { id: true, createdById: true },
  });
  if (!meeting) throw notFound("Meeting");
  return { kind: "meeting", id: meeting.id, authorId: meeting.createdById };
}

export async function hasReported(
  db: GovernanceDb,
  target: Pick<ReportTarget, "kind" | "id">,
  reporterId: string,
): Promise<boolean> {
  const report = await db.governanceReport.findFirst({
    where: { reporterId, moderation: moderationWhere(target) },
    select: { id: true },
  });
  return report !== null;
}

const moderationTargetSelect = {
  id: true,
  proposalId: true,
  commentId: true,
  meetingId: true,
} satisfies Prisma.GovernanceModerationSelect;

type ModerationTargetRow = Prisma.GovernanceModerationGetPayload<{
  select: typeof moderationTargetSelect;
}>;

function requireKind(moderation: ModerationTargetRow): ModerationTargetKind {
  const kind = moderationTargetKind(moderation);
  if (!kind) throw notFound("Reported content");
  return kind;
}

async function describeHidden(
  db: GovernanceDb,
  moderation: ModerationTargetRow,
): Promise<HiddenContent> {
  const kind = requireKind(moderation);

  if (kind === "proposal") {
    const proposal = await db.governanceProposal.findUniqueOrThrow({
      where: { id: moderation.proposalId! },
      select: { id: true, authorId: true, title: true },
    });
    return {
      kind,
      targetId: proposal.id,
      authorId: proposal.authorId,
      title: proposal.title,
      url: `/governance/proposals/${proposal.id}`,
    };
  }

  if (kind === "meeting") {
    const meeting = await db.governanceMeeting.findUniqueOrThrow({
      where: { id: moderation.meetingId! },
      select: { id: true, createdById: true, title: true },
    });
    return {
      kind,
      targetId: meeting.id,
      authorId: meeting.createdById,
      title: meeting.title,
      url: `/governance/meetings/${meeting.id}`,
    };
  }

  const comment = await db.governanceComment.findUniqueOrThrow({
    where: { id: moderation.commentId! },
    select: {
      id: true,
      authorId: true,
      body: true,
      proposalId: true,
      meetingId: true,
    },
  });
  return {
    kind,
    targetId: comment.id,
    authorId: comment.authorId,
    title: excerpt(comment.body, 80),
    url: comment.proposalId
      ? `/governance/proposals/${comment.proposalId}`
      : `/governance/meetings/${comment.meetingId}`,
  };
}

/**
 * Sets or clears `hiddenAt` on the reported content. Hidden comments drop
 * out of their target's stored `commentsCount`, unless already deleted.
 *
 * Clearing never reveals a proposal or comment whose author is blocked
 * (`shouldBeHidden`): the moderation row records the unhide, the content
 * stays hidden until the author is unblocked. Returns whether the content
 * was kept hidden for that reason. Meetings are staff-authored.
 */
async function setTargetHidden(
  db: GovernanceDb,
  moderation: ModerationTargetRow,
  hiddenAt: Date | null,
): Promise<{ keptHiddenForBlock: boolean }> {
  const kind = requireKind(moderation);
  const restoring = hiddenAt === null;

  if (kind === "proposal") {
    if (restoring) {
      const proposal = await db.governanceProposal.findUniqueOrThrow({
        where: { id: moderation.proposalId! },
        select: { authorId: true },
      });
      if (await isGovernanceBlocked(db, proposal.authorId)) {
        return { keptHiddenForBlock: true };
      }
    }
    await db.governanceProposal.update({
      where: { id: moderation.proposalId! },
      data: { hiddenAt },
    });
    return { keptHiddenForBlock: false };
  }
  if (kind === "meeting") {
    await db.governanceMeeting.update({
      where: { id: moderation.meetingId! },
      data: { hiddenAt },
    });
    return { keptHiddenForBlock: false };
  }

  const comment = await db.governanceComment.findUniqueOrThrow({
    where: { id: moderation.commentId! },
    select: { id: true, authorId: true, proposalId: true, meetingId: true },
  });
  if (restoring && (await isGovernanceBlocked(db, comment.authorId))) {
    return { keptHiddenForBlock: true };
  }
  await setCommentHidden(db, comment, hiddenAt);
  return { keptHiddenForBlock: false };
}

export type ModerationActor = { id: string | null; role?: string | null };

/** Snapshot for the activity log: what was moderated, never the full body. */
async function logModeration(
  db: GovernanceDb,
  moderationId: string,
  action:
    | "moderation.hide"
    | "moderation.auto_hide"
    | "moderation.unhide"
    | "moderation.dismiss",
  actor: ModerationActor,
): Promise<void> {
  const moderation = await db.governanceModeration.findUniqueOrThrow({
    where: { id: moderationId },
    select: { ...moderationTargetSelect, reportsCount: true },
  });
  const kind = requireKind(moderation);
  let excerptText: string;
  let processId: string | null;
  if (kind === "proposal") {
    const row = await db.governanceProposal.findUniqueOrThrow({
      where: { id: moderation.proposalId! },
      select: { title: true, processId: true },
    });
    excerptText = row.title;
    processId = row.processId;
  } else if (kind === "meeting") {
    const row = await db.governanceMeeting.findUniqueOrThrow({
      where: { id: moderation.meetingId! },
      select: { title: true, processId: true },
    });
    excerptText = row.title;
    processId = row.processId;
  } else {
    const row = await db.governanceComment.findUniqueOrThrow({
      where: { id: moderation.commentId! },
      select: {
        body: true,
        proposal: { select: { processId: true } },
        meeting: { select: { processId: true } },
      },
    });
    excerptText = row.body;
    processId = row.proposal?.processId ?? row.meeting?.processId ?? null;
  }
  const targetId =
    moderation.proposalId ?? moderation.commentId ?? moderation.meetingId!;
  await logGovernanceAction(db, {
    actorId: actor.id,
    actorRole: actor.role ?? null,
    action,
    target: { type: kind, id: targetId },
    processId,
    data: {
      contentKind: kind,
      excerpt: excerptForLog(excerptText, 120),
      reportsCount: moderation.reportsCount,
    },
  });
}

export type HideResult = HiddenContent & {
  moderationId: string;
  newlyHidden: boolean;
};

/**
 * Hides reported content. `hiddenById` is null for threshold auto-hides.
 * Safe to call twice: only the first call reports `newlyHidden`.
 */
export async function hideModeration(
  db: GovernanceDb,
  moderationId: string,
  hiddenById: string | null,
  actorRole?: string | null,
): Promise<HideResult> {
  const now = new Date();
  const { count } = await db.governanceModeration.updateMany({
    where: { id: moderationId, hiddenAt: null },
    data: { hiddenAt: now, hiddenById },
  });
  const moderation = await db.governanceModeration.findUnique({
    where: { id: moderationId },
    select: moderationTargetSelect,
  });
  if (!moderation) throw notFound("Report");
  if (count > 0) {
    await setTargetHidden(db, moderation, now);
    await logModeration(
      db,
      moderationId,
      hiddenById ? "moderation.hide" : "moderation.auto_hide",
      { id: hiddenById, role: hiddenById ? actorRole : null },
    );
  }
  return {
    moderationId,
    newlyHidden: count > 0,
    ...(await describeHidden(db, moderation)),
  };
}

/**
 * Restores hidden content. Unhiding counts as a review, so later reports
 * do not auto-hide it again; staff can still hide it by hand.
 */
export async function unhideModeration(
  db: GovernanceDb,
  moderationId: string,
  actor: ModerationActor,
): Promise<{
  moderationId: string;
  changed: boolean;
  /** The moderation hide was lifted but the author is blocked. */
  keptHiddenForBlock: boolean;
}> {
  const now = new Date();
  const { count } = await db.governanceModeration.updateMany({
    where: { id: moderationId, hiddenAt: { not: null } },
    data: {
      hiddenAt: null,
      hiddenById: null,
      unhiddenAt: now,
      dismissedAt: now,
    },
  });
  let keptHiddenForBlock = false;
  if (count > 0) {
    const moderation = await db.governanceModeration.findUniqueOrThrow({
      where: { id: moderationId },
      select: moderationTargetSelect,
    });
    ({ keptHiddenForBlock } = await setTargetHidden(db, moderation, null));
    await logModeration(db, moderationId, "moderation.unhide", actor);
  }
  return { moderationId, changed: count > 0, keptHiddenForBlock };
}

/** Keeps the content visible and stops later reports from auto-hiding it. */
export async function dismissModeration(
  db: GovernanceDb,
  moderationId: string,
  actor: ModerationActor,
): Promise<{ moderationId: string; changed: boolean }> {
  const { count } = await db.governanceModeration.updateMany({
    where: { id: moderationId, hiddenAt: null, dismissedAt: null },
    data: { dismissedAt: new Date() },
  });
  if (count > 0)
    await logModeration(db, moderationId, "moderation.dismiss", actor);
  return { moderationId, changed: count > 0 };
}

export type ReportResult = {
  moderationId: string;
  reportsCount: number;
  target: { kind: ModerationTargetKind; id: string };
  /** Set when this report crossed the auto-hide threshold. */
  hidden: HideResult | null;
};

/**
 * Files a report inside the caller's transaction. A second report by the
 * same person throws CONFLICT; a concurrent duplicate surfaces as P2002,
 * which the caller maps to the same message.
 */
export async function reportContent(
  tx: Prisma.TransactionClient,
  input: {
    target: ReportTarget;
    reporterId: string;
    reason: ReportReason;
    details?: string;
  },
): Promise<ReportResult> {
  const key = moderationWhere(input.target);
  const moderation = await tx.governanceModeration.upsert({
    where: key,
    create: key,
    update: {},
    select: { id: true },
  });

  if (await hasReported(tx, input.target, input.reporterId)) {
    throw alreadyReportedError();
  }

  await tx.governanceReport.create({
    data: {
      moderationId: moderation.id,
      reporterId: input.reporterId,
      reason: input.reason,
      details: input.details ?? null,
    },
  });

  const updated = await tx.governanceModeration.update({
    where: { id: moderation.id },
    data: { reportsCount: { increment: 1 } },
    select: { reportsCount: true, hiddenAt: true, dismissedAt: true },
  });

  const hidden = afterReport(updated).hide
    ? await hideModeration(tx, moderation.id, null)
    : null;

  return {
    moderationId: moderation.id,
    reportsCount: updated.reportsCount,
    target: { kind: input.target.kind, id: input.target.id },
    hidden: hidden?.newlyHidden ? hidden : null,
  };
}

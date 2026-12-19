import type { HideResult } from "./moderation";
import type { GovernanceDb } from "./types";
import type {
  GovernancePhase,
  ProposalState,
} from "~/lib/governance/constants";
import { commentRecipients } from "~/lib/governance/notifications/recipients";
import { excerpt } from "~/lib/governance/plain-text";
import { formatReference } from "~/lib/governance/reference";

import { adminIds, followerIds, notify } from "./notify";

/**
 * One function per governance event. Each takes the transaction that made
 * the change and returns the notification ids that need an email, for
 * `sendQueuedEmails` after commit.
 */

const proposalUrl = (id: string) => `/governance/proposals/${id}`;
const meetingUrl = (id: string) => `/governance/meetings/${id}`;

async function loadProposalSummary(db: GovernanceDb, proposalId: string) {
  const proposal = await db.governanceProposal.findUniqueOrThrow({
    where: { id: proposalId },
    select: {
      id: true,
      title: true,
      number: true,
      authorId: true,
      processId: true,
      isEmendation: true,
      hiddenAt: true,
      process: {
        select: {
          title: true,
          referencePrefix: true,
          amendmentsVisibility: true,
        },
      },
    },
  });
  const reference =
    proposal.number != null
      ? formatReference(proposal.process.referencePrefix, proposal.number)
      : "";
  return { ...proposal, reference };
}

export async function notifyProposalPublished(
  db: GovernanceDb,
  input: { proposalId: string; actorId: string },
): Promise<string[]> {
  const proposal = await loadProposalSummary(db, input.proposalId);
  if (proposal.isEmendation) return [];
  return notify(db, {
    kind: "PROPOSAL_PUBLISHED_IN_PROCESS",
    actorId: input.actorId,
    recipients: await followerIds(db, { processId: proposal.processId }),
    data: {
      proposalTitle: proposal.title,
      reference: proposal.reference,
      processTitle: proposal.process.title,
    },
    url: proposalUrl(proposal.id),
    links: { processId: proposal.processId, proposalId: proposal.id },
  });
}

export async function notifyProposalStateChanged(
  db: GovernanceDb,
  input: { proposalId: string; actorId: string; state: ProposalState },
): Promise<string[]> {
  const proposal = await loadProposalSummary(db, input.proposalId);
  if (proposal.hiddenAt) return [];
  return notify(db, {
    kind: "PROPOSAL_STATE_CHANGED",
    actorId: input.actorId,
    recipients: [
      proposal.authorId,
      ...(await followerIds(db, { proposalId: proposal.id })),
    ],
    data: {
      proposalTitle: proposal.title,
      reference: proposal.reference,
      state: input.state,
    },
    url: proposalUrl(proposal.id),
    links: { processId: proposal.processId, proposalId: proposal.id },
  });
}

export async function notifyProposalEndorsed(
  db: GovernanceDb,
  input: { proposalId: string; actorId: string },
): Promise<string[]> {
  const proposal = await loadProposalSummary(db, input.proposalId);
  const alreadyNotified = await db.governanceNotification.findFirst({
    where: {
      kind: "PROPOSAL_ENDORSED",
      userId: proposal.authorId,
      actorId: input.actorId,
      proposalId: proposal.id,
    },
    select: { id: true },
  });
  if (alreadyNotified) return [];
  return notify(db, {
    kind: "PROPOSAL_ENDORSED",
    actorId: input.actorId,
    recipients: [proposal.authorId],
    data: { proposalTitle: proposal.title, reference: proposal.reference },
    url: proposalUrl(proposal.id),
    links: { processId: proposal.processId, proposalId: proposal.id },
  });
}

export async function notifyValuatorAssigned(
  db: GovernanceDb,
  input: { proposalId: string; valuatorId: string; actorId: string },
): Promise<string[]> {
  const proposal = await loadProposalSummary(db, input.proposalId);
  return notify(db, {
    kind: "VALUATOR_ASSIGNED",
    actorId: input.actorId,
    recipients: [input.valuatorId],
    data: { proposalTitle: proposal.title, reference: proposal.reference },
    url: `/admin/governance/proposals/${proposal.id}`,
    links: { processId: proposal.processId, proposalId: proposal.id },
  });
}

export async function notifyCommentCreated(
  db: GovernanceDb,
  input: { commentId: string; actorId: string; mentionedIds?: string[] },
): Promise<string[]> {
  const comment = await db.governanceComment.findUniqueOrThrow({
    where: { id: input.commentId },
    select: {
      id: true,
      body: true,
      proposalId: true,
      meetingId: true,
      parent: { select: { authorId: true } },
      proposal: { select: { title: true, processId: true } },
      meeting: { select: { title: true, processId: true } },
    },
  });

  const target = comment.proposalId
    ? { proposalId: comment.proposalId }
    : comment.meetingId
      ? { meetingId: comment.meetingId }
      : null;
  if (!target) return [];

  const { reply, mention, created } = commentRecipients({
    actorId: input.actorId,
    followerIds: await followerIds(db, target),
    parentAuthorId: comment.parent?.authorId,
    mentionedIds: input.mentionedIds,
  });

  const data = {
    targetTitle: comment.proposal?.title ?? comment.meeting?.title ?? "",
    excerpt: excerpt(comment.body, 160),
    commentId: comment.id,
  };
  const url = comment.proposalId
    ? proposalUrl(comment.proposalId)
    : meetingUrl(comment.meetingId!);
  const links = {
    processId: comment.proposal?.processId ?? comment.meeting?.processId,
    proposalId: comment.proposalId,
    meetingId: comment.meetingId,
  };

  const replyIds = await notify(db, {
    kind: "COMMENT_REPLY",
    actorId: input.actorId,
    recipients: reply,
    data,
    url,
    links,
  });
  const mentionIds = await notify(db, {
    kind: "COMMENT_MENTION",
    actorId: input.actorId,
    recipients: mention,
    data,
    url,
    links,
  });
  const createdIds = await notify(db, {
    kind: "COMMENT_CREATED",
    actorId: input.actorId,
    recipients: created,
    data,
    url,
    links,
  });
  return [...replyIds, ...mentionIds, ...createdIds];
}

async function loadAmendment(db: GovernanceDb, amendmentId: string) {
  const amendment = await db.governanceAmendment.findUniqueOrThrow({
    where: { id: amendmentId },
    select: {
      amenderId: true,
      emendationId: true,
      amendableId: true,
    },
  });
  const [amendable, emendation] = await Promise.all([
    loadProposalSummary(db, amendment.amendableId),
    loadProposalSummary(db, amendment.emendationId),
  ]);
  return { ...amendment, amendable, emendation };
}

export async function notifyAmendmentCreated(
  db: GovernanceDb,
  input: { amendmentId: string; actorId: string; adminOwned: boolean },
): Promise<string[]> {
  const { amendable, emendation } = await loadAmendment(db, input.amendmentId);
  const owners = input.adminOwned ? await adminIds(db) : [amendable.authorId];
  const restricted = amendable.process.amendmentsVisibility === "PARTICIPANTS";
  return notify(db, {
    kind: "AMENDMENT_CREATED",
    actorId: input.actorId,
    recipients: restricted
      ? owners
      : [...owners, ...(await followerIds(db, { proposalId: amendable.id }))],
    data: {
      proposalTitle: amendable.title,
      reference: amendable.reference,
      emendationReference: emendation.reference,
    },
    url: proposalUrl(emendation.id),
    links: { processId: amendable.processId, proposalId: amendable.id },
  });
}

export async function notifyAmendmentReacted(
  db: GovernanceDb,
  input: { amendmentId: string; actorId: string; accepted: boolean },
): Promise<string[]> {
  const { amenderId, amendable, emendation } = await loadAmendment(
    db,
    input.amendmentId,
  );
  return notify(db, {
    kind: input.accepted ? "AMENDMENT_ACCEPTED" : "AMENDMENT_REJECTED",
    actorId: input.actorId,
    recipients: [amenderId],
    data: {
      proposalTitle: amendable.title,
      emendationReference: emendation.reference,
    },
    url: proposalUrl(input.accepted ? amendable.id : emendation.id),
    links: { processId: amendable.processId, proposalId: emendation.id },
  });
}

/** Sent to the registrant themselves, so there is no actor to exclude. */
export async function notifyMeetingRegistration(
  db: GovernanceDb,
  input: { meetingId: string; userId: string; code: string },
): Promise<string[]> {
  const meeting = await db.governanceMeeting.findUniqueOrThrow({
    where: { id: input.meetingId },
    select: { id: true, title: true, startsAt: true, processId: true },
  });
  return notify(db, {
    kind: "MEETING_REGISTRATION_CONFIRMED",
    recipients: [input.userId],
    data: {
      meetingTitle: meeting.title,
      startsAt: meeting.startsAt.toISOString(),
      code: input.code,
    },
    url: meetingUrl(meeting.id),
    links: { processId: meeting.processId, meetingId: meeting.id },
  });
}

export async function notifyMeetingReminder(
  db: GovernanceDb,
  input: { meetingId: string; userId: string },
): Promise<string[]> {
  const meeting = await db.governanceMeeting.findUniqueOrThrow({
    where: { id: input.meetingId },
    select: { id: true, title: true, startsAt: true, processId: true },
  });
  return notify(db, {
    kind: "MEETING_REMINDER",
    recipients: [input.userId],
    data: {
      meetingTitle: meeting.title,
      startsAt: meeting.startsAt.toISOString(),
    },
    url: meetingUrl(meeting.id),
    links: { processId: meeting.processId, meetingId: meeting.id },
  });
}

export async function notifyMeetingClosed(
  db: GovernanceDb,
  input: { meetingId: string; actorId: string },
): Promise<string[]> {
  const meeting = await db.governanceMeeting.findUniqueOrThrow({
    where: { id: input.meetingId },
    select: {
      id: true,
      title: true,
      processId: true,
      publishedAt: true,
      hiddenAt: true,
      process: { select: { phase: true } },
    },
  });
  if (
    !meeting.publishedAt ||
    meeting.hiddenAt ||
    meeting.process?.phase === "DRAFT"
  ) {
    return [];
  }
  return notify(db, {
    kind: "MEETING_CLOSED",
    actorId: input.actorId,
    recipients: await followerIds(db, { meetingId: meeting.id }),
    data: { meetingTitle: meeting.title },
    url: meetingUrl(meeting.id),
    links: { processId: meeting.processId, meetingId: meeting.id },
  });
}

export async function notifyPhaseChanged(
  db: GovernanceDb,
  input: { processId: string; actorId: string; phase: GovernancePhase },
): Promise<string[]> {
  const process = await db.governanceProcess.findUniqueOrThrow({
    where: { id: input.processId },
    select: { id: true, slug: true, title: true },
  });
  return notify(db, {
    kind: "PROCESS_PHASE_CHANGED",
    actorId: input.actorId,
    recipients: await followerIds(db, { processId: process.id }),
    data: { processTitle: process.title, phase: input.phase },
    url: `/governance/processes/${process.slug}`,
    links: { processId: process.id },
  });
}

/**
 * Tells the author their content was hidden. Never names who reported or
 * hid it (no actor is stored), and links to the contact page since the
 * content now 404s. Staff hiding their own content are not notified.
 */
export async function notifyContentHidden(
  db: GovernanceDb,
  hidden: HideResult | null,
  hiddenById: string | null = null,
): Promise<string[]> {
  if (!hidden?.newlyHidden || !hidden.authorId) return [];
  if (hidden.authorId === hiddenById) return [];
  return notify(db, {
    kind: "CONTENT_HIDDEN",
    recipients: [hidden.authorId],
    data: { contentKind: hidden.kind, title: hidden.title },
    url: "/contact",
  });
}

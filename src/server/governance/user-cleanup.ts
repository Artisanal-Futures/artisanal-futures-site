import type { Prisma } from "generated/prisma";

type Tx = Prisma.TransactionClient;

export type GovernanceCleanupSummary = {
  proposalsReassigned: number;
  draftsDeleted: number;
  commentsReassigned: number;
  amendmentsReassigned: number;
  evaluationNotesReassigned: number;
  versionsReassigned: number;
  supportsDeleted: number;
  endorsementsDeleted: number;
  commentVotesDeleted: number;
  registrationsDeleted: number;
  reportsDeleted: number;
};

/**
 * Runs inside the account-deletion transaction, before the user row is
 * deleted. Published content moves to the sentinel so threads and results
 * survive; unpublished drafts are deleted. The user's own supports,
 * endorsements, votes, registrations and reports are removed here (instead of
 * by cascade) so the stored counters can be recalculated afterwards.
 *
 * A governance block cascades away with the user row; content it hid moves
 * to the sentinel with `hiddenAt` still set and stays hidden.
 */
export async function reassignGovernanceContent(
  tx: Tx,
  userId: string,
  sentinelId: string,
): Promise<GovernanceCleanupSummary> {
  const drafts = await tx.governanceProposal.deleteMany({
    where: { authorId: userId, publishedAt: null },
  });

  const proposals = await tx.governanceProposal.updateMany({
    where: { authorId: userId },
    data: { authorId: sentinelId },
  });
  const comments = await tx.governanceComment.updateMany({
    where: { authorId: userId },
    data: { authorId: sentinelId },
  });
  const amendments = await tx.governanceAmendment.updateMany({
    where: { amenderId: userId },
    data: { amenderId: sentinelId },
  });
  const notes = await tx.governanceEvaluationNote.updateMany({
    where: { authorId: userId },
    data: { authorId: sentinelId },
  });
  // Text authorship moves; actorId stays as the audit record.
  const versions = await tx.governanceProposalVersion.updateMany({
    where: { authorId: userId },
    data: { authorId: sentinelId },
  });

  const [supports, endorsements, votes, registrations, reports] =
    await Promise.all([
      tx.governanceProposalSupport.findMany({
        where: { userId },
        select: { proposalId: true },
      }),
      tx.governanceProposalEndorsement.findMany({
        where: { userId },
        select: { proposalId: true },
      }),
      tx.governanceCommentVote.findMany({
        where: { userId },
        select: { commentId: true },
      }),
      tx.governanceMeetingRegistration.findMany({
        where: { userId },
        select: { meetingId: true },
      }),
      tx.governanceReport.findMany({
        where: { reporterId: userId },
        select: { moderationId: true },
      }),
    ]);

  await tx.governanceProposalSupport.deleteMany({ where: { userId } });
  await tx.governanceProposalEndorsement.deleteMany({ where: { userId } });
  await tx.governanceCommentVote.deleteMany({ where: { userId } });
  await tx.governanceMeetingRegistration.deleteMany({ where: { userId } });
  await tx.governanceReport.deleteMany({ where: { reporterId: userId } });

  await recountAfterUserDeletion(tx, {
    supportedProposalIds: supports.map((s) => s.proposalId),
    endorsedProposalIds: endorsements.map((e) => e.proposalId),
    votedCommentIds: votes.map((v) => v.commentId),
    registeredMeetingIds: registrations.map((r) => r.meetingId),
    reportedModerationIds: reports.map((r) => r.moderationId),
  });

  return {
    proposalsReassigned: proposals.count,
    draftsDeleted: drafts.count,
    commentsReassigned: comments.count,
    amendmentsReassigned: amendments.count,
    evaluationNotesReassigned: notes.count,
    versionsReassigned: versions.count,
    supportsDeleted: supports.length,
    endorsementsDeleted: endorsements.length,
    commentVotesDeleted: votes.length,
    registrationsDeleted: registrations.length,
    reportsDeleted: reports.length,
  };
}

const unique = (ids: string[]) => [...new Set(ids)];

export async function recountAfterUserDeletion(
  tx: Tx,
  affected: {
    supportedProposalIds: string[];
    endorsedProposalIds: string[];
    votedCommentIds: string[];
    registeredMeetingIds: string[];
    reportedModerationIds: string[];
  },
): Promise<void> {
  for (const id of unique(affected.supportedProposalIds)) {
    const count = await tx.governanceProposalSupport.count({
      where: { proposalId: id },
    });
    await tx.governanceProposal.update({
      where: { id },
      data: { supportsCount: count },
    });
  }

  for (const id of unique(affected.endorsedProposalIds)) {
    const count = await tx.governanceProposalEndorsement.count({
      where: { proposalId: id },
    });
    await tx.governanceProposal.update({
      where: { id },
      data: { endorsementsCount: count },
    });
  }

  for (const id of unique(affected.votedCommentIds)) {
    const [upVotes, downVotes] = await Promise.all([
      tx.governanceCommentVote.count({ where: { commentId: id, type: "UP" } }),
      tx.governanceCommentVote.count({
        where: { commentId: id, type: "DOWN" },
      }),
    ]);
    await tx.governanceComment.update({
      where: { id },
      data: { upVotes, downVotes },
    });
  }

  for (const id of unique(affected.registeredMeetingIds)) {
    const count = await tx.governanceMeetingRegistration.count({
      where: { meetingId: id },
    });
    await tx.governanceMeeting.update({
      where: { id },
      data: { registrationsCount: count },
    });
  }

  for (const id of unique(affected.reportedModerationIds)) {
    const count = await tx.governanceReport.count({
      where: { moderationId: id },
    });
    await tx.governanceModeration.update({
      where: { id },
      data: { reportsCount: count },
    });
  }
}

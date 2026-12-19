import type { GovernanceDb } from "./types";
import { notificationCommentId } from "~/lib/governance/notifications/copy";

type RedactableRow = {
  id: string;
  data: unknown;
  proposalId: string | null;
  meetingId: string | null;
};

/**
 * Ids of notifications whose proposal, meeting or comment has been hidden or
 * removed since they were written. Their stored text must not be shown or
 * emailed any more.
 */
export async function findRedactedNotificationIds(
  db: GovernanceDb,
  rows: readonly RedactableRow[],
): Promise<Set<string>> {
  const proposalIds = unique(rows.map((row) => row.proposalId));
  const meetingIds = unique(rows.map((row) => row.meetingId));
  const commentIds = unique(rows.map((row) => notificationCommentId(row.data)));

  const [proposals, meetings, comments] = await Promise.all([
    proposalIds.length
      ? db.governanceProposal.findMany({
          where: { id: { in: proposalIds }, hiddenAt: { not: null } },
          select: { id: true },
        })
      : [],
    meetingIds.length
      ? db.governanceMeeting.findMany({
          where: { id: { in: meetingIds }, hiddenAt: { not: null } },
          select: { id: true },
        })
      : [],
    commentIds.length
      ? db.governanceComment.findMany({
          where: {
            id: { in: commentIds },
            OR: [{ hiddenAt: { not: null } }, { deletedAt: { not: null } }],
          },
          select: { id: true },
        })
      : [],
  ]);

  const hiddenProposals = new Set(proposals.map((p) => p.id));
  const hiddenMeetings = new Set(meetings.map((m) => m.id));
  const removedComments = new Set(comments.map((c) => c.id));

  const redacted = new Set<string>();
  for (const row of rows) {
    const commentId = notificationCommentId(row.data);
    if (
      (row.proposalId && hiddenProposals.has(row.proposalId)) ||
      (row.meetingId && hiddenMeetings.has(row.meetingId)) ||
      (commentId && removedComments.has(commentId))
    ) {
      redacted.add(row.id);
    }
  }
  return redacted;
}

function unique(values: ReadonlyArray<string | null>): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

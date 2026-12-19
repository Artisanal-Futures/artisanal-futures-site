import type { GovernanceDb } from "./types";
import type { GovernanceRole } from "~/lib/governance/constants";
import type { CommentTargetInput } from "~/lib/validators/governance-comments";
import {
  extractMentionHandles,
  resolveMentions,
} from "~/lib/governance/mentions";
import { excerpt } from "~/lib/governance/plain-text";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";

import { loadCommentTarget } from "./comment-target";
import { notify } from "./notify";

export type MentionedUser = { userId: string; handle: string };

/**
 * Users a comment body mentions who may actually be notified: a unique
 * username match, not a GUEST, not the deleted-user sentinel, not blocked,
 * and able to see the comment's target. Ambiguity is judged before the
 * other filters so a shared username never resolves to one of its holders.
 */
export async function resolveMentionedUsers(
  db: GovernanceDb,
  input: { body: string; target: CommentTargetInput },
): Promise<MentionedUser[]> {
  const handles = extractMentionHandles(input.body);
  if (handles.length === 0) return [];

  const users = await db.user.findMany({
    where: {
      OR: handles.map((handle) => ({
        username: { equals: handle, mode: "insensitive" as const },
      })),
    },
    select: { id: true, username: true, role: true, email: true },
  });
  const resolved = resolveMentions(handles, users);
  if (resolved.length === 0) return [];

  const byId = new Map(users.map((user) => [user.id, user]));
  const candidates = resolved.filter((mention) => {
    const user = byId.get(mention.userId);
    return !!user && user.role !== "GUEST" && user.email !== DELETED_USER_EMAIL;
  });
  if (candidates.length === 0) return [];

  const blocked = new Set(
    (
      await db.governanceUserBlock.findMany({
        where: { userId: { in: candidates.map((m) => m.userId) } },
        select: { userId: true },
      })
    ).map((row) => row.userId),
  );

  const mentionable: MentionedUser[] = [];
  for (const mention of candidates) {
    if (blocked.has(mention.userId)) continue;
    const role = byId.get(mention.userId)!.role as GovernanceRole;
    try {
      await loadCommentTarget(db, input.target, { id: mention.userId, role });
    } catch {
      continue;
    }
    mentionable.push(mention);
  }
  return mentionable;
}

/**
 * Mention notices only, for users an edit newly mentioned. Returns the
 * notification ids that need an email.
 */
export async function notifyCommentMentions(
  db: GovernanceDb,
  input: { commentId: string; actorId: string; mentionedIds: string[] },
): Promise<string[]> {
  const comment = await db.governanceComment.findUniqueOrThrow({
    where: { id: input.commentId },
    select: {
      id: true,
      body: true,
      proposalId: true,
      meetingId: true,
      proposal: { select: { title: true, processId: true } },
      meeting: { select: { title: true, processId: true } },
    },
  });
  if (!comment.proposalId && !comment.meetingId) return [];
  return notify(db, {
    kind: "COMMENT_MENTION",
    actorId: input.actorId,
    recipients: input.mentionedIds.filter((id) => id !== input.actorId),
    data: {
      targetTitle: comment.proposal?.title ?? comment.meeting?.title ?? "",
      excerpt: excerpt(comment.body, 160),
      commentId: comment.id,
    },
    url: comment.proposalId
      ? `/governance/proposals/${comment.proposalId}`
      : `/governance/meetings/${comment.meetingId!}`,
    links: {
      processId: comment.proposal?.processId ?? comment.meeting?.processId,
      proposalId: comment.proposalId,
      meetingId: comment.meetingId,
    },
  });
}

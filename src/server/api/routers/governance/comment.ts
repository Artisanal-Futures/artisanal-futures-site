import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { Viewer } from "~/lib/governance/abilities";
import type { CommentVoteType } from "~/lib/governance/comment-rules";
import type { CommentNode } from "~/lib/governance/comment-tree";
import type { PublicUser } from "~/lib/public-user";
import {
  canComment,
  canDeleteComment,
  canEditComment,
  canReply,
  canReport,
} from "~/lib/governance/abilities";
import {
  applyVote,
  nextVote,
  resolveAlignment,
} from "~/lib/governance/comment-rules";
import { alignmentCounts, buildTree } from "~/lib/governance/comment-tree";
import { newMentionIds } from "~/lib/governance/mentions";
import { canParticipate } from "~/lib/governance/roles";
import { publicUserSelect } from "~/lib/public-user";
import {
  commentCreateSchema,
  commentListSchema,
  commentUpdateSchema,
  commentVoteSchema,
} from "~/lib/validators/governance-comments";
import {
  createTRPCRouter,
  participantEvenIfBlockedProcedure,
  participantProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import {
  adjustCommentsCount,
  commentTargetWhere,
  loadCommentTarget,
  markCommentDeleted,
  targetFromComment,
} from "~/server/governance/comment-target";
import { autoFollow } from "~/server/governance/follows";
import {
  notifyCommentMentions,
  resolveMentionedUsers,
} from "~/server/governance/mentions";
import { notifyCommentCreated } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import { forbidden, serializeAbility } from "~/server/governance/proposal-view";
import { withSerializableRetry } from "~/server/governance/transactions";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";
import { checkRateLimit } from "~/server/lib/rate-limit";

const COMMENT_LIMIT = 1000;

const commentSelect = {
  id: true,
  authorId: true,
  proposalId: true,
  meetingId: true,
  parentId: true,
  depth: true,
  body: true,
  alignment: true,
  upVotes: true,
  downVotes: true,
  editedAt: true,
  deletedAt: true,
  hiddenAt: true,
  createdAt: true,
  author: { select: publicUserSelect },
  mentions: { select: { handle: true } },
} as const;

type LoadedComment = {
  id: string;
  authorId: string;
  parentId: string | null;
  depth: number;
  body: string;
  alignment: "NEUTRAL" | "IN_FAVOR" | "AGAINST";
  upVotes: number;
  downVotes: number;
  editedAt: Date | null;
  deletedAt: Date | null;
  hiddenAt: Date | null;
  createdAt: Date;
  author: PublicUser;
  mentions: Array<{ handle: string }>;
};

export type CommentView = {
  id: string;
  depth: number;
  removed: boolean;
  /** Why a placeholder is shown; null for visible comments. */
  removedReason: "deleted" | "hidden" | null;
  body: string | null;
  /** Lowercase handles in the body that resolved to real users. */
  mentions: string[];
  author: PublicUser | null;
  alignment: LoadedComment["alignment"] | null;
  upVotes: number;
  downVotes: number;
  edited: boolean;
  createdAt: Date;
  viewerVote: CommentVoteType | null;
  isAuthor: boolean;
  /** The viewer already reported this comment. */
  reported: boolean;
  can: {
    reply: boolean;
    edit: boolean;
    delete: boolean;
    vote: boolean;
    report: boolean;
  };
  replies: CommentView[];
};

function toView(
  node: CommentNode<LoadedComment>,
  viewer: Viewer,
  commentsOpen: boolean,
  votes: Map<string, CommentVoteType>,
  reported: Set<string>,
): CommentView {
  const { comment, removed } = node;
  const ctx = { commentsOpen };
  const isAuthor = !!viewer && viewer.id === comment.authorId;
  return {
    id: comment.id,
    depth: comment.depth,
    removed,
    removedReason: removed ? (comment.hiddenAt ? "hidden" : "deleted") : null,
    body: removed ? null : comment.body,
    mentions: removed ? [] : comment.mentions.map((m) => m.handle),
    author: removed ? null : comment.author,
    alignment: removed ? null : comment.alignment,
    upVotes: removed ? 0 : comment.upVotes,
    downVotes: removed ? 0 : comment.downVotes,
    edited: !removed && comment.editedAt !== null,
    createdAt: comment.createdAt,
    viewerVote: votes.get(comment.id) ?? null,
    isAuthor,
    reported: !removed && reported.has(comment.id),
    can: {
      reply: !removed && canReply(viewer, ctx, comment).ok,
      edit: !removed && canEditComment(viewer, ctx, comment).ok,
      delete: !removed && canDeleteComment(viewer, comment).ok,
      vote: !removed && canComment(viewer, ctx).ok,
      report:
        !removed &&
        canReport(viewer, comment, {
          alreadyReported: reported.has(comment.id),
        }).ok,
    },
    replies: node.replies.map((reply) =>
      toView(reply, viewer, commentsOpen, votes, reported),
    ),
  };
}

async function loadOwnComment(
  db: Parameters<typeof loadCommentTarget>[0],
  id: string,
) {
  const comment = await db.governanceComment.findUnique({
    where: { id },
    select: commentSelect,
  });
  if (!comment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Comment not found." });
  }
  return comment;
}

export const governanceCommentRouter = createTRPCRouter({
  list: publicProcedure
    .input(commentListSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const target = await loadCommentTarget(ctx.db, input.target, viewer);

      const comments = await ctx.db.governanceComment.findMany({
        where: commentTargetWhere(input.target),
        orderBy: { createdAt: "asc" },
        take: COMMENT_LIMIT,
        select: commentSelect,
      });

      const votes = new Map<string, CommentVoteType>();
      if (viewer && comments.length > 0) {
        const rows = await ctx.db.governanceCommentVote.findMany({
          where: {
            userId: viewer.id,
            commentId: { in: comments.map((c) => c.id) },
          },
          select: { commentId: true, type: true },
        });
        for (const row of rows) votes.set(row.commentId, row.type);
      }

      const reported = new Set<string>();
      if (viewer && comments.length > 0) {
        const rows = await ctx.db.governanceReport.findMany({
          where: {
            reporterId: viewer.id,
            moderation: { commentId: { in: comments.map((c) => c.id) } },
          },
          select: { moderation: { select: { commentId: true } } },
        });
        for (const row of rows) {
          if (row.moderation.commentId) reported.add(row.moderation.commentId);
        }
      }

      const tree = buildTree(comments, { sort: input.sort });
      const visibleCount = comments.filter(
        (c) => !c.deletedAt && !c.hiddenAt,
      ).length;

      return {
        kind: target.kind,
        commentsOpen: target.commentsOpen,
        count: visibleCount,
        alignment: target.kind === "proposal" ? alignmentCounts(tree) : null,
        comments: tree.map((node) =>
          toView(node, viewer, target.commentsOpen, votes, reported),
        ),
        viewer: {
          signedIn: !!viewer,
          canParticipate: canParticipate(viewer?.role),
        },
        abilities: {
          comment: serializeAbility(
            canComment(viewer, { commentsOpen: target.commentsOpen }),
          ),
        },
      };
    }),

  /** Username autocomplete for @mentions: prefix match, at most 8 people. */
  mentionSearch: participantProcedure
    .input(z.object({ query: z.string().trim().min(1).max(39) }))
    .query(async ({ ctx, input }) => {
      const users = await ctx.db.user.findMany({
        where: {
          username: { startsWith: input.query, mode: "insensitive" },
          role: { not: "GUEST" },
          governanceBlock: null,
          OR: [{ email: null }, { email: { not: DELETED_USER_EMAIL } }],
        },
        orderBy: { username: "asc" },
        take: 8,
        select: publicUserSelect,
      });
      return users.filter((user) => user.username);
    }),

  create: participantProcedure
    .input(commentCreateSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      if (
        !checkRateLimit(`governance-comment:${viewer.id}`, {
          limit: 10,
          windowMs: 60_000,
        })
      ) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message:
            "You are commenting too quickly. Wait a minute and try again.",
        });
      }

      const { emailIds, ...created } = await ctx.db.$transaction(async (tx) => {
        const target = await loadCommentTarget(tx, input.target, viewer);
        const ctxOpen = { commentsOpen: target.commentsOpen };

        let depth = 0;
        let parentAuthorId: string | null = null;
        if (input.parentId) {
          const parent = await tx.governanceComment.findUnique({
            where: { id: input.parentId },
            select: {
              authorId: true,
              depth: true,
              deletedAt: true,
              hiddenAt: true,
              proposalId: true,
              meetingId: true,
            },
          });
          const sameTarget =
            !!parent &&
            parent.proposalId === target.proposalId &&
            parent.meetingId === target.meetingId;
          if (!parent || !sameTarget) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "The comment you replied to no longer exists.",
            });
          }
          forbidden(canReply(viewer, ctxOpen, parent));
          depth = parent.depth + 1;
          parentAuthorId = parent.authorId;
        } else {
          forbidden(canComment(viewer, ctxOpen));
        }

        const comment = await tx.governanceComment.create({
          data: {
            authorId: viewer.id,
            proposalId: target.proposalId,
            meetingId: target.meetingId,
            parentId: input.parentId ?? null,
            depth,
            body: input.body,
            alignment: resolveAlignment(
              target.kind,
              input.parentId,
              input.alignment,
            ),
          },
          select: { id: true },
        });

        const mentioned = await resolveMentionedUsers(tx, {
          body: input.body,
          target: input.target,
        });
        if (mentioned.length > 0) {
          await tx.governanceCommentMention.createMany({
            data: mentioned.map((m) => ({
              commentId: comment.id,
              userId: m.userId,
              handle: m.handle,
            })),
          });
        }

        await adjustCommentsCount(tx, target, 1);
        await autoFollow(
          tx,
          viewer.id,
          target.proposalId
            ? { proposalId: target.proposalId }
            : { meetingId: target.meetingId! },
        );

        const emailIds = await notifyCommentCreated(tx, {
          commentId: comment.id,
          actorId: viewer.id,
          mentionedIds: mentioned.map((m) => m.userId),
        });

        return {
          id: comment.id,
          authorId: viewer.id,
          parentId: input.parentId ?? null,
          parentAuthorId,
          proposalId: target.proposalId,
          meetingId: target.meetingId,
          processId: target.processId,
          targetOwnerId: target.ownerId,
          emailIds,
        };
      });
      sendQueuedEmails(emailIds);
      return created;
    }),

  update: participantProcedure
    .input(commentUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const comment = await loadOwnComment(ctx.db, input.id);
      const target = await loadCommentTarget(
        ctx.db,
        targetFromComment(comment),
        viewer,
      );
      forbidden(
        canEditComment(viewer, { commentsOpen: target.commentsOpen }, comment),
      );
      const emailIds = await ctx.db.$transaction(async (tx) => {
        await tx.governanceComment.update({
          where: { id: comment.id },
          data: { body: input.body, editedAt: new Date() },
        });
        const mentioned = await resolveMentionedUsers(tx, {
          body: input.body,
          target: targetFromComment(comment),
        });
        if (mentioned.length === 0) return [];
        const existing = await tx.governanceCommentMention.findMany({
          where: { commentId: comment.id },
          select: { userId: true },
        });
        const addedIds = newMentionIds(
          mentioned,
          existing.map((row) => row.userId),
        );
        if (addedIds.length === 0) return [];
        await tx.governanceCommentMention.createMany({
          data: mentioned
            .filter((m) => addedIds.includes(m.userId))
            .map((m) => ({
              commentId: comment.id,
              userId: m.userId,
              handle: m.handle,
            })),
          skipDuplicates: true,
        });
        return notifyCommentMentions(tx, {
          commentId: comment.id,
          actorId: viewer.id,
          mentionedIds: addedIds,
        });
      });
      sendQueuedEmails(emailIds);
      return { id: comment.id };
    }),

  delete: participantEvenIfBlockedProcedure
    .input(commentUpdateSchema.pick({ id: true }))
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      return ctx.db.$transaction(async (tx) => {
        const comment = await loadOwnComment(tx, input.id);
        forbidden(canDeleteComment(viewer, comment));
        await markCommentDeleted(tx, comment, new Date());
        return { id: comment.id };
      });
    }),

  vote: participantProcedure
    .input(commentVoteSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      return withSerializableRetry(ctx.db, async (tx) => {
        const comment = await loadOwnComment(tx, input.commentId);
        if (comment.deletedAt || comment.hiddenAt) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This comment has been removed.",
          });
        }
        const target = await loadCommentTarget(
          tx,
          targetFromComment(comment),
          viewer,
        );
        forbidden(canComment(viewer, { commentsOpen: target.commentsOpen }));

        const key = {
          commentId_userId: { commentId: comment.id, userId: viewer.id },
        };
        const existing = await tx.governanceCommentVote.findUnique({
          where: key,
          select: { type: true },
        });
        const previous = existing?.type ?? null;
        const next = nextVote(previous, input.type);

        if (next === null) {
          await tx.governanceCommentVote.delete({ where: key });
        } else if (previous === null) {
          await tx.governanceCommentVote.create({
            data: { commentId: comment.id, userId: viewer.id, type: next },
          });
        } else {
          await tx.governanceCommentVote.update({
            where: key,
            data: { type: next },
          });
        }

        const delta = applyVote(previous, next);
        const updated = await tx.governanceComment.update({
          where: { id: comment.id },
          data: {
            upVotes: { increment: delta.up },
            downVotes: { increment: delta.down },
          },
          select: { upVotes: true, downVotes: true },
        });
        return { commentId: comment.id, vote: next, ...updated };
      });
    }),
});

import { z } from "zod";

import { COMMENT_ALIGNMENTS, COMMENT_MAX_CHARS } from "~/lib/governance/constants";
import { COMMENT_SORTS } from "~/lib/governance/comment-tree";

const id = z.string().min(1);

export const commentTargetSchema = z.union([
  z.object({ proposalId: id }).strict(),
  z.object({ meetingId: id }).strict(),
]);
export type CommentTargetInput = z.infer<typeof commentTargetSchema>;

export const followTargetSchema = z.union([
  z.object({ processId: id }).strict(),
  z.object({ proposalId: id }).strict(),
  z.object({ meetingId: id }).strict(),
]);
export type FollowTargetInput = z.infer<typeof followTargetSchema>;

export const commentBodySchema = z
  .string()
  .trim()
  .min(1, "Write a comment first.")
  .max(COMMENT_MAX_CHARS, `Keep comments under ${COMMENT_MAX_CHARS} characters.`);

export const commentListSchema = z.object({
  target: commentTargetSchema,
  sort: z.enum(COMMENT_SORTS).default("oldest"),
});

export const commentCreateSchema = z.object({
  target: commentTargetSchema,
  parentId: id.optional(),
  body: commentBodySchema,
  alignment: z.enum(COMMENT_ALIGNMENTS).optional(),
});

export const commentUpdateSchema = z.object({
  id,
  body: commentBodySchema,
});

export const commentVoteSchema = z.object({
  commentId: id,
  type: z.enum(["UP", "DOWN"]),
});

import { type CommentAlignment, MAX_COMMENT_DEPTH } from "./constants";

export type CommentVoteType = "UP" | "DOWN";
export type CommentTargetKind = "proposal" | "meeting";

/** Mirrors `canReply`: a comment at depth d can take replies while d < max. */
export function canReplyAtDepth(depth: number): boolean {
  return depth < MAX_COMMENT_DEPTH;
}

/** Clicking the vote you already cast removes it. */
export function nextVote(
  previous: CommentVoteType | null,
  clicked: CommentVoteType,
): CommentVoteType | null {
  return previous === clicked ? null : clicked;
}

/** Counter changes when a viewer's vote moves from `previous` to `next`. */
export function applyVote(
  previous: CommentVoteType | null,
  next: CommentVoteType | null,
): { up: number; down: number } {
  const delta = { up: 0, down: 0 };
  if (previous === next) return delta;
  if (previous === "UP") delta.up -= 1;
  if (previous === "DOWN") delta.down -= 1;
  if (next === "UP") delta.up += 1;
  if (next === "DOWN") delta.down += 1;
  return delta;
}

/** Only top-level comments on proposals take a stance, as in Decidim. */
export function alignmentAllowed(
  kind: CommentTargetKind,
  parentId: string | null | undefined,
): boolean {
  return kind === "proposal" && !parentId;
}

export function resolveAlignment(
  kind: CommentTargetKind,
  parentId: string | null | undefined,
  requested: CommentAlignment | undefined,
): CommentAlignment {
  if (!alignmentAllowed(kind, parentId)) return "NEUTRAL";
  return requested ?? "NEUTRAL";
}

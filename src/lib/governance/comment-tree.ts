import type { CommentAlignment } from "./constants";

export const COMMENT_SORTS = [
  "oldest",
  "recent",
  "best_rated",
  "most_discussed",
] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number];

export type TreeComment = {
  id: string;
  parentId: string | null;
  createdAt: Date;
  upVotes: number;
  downVotes: number;
  alignment: CommentAlignment;
  deletedAt: Date | null;
  hiddenAt: Date | null;
};

export type CommentNode<T extends TreeComment> = {
  comment: T;
  /** Deleted or hidden, kept only because it has visible replies. */
  removed: boolean;
  replies: CommentNode<T>[];
  /** Visible comments below this one, at any depth. */
  descendantCount: number;
};

export function isRemoved(comment: TreeComment): boolean {
  return comment.deletedAt !== null || comment.hiddenAt !== null;
}

const byOldest = (a: TreeComment, b: TreeComment) =>
  a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

function compareRoots<T extends TreeComment>(
  sort: CommentSort,
): (a: CommentNode<T>, b: CommentNode<T>) => number {
  switch (sort) {
    case "recent":
      return (a, b) => byOldest(b.comment, a.comment);
    case "best_rated":
      return (a, b) =>
        b.comment.upVotes -
          b.comment.downVotes -
          (a.comment.upVotes - a.comment.downVotes) ||
        byOldest(a.comment, b.comment);
    case "most_discussed":
      return (a, b) =>
        b.descendantCount - a.descendantCount ||
        byOldest(a.comment, b.comment);
    case "oldest":
      return (a, b) => byOldest(a.comment, b.comment);
  }
}

/**
 * Builds the reply tree. Removed comments survive as placeholders only when
 * something visible hangs below them. `sort` orders top-level comments;
 * replies always read oldest first so conversations stay in order.
 * A comment whose parent is missing is treated as top-level.
 */
export function buildTree<T extends TreeComment>(
  flat: readonly T[],
  { sort }: { sort: CommentSort },
): CommentNode<T>[] {
  const ids = new Set(flat.map((c) => c.id));
  const children = new Map<string | null, T[]>();
  for (const comment of flat) {
    const key =
      comment.parentId && ids.has(comment.parentId) ? comment.parentId : null;
    const list = children.get(key);
    if (list) list.push(comment);
    else children.set(key, [comment]);
  }

  const build = (comment: T): CommentNode<T> | null => {
    const replies = (children.get(comment.id) ?? [])
      .slice()
      .sort(byOldest)
      .map(build)
      .filter((node): node is CommentNode<T> => node !== null);
    const descendantCount = replies.reduce(
      (sum, node) => sum + node.descendantCount + (node.removed ? 0 : 1),
      0,
    );
    const removed = isRemoved(comment);
    if (removed && descendantCount === 0) return null;
    return { comment, removed, replies, descendantCount };
  };

  return (children.get(null) ?? [])
    .map(build)
    .filter((node): node is CommentNode<T> => node !== null)
    .sort(compareRoots<T>(sort));
}

export type AlignmentCounts = {
  inFavor: number;
  against: number;
  neutral: number;
};

/** Counts the stance of visible top-level comments. */
export function alignmentCounts<T extends TreeComment>(
  roots: readonly CommentNode<T>[],
): AlignmentCounts {
  const counts: AlignmentCounts = { inFavor: 0, against: 0, neutral: 0 };
  for (const node of roots) {
    if (node.removed) continue;
    if (node.comment.alignment === "IN_FAVOR") counts.inFavor += 1;
    else if (node.comment.alignment === "AGAINST") counts.against += 1;
    else counts.neutral += 1;
  }
  return counts;
}

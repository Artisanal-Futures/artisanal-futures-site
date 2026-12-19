/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { alignmentCounts, buildTree, type TreeComment } from "./comment-tree";

let clock = 0;
function c(
  id: string,
  overrides: Partial<TreeComment> = {},
): TreeComment {
  clock += 1;
  return {
    id,
    parentId: null,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, clock)),
    upVotes: 0,
    downVotes: 0,
    alignment: "NEUTRAL",
    deletedAt: null,
    hiddenAt: null,
    ...overrides,
  };
}

const ids = (nodes: ReturnType<typeof buildTree>) =>
  nodes.map((n) => n.comment.id);

describe("buildTree", () => {
  it("nests replies under their parents, oldest first", () => {
    const tree = buildTree(
      [
        c("a"),
        c("b"),
        c("a2", { parentId: "a" }),
        c("a1", { parentId: "a", createdAt: new Date(Date.UTC(2025, 0, 1)) }),
        c("a1x", { parentId: "a1" }),
      ],
      { sort: "oldest" },
    );
    assert.deepEqual(ids(tree), ["a", "b"]);
    assert.deepEqual(ids(tree[0]!.replies), ["a1", "a2"]);
    assert.deepEqual(ids(tree[0]!.replies[0]!.replies), ["a1x"]);
    assert.equal(tree[0]!.descendantCount, 3);
  });

  it("sorts top-level comments by the chosen order", () => {
    const flat = [
      c("old", { upVotes: 1 }),
      c("mid", { upVotes: 5, downVotes: 1 }),
      c("new", { upVotes: 2 }),
      c("r1", { parentId: "old" }),
      c("r2", { parentId: "old" }),
      c("r3", { parentId: "new" }),
    ];
    assert.deepEqual(ids(buildTree(flat, { sort: "oldest" })), [
      "old",
      "mid",
      "new",
    ]);
    assert.deepEqual(ids(buildTree(flat, { sort: "recent" })), [
      "new",
      "mid",
      "old",
    ]);
    assert.deepEqual(ids(buildTree(flat, { sort: "best_rated" })), [
      "mid",
      "new",
      "old",
    ]);
    assert.deepEqual(ids(buildTree(flat, { sort: "most_discussed" })), [
      "old",
      "new",
      "mid",
    ]);
  });

  it("keeps removed comments with visible replies as placeholders", () => {
    const now = new Date();
    const tree = buildTree(
      [
        c("deleted", { deletedAt: now }),
        c("reply", { parentId: "deleted" }),
        c("hidden-leaf", { hiddenAt: now }),
        c("visible"),
      ],
      { sort: "oldest" },
    );
    assert.deepEqual(ids(tree), ["deleted", "visible"]);
    assert.equal(tree[0]!.removed, true);
    assert.equal(tree[0]!.descendantCount, 1);
  });

  it("drops removed chains with nothing visible below", () => {
    const now = new Date();
    const tree = buildTree(
      [
        c("top", { deletedAt: now }),
        c("mid", { parentId: "top", hiddenAt: now }),
        c("leaf", { parentId: "mid", deletedAt: now }),
      ],
      { sort: "oldest" },
    );
    assert.equal(tree.length, 0);
  });

  it("treats comments with a missing parent as top-level", () => {
    const tree = buildTree([c("orphan", { parentId: "gone" })], {
      sort: "oldest",
    });
    assert.deepEqual(ids(tree), ["orphan"]);
  });
});

describe("alignmentCounts", () => {
  it("counts visible top-level stances only", () => {
    const now = new Date();
    const tree = buildTree(
      [
        c("f1", { alignment: "IN_FAVOR" }),
        c("f2", { alignment: "IN_FAVOR" }),
        c("a1", { alignment: "AGAINST" }),
        c("n1"),
        c("gone", { alignment: "AGAINST", deletedAt: now }),
        c("reply", { parentId: "gone", alignment: "IN_FAVOR" }),
      ],
      { sort: "oldest" },
    );
    assert.deepEqual(alignmentCounts(tree), {
      inFavor: 2,
      against: 1,
      neutral: 1,
    });
  });
});

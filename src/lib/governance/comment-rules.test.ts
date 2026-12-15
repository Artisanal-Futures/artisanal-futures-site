/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canReply } from "./abilities";
import {
  alignmentAllowed,
  applyVote,
  canReplyAtDepth,
  nextVote,
  resolveAlignment,
} from "./comment-rules";
import { MAX_COMMENT_DEPTH } from "./constants";

describe("canReplyAtDepth", () => {
  it("matches canReply for every depth", () => {
    const viewer = { id: "u", role: "USER" as const };
    for (let depth = 0; depth <= MAX_COMMENT_DEPTH + 1; depth++) {
      const parent = {
        authorId: "x",
        depth,
        deletedAt: null,
        hiddenAt: null,
      };
      assert.equal(
        canReplyAtDepth(depth),
        canReply(viewer, { commentsOpen: true }, parent).ok,
        `depth ${depth}`,
      );
    }
  });
});

describe("nextVote", () => {
  it("toggles off a repeated vote and switches otherwise", () => {
    assert.equal(nextVote(null, "UP"), "UP");
    assert.equal(nextVote("UP", "UP"), null);
    assert.equal(nextVote("UP", "DOWN"), "DOWN");
    assert.equal(nextVote("DOWN", "DOWN"), null);
  });
});

describe("applyVote", () => {
  it("returns counter deltas for every transition", () => {
    assert.deepEqual(applyVote(null, "UP"), { up: 1, down: 0 });
    assert.deepEqual(applyVote(null, "DOWN"), { up: 0, down: 1 });
    assert.deepEqual(applyVote("UP", null), { up: -1, down: 0 });
    assert.deepEqual(applyVote("DOWN", null), { up: 0, down: -1 });
    assert.deepEqual(applyVote("UP", "DOWN"), { up: -1, down: 1 });
    assert.deepEqual(applyVote("DOWN", "UP"), { up: 1, down: -1 });
    assert.deepEqual(applyVote("UP", "UP"), { up: 0, down: 0 });
    assert.deepEqual(applyVote(null, null), { up: 0, down: 0 });
  });
});

describe("alignment", () => {
  it("is only allowed on top-level proposal comments", () => {
    assert.equal(alignmentAllowed("proposal", null), true);
    assert.equal(alignmentAllowed("proposal", "parent"), false);
    assert.equal(alignmentAllowed("meeting", null), false);
  });

  it("falls back to neutral where a stance is not allowed", () => {
    assert.equal(resolveAlignment("proposal", null, "AGAINST"), "AGAINST");
    assert.equal(resolveAlignment("proposal", null, undefined), "NEUTRAL");
    assert.equal(resolveAlignment("proposal", "p", "AGAINST"), "NEUTRAL");
    assert.equal(resolveAlignment("meeting", null, "IN_FAVOR"), "NEUTRAL");
  });
});

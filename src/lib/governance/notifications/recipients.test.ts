/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { commentRecipients, resolveRecipients } from "./recipients";

describe("resolveRecipients", () => {
  it("dedupes and keeps first-seen order", () => {
    assert.deepEqual(resolveRecipients(["b", "a", "b", "c", "a"]), [
      "b",
      "a",
      "c",
    ]);
  });

  it("never includes the actor", () => {
    assert.deepEqual(resolveRecipients(["a", "actor", "b"], "actor"), [
      "a",
      "b",
    ]);
  });

  it("drops null and empty ids", () => {
    assert.deepEqual(resolveRecipients([null, undefined, "", "a"]), ["a"]);
  });
});

describe("commentRecipients", () => {
  it("gives the parent author a reply, not a new-comment notice", () => {
    const result = commentRecipients({
      actorId: "actor",
      followerIds: ["parent", "f1", "f2"],
      parentAuthorId: "parent",
    });
    assert.deepEqual(result.reply, ["parent"]);
    assert.deepEqual(result.created, ["f1", "f2"]);
  });

  it("does not notify an author replying to themselves", () => {
    const result = commentRecipients({
      actorId: "actor",
      followerIds: ["actor", "f1"],
      parentAuthorId: "actor",
    });
    assert.deepEqual(result.reply, []);
    assert.deepEqual(result.created, ["f1"]);
  });

  it("sends only new-comment notices for top-level comments", () => {
    const result = commentRecipients({
      actorId: "actor",
      followerIds: ["f1", "f1", "actor"],
    });
    assert.deepEqual(result.reply, []);
    assert.deepEqual(result.created, ["f1"]);
  });

  it("prefers reply over mention over created", () => {
    const result = commentRecipients({
      actorId: "actor",
      followerIds: ["parent", "m1", "f1"],
      parentAuthorId: "parent",
      mentionedIds: ["parent", "m1", "actor", "m1"],
    });
    assert.deepEqual(result.reply, ["parent"]);
    assert.deepEqual(result.mention, ["m1"]);
    assert.deepEqual(result.created, ["f1"]);
  });
});

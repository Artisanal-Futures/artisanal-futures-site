/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  extractMentionHandles,
  MAX_MENTIONS,
  newMentionIds,
  resolveMentions,
} from "./mentions";

describe("extractMentionHandles", () => {
  it("finds handles at the start and after spaces or punctuation", () => {
    assert.deepEqual(extractMentionHandles("@ana thanks, (@Bo) and\n@cy_1!"), [
      "ana",
      "bo",
      "cy_1",
    ]);
  });

  it("ignores emails and URLs", () => {
    assert.deepEqual(
      extractMentionHandles(
        "mail me@example.com or https://x.com/@bob or a.b@c.org",
      ),
      [],
    );
  });

  it("lowercases and dedupes", () => {
    assert.deepEqual(extractMentionHandles("@Ana @ana @ANA @bo"), [
      "ana",
      "bo",
    ]);
  });

  it("drops trailing sentence punctuation from the handle", () => {
    assert.deepEqual(extractMentionHandles("Thanks @ana."), ["ana"]);
    assert.deepEqual(extractMentionHandles("hi @ana.smith, ok"), ["ana.smith"]);
  });

  it("caps the number of handles", () => {
    const body = Array.from({ length: 25 }, (_, i) => `@u${i}`).join(" ");
    assert.equal(extractMentionHandles(body).length, MAX_MENTIONS);
  });

  it("ignores a lone @", () => {
    assert.deepEqual(extractMentionHandles("meet @ noon"), []);
  });
});

describe("resolveMentions", () => {
  const users = [
    { id: "1", username: "Ana" },
    { id: "2", username: "bo" },
    { id: "3", username: "BO" },
    { id: "4", username: null },
  ];

  it("matches case-insensitively", () => {
    assert.deepEqual(resolveMentions(["ana"], users), [
      { userId: "1", handle: "ana" },
    ]);
  });

  it("skips handles that match two or more users", () => {
    assert.deepEqual(resolveMentions(["bo", "ana"], users), [
      { userId: "1", handle: "ana" },
    ]);
  });

  it("skips unknown handles", () => {
    assert.deepEqual(resolveMentions(["nobody"], users), []);
  });
});

describe("newMentionIds", () => {
  it("returns only ids without an existing row", () => {
    assert.deepEqual(newMentionIds([{ userId: "a" }, { userId: "b" }], ["a"]), [
      "b",
    ]);
  });

  it("returns nothing when an edit adds no one", () => {
    assert.deepEqual(newMentionIds([{ userId: "a" }], new Set(["a"])), []);
  });
});

/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type DiffPart, diffWords, hasChanges, MAX_DIFF_TOKENS } from "./text-diff";

const before = (parts: DiffPart[]) =>
  parts.filter((p) => p.op !== "insert").map((p) => p.text).join("");
const after = (parts: DiffPart[]) =>
  parts.filter((p) => p.op !== "delete").map((p) => p.text).join("");

function assertRoundTrip(a: string, b: string) {
  const parts = diffWords(a, b);
  assert.equal(before(parts), a);
  assert.equal(after(parts), b);
  return parts;
}

describe("diffWords", () => {
  it("returns one equal part for identical text", () => {
    assert.deepEqual(diffWords("same text", "same text"), [
      { op: "equal", text: "same text" },
    ]);
    assert.equal(hasChanges(diffWords("same text", "same text")), false);
  });

  it("returns nothing for two empty strings", () => {
    assert.deepEqual(diffWords("", ""), []);
  });

  it("finds an inserted word", () => {
    const parts = assertRoundTrip("fund the tool library", "fund the shared tool library");
    assert.deepEqual(parts, [
      { op: "equal", text: "fund the " },
      { op: "insert", text: "shared " },
      { op: "equal", text: "tool library" },
    ]);
  });

  it("finds a deleted word", () => {
    const parts = assertRoundTrip("open every single weekend", "open every weekend");
    assert.deepEqual(parts, [
      { op: "equal", text: "open every " },
      { op: "delete", text: "single " },
      { op: "equal", text: "weekend" },
    ]);
  });

  it("reports a replacement as delete then insert", () => {
    const parts = assertRoundTrip("meet on Monday nights", "meet on Thursday nights");
    assert.deepEqual(parts, [
      { op: "equal", text: "meet on " },
      { op: "delete", text: "Monday" },
      { op: "insert", text: "Thursday" },
      { op: "equal", text: " nights" },
    ]);
  });

  it("groups a fully replaced phrase instead of keeping the spaces", () => {
    const parts = assertRoundTrip("a b c", "x y z");
    assert.deepEqual(parts, [
      { op: "delete", text: "a b c" },
      { op: "insert", text: "x y z" },
    ]);
  });

  it("treats whitespace changes as changes", () => {
    const parts = assertRoundTrip("one two", "one\n\ntwo");
    assert.equal(hasChanges(parts), true);
    assert.deepEqual(parts, [
      { op: "equal", text: "one" },
      { op: "delete", text: " " },
      { op: "insert", text: "\n\n" },
      { op: "equal", text: "two" },
    ]);
  });

  it("handles unicode words", () => {
    const parts = assertRoundTrip("café para todos 🌱", "café para la comunidad 🌱");
    assert.deepEqual(parts, [
      { op: "equal", text: "café para " },
      { op: "delete", text: "todos" },
      { op: "insert", text: "la comunidad" },
      { op: "equal", text: " 🌱" },
    ]);
  });

  it("handles text added to or removed from empty", () => {
    assert.deepEqual(diffWords("", "new text"), [{ op: "insert", text: "new text" }]);
    assert.deepEqual(diffWords("old text", ""), [{ op: "delete", text: "old text" }]);
  });

  it("falls back to replacing everything for very long text", () => {
    const long = Array.from({ length: MAX_DIFF_TOKENS }, (_, i) => `w${i}`).join(" ");
    const parts = diffWords(long, `${long} more`);
    assert.deepEqual(
      parts.map((p) => p.op),
      ["delete", "insert"],
    );
    assert.equal(before(parts), long);
    assert.equal(after(parts), `${long} more`);
  });

  it("round-trips several scattered edits", () => {
    assertRoundTrip(
      "We propose a monthly market in the park with free stalls for members.",
      "We propose a weekly market in the plaza with free stalls for all members.",
    );
  });
});

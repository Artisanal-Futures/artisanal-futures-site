/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dice,
  findSimilar,
  normalize,
  similarityScore,
  trigrams,
} from "./similarity";

describe("normalize", () => {
  it("strips accents, case and punctuation", () => {
    assert.equal(normalize("  Café, Co-op!  "), "cafe co op");
  });
});

describe("dice", () => {
  it("is 1 for identical text and 0 for disjoint text", () => {
    assert.equal(dice(trigrams("tool library"), trigrams("tool library")), 1);
    assert.equal(dice(trigrams("abc"), trigrams("xyz")), 0);
    assert.equal(dice(new Set(), trigrams("abc")), 0);
  });
});

describe("findSimilar", () => {
  const pool = [
    { id: "1", title: "Open a shared tool library", body: "Lend tools to members" },
    { id: "2", title: "Monthly potluck for artisans", body: "Food and fellowship" },
    { id: "3", title: "Shared tool library downtown", body: "A place to borrow tools" },
  ];

  it("ranks close matches first and drops unrelated ones", () => {
    const result = findSimilar(
      { title: "Create a tool library", body: "Members borrow tools" },
      pool,
    );
    assert.deepEqual(
      result.map((r) => r.id),
      ["1", "3"],
    );
    assert.ok(result[0]!.score >= result[1]!.score);
  });

  it("respects the limit and threshold", () => {
    const result = findSimilar(
      { title: "Tool library", body: "" },
      pool,
      { limit: 1, threshold: 0.1 },
    );
    assert.equal(result.length, 1);
    assert.deepEqual(findSimilar({ title: "Zebra", body: "" }, pool), []);
  });

  it("weights titles over bodies", () => {
    const sameTitle = similarityScore(
      { title: "Tool library", body: "x" },
      { title: "Tool library", body: "y" },
    );
    const sameBody = similarityScore(
      { title: "x", body: "Tool library" },
      { title: "y", body: "Tool library" },
    );
    assert.ok(sameTitle > sameBody);
  });
});

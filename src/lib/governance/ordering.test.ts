/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  availableSorts,
  defaultSort,
  resolveSort,
  seededOrder,
  toOrderBy,
} from "./ordering";

const visible = { supportCountsVisible: true };
const hidden = { supportCountsVisible: false };

describe("availableSorts", () => {
  it("drops most supported while counts are hidden", () => {
    assert.equal(availableSorts(visible).includes("most_supported"), true);
    assert.equal(availableSorts(hidden).includes("most_supported"), false);
  });
});

describe("defaultSort", () => {
  it("is most supported after supporting, random before", () => {
    assert.equal(defaultSort("COLLECTING", visible), "random");
    assert.equal(defaultSort("SUPPORTING", visible), "random");
    assert.equal(defaultSort("EVALUATING", visible), "most_supported");
    assert.equal(defaultSort("CLOSED", visible), "most_supported");
    assert.equal(defaultSort("CLOSED", hidden), "random");
  });
});

describe("resolveSort", () => {
  it("falls back when the requested sort is not available", () => {
    assert.equal(resolveSort("recent", "SUPPORTING", hidden), "recent");
    assert.equal(
      resolveSort("most_supported", "SUPPORTING", hidden),
      "random",
    );
    assert.equal(resolveSort(undefined, "EVALUATING", visible), "most_supported");
  });
});

describe("seededOrder", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];

  it("is stable for a seed and keeps every id", () => {
    const first = seededOrder(ids, 42);
    assert.deepEqual(seededOrder(ids, 42), first);
    assert.deepEqual([...first].sort(), ids);
  });

  it("changes with the seed", () => {
    assert.notDeepEqual(seededOrder(ids, 1), seededOrder(ids, 2));
  });

  it("does not depend on input order", () => {
    assert.deepEqual(
      seededOrder([...ids].reverse(), 7),
      seededOrder(ids, 7),
    );
  });
});

describe("toOrderBy", () => {
  it("adds a deterministic tie break", () => {
    assert.deepEqual(toOrderBy("most_supported"), [
      { supportsCount: "desc" },
      { publishedAt: "desc" },
      { id: "asc" },
    ]);
    assert.deepEqual(toOrderBy("recent"), [
      { publishedAt: "desc" },
      { id: "asc" },
    ]);
  });
});

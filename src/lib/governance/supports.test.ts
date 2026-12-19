/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blockedByThreshold,
  remainingSupports,
  thresholdProgress,
  visibleCount,
} from "./supports";

describe("remainingSupports", () => {
  it("is null without a limit and never negative", () => {
    assert.equal(remainingSupports(null, 4), null);
    assert.equal(remainingSupports(5, 2), 3);
    assert.equal(remainingSupports(5, 7), 0);
  });
});

describe("blockedByThreshold", () => {
  it("only blocks when accumulation is off and the threshold is met", () => {
    assert.equal(blockedByThreshold(10, 10, true), false);
    assert.equal(blockedByThreshold(10, 10, false), true);
    assert.equal(blockedByThreshold(9, 10, false), false);
    assert.equal(blockedByThreshold(99, null, false), false);
  });
});

describe("thresholdProgress", () => {
  it("rounds and caps at 100", () => {
    assert.equal(thresholdProgress(1, 3), 33);
    assert.equal(thresholdProgress(5, 3), 100);
    assert.equal(thresholdProgress(5, null), null);
    assert.equal(thresholdProgress(5, 0), null);
  });
});

describe("visibleCount", () => {
  it("hides the count when the rules say so", () => {
    assert.equal(visibleCount({ supportCountsVisible: true }, 4), 4);
    assert.equal(visibleCount({ supportCountsVisible: false }, 4), null);
  });
});

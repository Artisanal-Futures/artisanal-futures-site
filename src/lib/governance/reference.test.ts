/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatReference, normalizePrefix } from "./reference";

describe("proposal references", () => {
  it("normalizes slugs to an uppercase alphanumeric prefix", () => {
    assert.equal(normalizePrefix("budget-2026"), "BUDGET2026");
    assert.equal(normalizePrefix("Café priorités"), "CAFEPRIORITES");
  });

  it("caps the prefix length", () => {
    assert.equal(normalizePrefix("a".repeat(40)).length, 16);
  });

  it("falls back when nothing usable remains", () => {
    assert.equal(normalizePrefix("---"), "P");
  });

  it("formats the public reference", () => {
    assert.equal(formatReference("BUDGET26", 12), "AF-BUDGET26-12");
    assert.equal(formatReference("budget-26", 1), "AF-BUDGET26-1");
  });
});

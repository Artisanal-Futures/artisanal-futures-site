/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { editWindowRemainingMs, isWithinEditWindow } from "./edit-window";

const published = new Date("2026-12-01T12:00:00Z");
const at = (minutes: number) =>
  new Date(published.getTime() + minutes * 60_000);

describe("edit window", () => {
  it("is open before the limit and closed at it", () => {
    assert.equal(isWithinEditWindow(published, 15, at(14)), true);
    assert.equal(isWithinEditWindow(published, 15, at(15)), false);
  });

  it("is always open with no limit", () => {
    assert.equal(isWithinEditWindow(published, null, at(100_000)), true);
    assert.equal(editWindowRemainingMs(published, null, at(5)), null);
  });

  it("reports remaining time, never negative", () => {
    assert.equal(editWindowRemainingMs(published, 15, at(10)), 5 * 60_000);
    assert.equal(editWindowRemainingMs(published, 15, at(20)), 0);
  });
});

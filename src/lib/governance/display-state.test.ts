/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  centsToDollars,
  displayState,
  displayStateLabel,
  dollarsToCents,
  formatCents,
} from "./display-state";

describe("displayState", () => {
  it("shows withdrawn over any answer", () => {
    assert.equal(
      displayState({ state: "ACCEPTED", withdrawnAt: new Date() }),
      "withdrawn",
    );
    assert.equal(
      displayState({ state: "EVALUATING", withdrawnAt: null }),
      "evaluating",
    );
    assert.equal(displayStateLabel("not_answered"), "Not answered");
  });
});

describe("money", () => {
  it("formats cents as dollars", () => {
    assert.equal(formatCents(123456), "$1,234.56");
  });

  it("parses dollar input", () => {
    assert.equal(dollarsToCents("$1,234.5"), 123450);
    assert.equal(dollarsToCents("12"), 1200);
    assert.equal(dollarsToCents(""), null);
    assert.equal(dollarsToCents("12.345"), null);
    assert.equal(dollarsToCents("abc"), null);
  });

  it("formats cents for inputs", () => {
    assert.equal(centsToDollars(1250), "12.50");
    assert.equal(centsToDollars(null), "");
  });
});

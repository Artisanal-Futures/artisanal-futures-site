/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { OPEN_LAYER_SELECTOR, shouldClearOnEscape } from "./escape";

const noLayers = { querySelector: () => null };
const openLayer = { querySelector: () => ({}) };
const button = { tagName: "BUTTON", isContentEditable: false };

function esc(overrides: Partial<Parameters<typeof shouldClearOnEscape>[0]>) {
  return {
    key: "Escape",
    defaultPrevented: false,
    target: button,
    ...overrides,
  };
}

describe("shouldClearOnEscape", () => {
  it("clears on a plain Escape", () => {
    assert.equal(shouldClearOnEscape(esc({}), noLayers), true);
  });

  it("clears when the target is the document body or missing", () => {
    assert.equal(
      shouldClearOnEscape(esc({ target: { tagName: "BODY" } }), noLayers),
      true,
    );
    assert.equal(shouldClearOnEscape(esc({ target: null }), noLayers), true);
  });

  it("ignores other keys", () => {
    assert.equal(shouldClearOnEscape(esc({ key: "Enter" }), noLayers), false);
    assert.equal(shouldClearOnEscape(esc({ key: "Esc" }), noLayers), false);
  });

  it("ignores an Escape something else already handled", () => {
    assert.equal(
      shouldClearOnEscape(esc({ defaultPrevented: true }), noLayers),
      false,
    );
  });

  it("ignores Escape in text fields", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
      assert.equal(
        shouldClearOnEscape(esc({ target: { tagName } }), noLayers),
        false,
        tagName,
      );
    }
    assert.equal(
      shouldClearOnEscape(
        esc({ target: { tagName: "DIV", isContentEditable: true } }),
        noLayers,
      ),
      false,
    );
  });

  it("leaves Escape to an open dialog, drawer or popover", () => {
    assert.equal(shouldClearOnEscape(esc({}), openLayer), false);
  });

  it("asks the document for open Radix and vaul layers", () => {
    let asked: string | null = null;
    shouldClearOnEscape(esc({}), {
      querySelector: (selector) => {
        asked = selector;
        return null;
      },
    });
    assert.equal(asked, OPEN_LAYER_SELECTOR);
    assert.match(OPEN_LAYER_SELECTOR, /\[role="dialog"\]\[data-state="open"\]/);
    assert.match(OPEN_LAYER_SELECTOR, /\[data-radix-popper-content-wrapper\]/);
  });
});

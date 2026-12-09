/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aboutText } from "./text";

describe("aboutText", () => {
  it("prefers the bio", () => {
    assert.equal(aboutText("The bio", "The description", 200), "The bio");
  });

  it("falls back to the description", () => {
    assert.equal(aboutText(null, "The description", 200), "The description");
    assert.equal(aboutText("   ", "The description", 200), "The description");
  });

  it("strips markdown", () => {
    const text = aboutText(
      "**Bold** and [a link](https://example.com)",
      null,
      200,
    );
    assert.ok(text);
    assert.ok(!text.includes("**"));
    assert.ok(!text.includes("]("));
    assert.ok(text.includes("Bold"));
  });

  it("respects the cap", () => {
    const text = aboutText("word ".repeat(200), null, 50);
    assert.ok(text);
    assert.ok(text.length <= 50);
  });

  it("is null for empty or whitespace text", () => {
    assert.equal(aboutText(null, null, 200), null);
    assert.equal(aboutText(undefined, undefined, 200), null);
    assert.equal(aboutText("", "  \n ", 200), null);
  });

  it("treats the import placeholder as empty", () => {
    assert.equal(aboutText("No description available", null, 200), null);
    assert.equal(
      aboutText("No description available", "Real description", 200),
      "Real description",
    );
  });
});

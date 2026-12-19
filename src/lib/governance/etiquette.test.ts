/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { etiquetteErrors } from "./etiquette";

describe("etiquetteErrors", () => {
  it("passes ordinary text", () => {
    assert.deepEqual(
      etiquetteErrors("Open a shared tool library for members"),
      [],
    );
  });

  it("flags too many capitals", () => {
    assert.deepEqual(etiquetteErrors("PLEASE FUND THE WORKSHOP NOW"), [
      "Use fewer capital letters.",
    ]);
  });

  it("ignores capitals in short text", () => {
    assert.deepEqual(etiquetteErrors("Fund AFCO"), []);
  });

  it("flags repeated marks", () => {
    assert.deepEqual(etiquetteErrors("Why not do this now?!"), [
      "Use one exclamation or question mark at a time.",
    ]);
    assert.deepEqual(etiquetteErrors("Do it now!"), []);
  });

  it("flags a lowercase start", () => {
    assert.deepEqual(etiquetteErrors("open a shared tool library"), [
      "Start with a capital letter.",
    ]);
  });

  it("flags very long words but not URLs", () => {
    assert.equal(
      etiquetteErrors(`Look ${"a".repeat(40)} here`).includes(
        "Avoid words longer than 34 letters.",
      ),
      true,
    );
    assert.deepEqual(
      etiquetteErrors(
        `See https://example.com/${"averyveryverylongpathsegment".repeat(3)}`,
      ),
      [],
    );
  });

  it("treats empty text as passing", () => {
    assert.deepEqual(etiquetteErrors("   "), []);
  });
});

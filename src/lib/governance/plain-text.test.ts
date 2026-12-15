/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { excerpt, toParagraphs } from "./plain-text";

describe("toParagraphs", () => {
  it("splits on blank lines and keeps single line breaks", () => {
    assert.deepEqual(toParagraphs("One\ntwo\n\n\nThree"), [
      [
        { type: "text", value: "One" },
        { type: "break" },
        { type: "text", value: "two" },
      ],
      [{ type: "text", value: "Three" }],
    ]);
  });

  it("links URLs and leaves trailing punctuation outside", () => {
    assert.deepEqual(toParagraphs("See https://example.com/a."), [
      [
        { type: "text", value: "See " },
        {
          type: "link",
          href: "https://example.com/a",
          value: "https://example.com/a",
        },
        { type: "text", value: "." },
      ],
    ]);
  });

  it("does not link other schemes", () => {
    assert.deepEqual(toParagraphs("javascript:alert(1)"), [
      [{ type: "text", value: "javascript:alert(1)" }],
    ]);
  });

  it("handles Windows line endings and empty input", () => {
    assert.equal(toParagraphs("A\r\n\r\nB").length, 2);
    assert.deepEqual(toParagraphs("  \n\n "), []);
  });
});

describe("excerpt", () => {
  it("keeps short text and cuts long text at a word", () => {
    assert.equal(excerpt("Short  text\nhere"), "Short text here");
    const long = "word ".repeat(60);
    const result = excerpt(long, 50);
    assert.ok(result.length <= 51);
    assert.ok(result.endsWith("word…"));
  });
});

describe("toParagraphs mentions", () => {
  it("emits mention tokens only for resolved handles", () => {
    assert.deepEqual(
      toParagraphs("Hi @Ana and @ghost", { mentions: new Set(["ana"]) }),
      [
        [
          { type: "text", value: "Hi " },
          { type: "mention", handle: "ana", value: "@Ana" },
          { type: "text", value: " and @ghost" },
        ],
      ],
    );
  });

  it("never matches inside links", () => {
    assert.deepEqual(
      toParagraphs("https://x.com/@ana", { mentions: new Set(["ana"]) }),
      [
        [
          {
            type: "link",
            href: "https://x.com/@ana",
            value: "https://x.com/@ana",
          },
        ],
      ],
    );
  });

  it("leaves text alone without a mentions set", () => {
    assert.deepEqual(toParagraphs("@ana"), [[{ type: "text", value: "@ana" }]]);
  });
});

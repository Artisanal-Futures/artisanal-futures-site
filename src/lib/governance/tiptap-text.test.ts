/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hasTiptapContent, tiptapPlainText } from "./tiptap-text";

describe("tiptapPlainText", () => {
  it("joins blocks with blank lines and keeps hard breaks", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "Agenda" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Budget" },
            { type: "hardBreak" },
            { type: "text", text: "Roles" },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "One" }] },
              ],
            },
          ],
        },
      ],
    };
    assert.equal(tiptapPlainText(doc), "Agenda\n\nBudget\nRoles\n\nOne");
  });

  it("handles empty and invalid input", () => {
    assert.equal(tiptapPlainText(null), "");
    assert.equal(tiptapPlainText("text"), "");
    assert.equal(
      hasTiptapContent({ type: "doc", content: [{ type: "paragraph" }] }),
      false,
    );
  });
});

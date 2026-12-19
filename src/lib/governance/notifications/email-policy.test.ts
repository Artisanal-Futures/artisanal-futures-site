/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NOTIFICATION_KINDS } from "../constants";
import { shouldEmail } from "./email-policy";

describe("shouldEmail", () => {
  it("emails every kind with default settings", () => {
    for (const kind of NOTIFICATION_KINDS) {
      assert.equal(shouldEmail(kind, null), true, kind);
    }
  });

  it("sends nothing when email is off", () => {
    for (const kind of NOTIFICATION_KINDS) {
      assert.equal(
        shouldEmail(kind, { emailEnabled: false, emailComments: true }),
        false,
        kind,
      );
    }
  });

  it("lets people mute comment emails only", () => {
    const settings = { emailEnabled: true, emailComments: false };
    assert.equal(shouldEmail("COMMENT_CREATED", settings), false);
    assert.equal(shouldEmail("COMMENT_REPLY", settings), false);
    assert.equal(shouldEmail("MEETING_REMINDER", settings), true);
    assert.equal(shouldEmail("PROPOSAL_STATE_CHANGED", settings), true);
  });

  it("still emails comment mentions when comment emails are muted", () => {
    const settings = { emailEnabled: true, emailComments: false };
    assert.equal(shouldEmail("COMMENT_MENTION", settings), true);
  });

  it("emails member votes when email is on, even if comment emails are muted", () => {
    const settings = { emailEnabled: true, emailComments: false };
    assert.equal(shouldEmail("RATIFICATION_OPENED", settings), true);
    assert.equal(shouldEmail("RATIFICATION_CLOSED", settings), true);
  });

  it("sends no member vote emails when email is off", () => {
    const settings = { emailEnabled: false, emailComments: true };
    assert.equal(shouldEmail("RATIFICATION_OPENED", settings), false);
    assert.equal(shouldEmail("RATIFICATION_CLOSED", settings), false);
  });
});

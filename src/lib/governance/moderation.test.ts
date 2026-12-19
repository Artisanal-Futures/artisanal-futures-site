/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HIDE_THRESHOLD } from "./constants";
import {
  afterReport,
  countReasons,
  moderationStatus,
  moderationTargetKind,
} from "./moderation";

const at = new Date("2026-12-01T12:00:00Z");
const state = (
  reportsCount: number,
  extra: { hiddenAt?: Date | null; dismissedAt?: Date | null } = {},
) => ({
  reportsCount,
  hiddenAt: extra.hiddenAt ?? null,
  dismissedAt: extra.dismissedAt ?? null,
});

describe("afterReport", () => {
  it("hides once the report count reaches the threshold", () => {
    assert.equal(afterReport(state(HIDE_THRESHOLD - 1)).hide, false);
    assert.equal(afterReport(state(HIDE_THRESHOLD)).hide, true);
    assert.equal(afterReport(state(HIDE_THRESHOLD + 4)).hide, true);
  });

  it("never re-hides hidden content", () => {
    assert.equal(
      afterReport(state(HIDE_THRESHOLD, { hiddenAt: at })).hide,
      false,
    );
  });

  it("leaves content staff already reviewed alone", () => {
    assert.equal(
      afterReport(state(HIDE_THRESHOLD + 1, { dismissedAt: at })).hide,
      false,
    );
  });
});

describe("moderationStatus", () => {
  it("prefers hidden over dismissed over pending", () => {
    assert.equal(moderationStatus(state(1)), "pending");
    assert.equal(moderationStatus(state(1, { dismissedAt: at })), "dismissed");
    assert.equal(
      moderationStatus(state(1, { hiddenAt: at, dismissedAt: at })),
      "hidden",
    );
  });
});

describe("moderationTargetKind", () => {
  it("names the one target that is set", () => {
    const none = { proposalId: null, commentId: null, meetingId: null };
    assert.equal(
      moderationTargetKind({ ...none, proposalId: "p" }),
      "proposal",
    );
    assert.equal(moderationTargetKind({ ...none, commentId: "c" }), "comment");
    assert.equal(moderationTargetKind({ ...none, meetingId: "m" }), "meeting");
    assert.equal(moderationTargetKind(none), null);
  });
});

describe("countReasons", () => {
  it("counts every reason, including zeros", () => {
    assert.deepEqual(
      countReasons([
        { reason: "SPAM" },
        { reason: "SPAM" },
        { reason: "OFFENSIVE" },
      ]),
      { SPAM: 2, OFFENSIVE: 1, DOES_NOT_BELONG: 0 },
    );
  });
});

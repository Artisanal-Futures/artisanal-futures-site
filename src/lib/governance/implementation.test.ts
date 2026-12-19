/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canTrackImplementation,
  hiddenByRatification,
  implementationStatusLabel,
  implementationVisible,
  normalizeProgress,
  progressLabel,
} from "./implementation";

const base = {
  state: "ACCEPTED" as const,
  publishedAt: new Date(),
  withdrawnAt: null,
  hiddenAt: null,
  isEmendation: false,
};

describe("implementationStatusLabel", () => {
  it("labels each status", () => {
    assert.equal(implementationStatusLabel("NOT_STARTED"), "Not started");
    assert.equal(implementationStatusLabel("IN_PROGRESS"), "In progress");
    assert.equal(implementationStatusLabel("CANCELLED"), "Cancelled");
  });
});

describe("normalizeProgress", () => {
  it("forces 100 when completed and 0 when not started", () => {
    assert.equal(normalizeProgress("COMPLETED", 20), 100);
    assert.equal(normalizeProgress("NOT_STARTED", 70), 0);
  });
  it("clamps and rounds other statuses", () => {
    assert.equal(normalizeProgress("IN_PROGRESS", 150), 100);
    assert.equal(normalizeProgress("PAUSED", -5), 0);
    assert.equal(normalizeProgress("IN_PROGRESS", 42.6), 43);
    assert.equal(normalizeProgress("CANCELLED", 30), 30);
    assert.equal(normalizeProgress("IN_PROGRESS", Number.NaN), 0);
  });
});

const noVote = { process: { ratificationEnabled: false }, latestClosed: null };

describe("implementationVisible", () => {
  const rules = { answersVisible: true };
  it("shows accepted, published, visible proposals", () => {
    assert.equal(implementationVisible(base, rules, noVote), true);
  });
  it("hides when answers are not visible", () => {
    assert.equal(
      implementationVisible(base, { answersVisible: false }, noVote),
      false,
    );
  });
  it("hides when not accepted", () => {
    assert.equal(
      implementationVisible({ ...base, state: "REJECTED" }, rules, noVote),
      false,
    );
    assert.equal(
      implementationVisible({ ...base, state: "EVALUATING" }, rules, noVote),
      false,
    );
  });
  it("hides drafts, withdrawn, hidden and emendations", () => {
    assert.equal(
      implementationVisible({ ...base, publishedAt: null }, rules, noVote),
      false,
    );
    assert.equal(
      implementationVisible(
        { ...base, withdrawnAt: new Date() },
        rules,
        noVote,
      ),
      false,
    );
    assert.equal(
      implementationVisible({ ...base, hiddenAt: new Date() }, rules, noVote),
      false,
    );
    assert.equal(
      implementationVisible({ ...base, isEmendation: true }, rules, noVote),
      false,
    );
  });
});

describe("implementation and member votes", () => {
  const rules = { answersVisible: true };
  const enabled = { ratificationEnabled: true };
  const failed = { status: "CLOSED" as const, outcome: "FAILED_VOTE" as const };
  const passed = { status: "CLOSED" as const, outcome: "PASSED" as const };

  it("hides after a failed vote in a ratification process", () => {
    const vote = { process: enabled, latestClosed: failed };
    assert.equal(hiddenByRatification(vote), true);
    assert.equal(implementationVisible(base, rules, vote), false);
    assert.equal(
      implementationVisible(base, rules, {
        process: enabled,
        latestClosed: { status: "CLOSED", outcome: "FAILED_QUORUM" },
      }),
      false,
    );
  });
  it("shows after a passed vote or before any vote closes", () => {
    assert.equal(
      implementationVisible(base, rules, {
        process: enabled,
        latestClosed: passed,
      }),
      true,
    );
    assert.equal(
      implementationVisible(base, rules, {
        process: enabled,
        latestClosed: null,
      }),
      true,
    );
  });
  it("ignores votes when the process has ratification turned off", () => {
    const vote = {
      process: { ratificationEnabled: false },
      latestClosed: failed,
    };
    assert.equal(hiddenByRatification(vote), false);
    assert.equal(implementationVisible(base, rules, vote), true);
  });
});

describe("canTrackImplementation", () => {
  it("allows staff only", () => {
    assert.equal(canTrackImplementation({ role: "ADMIN" }), true);
    assert.equal(canTrackImplementation({ role: "MANAGER" }), true);
    assert.equal(canTrackImplementation({ role: "ARTISAN" }), false);
    assert.equal(canTrackImplementation(null), false);
  });
});

describe("progressLabel", () => {
  it("reads as a sentence", () => {
    assert.equal(progressLabel(60), "60% complete");
  });
});

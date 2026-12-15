/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CanOpenInput, PassRule, RatificationRow } from "./ratification";

import {
  BALLOT_CHOICE_LABELS,
  canOpenRatification,
  canVote,
  countsByChoice,
  describeOutcome,
  isOverdue,
  latestClosedRatification,
  OPEN_DENY_COPY,
  PASS_RULE_LABELS,
  quorumRequired,
  RATIFICATION_STATUS_LABELS,
  RATIFICATION_WINDOW,
  ratificationStanding,
  ratificationStatusFor,
  summarizeRatification,
  tallyOutcome,
  validateClosesAt,
  VOTE_DENY_COPY,
} from "./ratification";

const tally = (
  yes: number,
  no: number,
  abstain: number,
  passRule: PassRule = "MAJORITY_OF_CAST",
  eligible = 10,
  quorumPercent = 50,
) => tallyOutcome({ eligible, quorumPercent, passRule, yes, no, abstain });

describe("quorumRequired", () => {
  it("rounds up", () => {
    assert.equal(quorumRequired(80, 50), 40);
    assert.equal(quorumRequired(10, 33), 4);
    assert.equal(quorumRequired(7, 50), 4);
  });
  it("handles edges", () => {
    assert.equal(quorumRequired(0, 50), 0);
    assert.equal(quorumRequired(1, 33), 1);
    assert.equal(quorumRequired(1, 1), 1);
    assert.equal(quorumRequired(100, 0), 0);
    assert.equal(quorumRequired(10, 150), 10);
    assert.equal(quorumRequired(10, -20), 0);
  });
});

describe("tallyOutcome", () => {
  it("passes with more yes than no", () => {
    const r = tally(4, 1, 0);
    assert.equal(r.outcome, "PASSED");
    assert.equal(r.cast, 5);
    assert.equal(r.quorumRequired, 5);
    assert.equal(r.quorumMet, true);
  });
  it("fails a tie", () => {
    assert.equal(tally(3, 3, 0).outcome, "FAILED_VOTE");
  });
  it("fails when yes + no is zero", () => {
    assert.equal(tally(0, 0, 8).outcome, "FAILED_VOTE");
    assert.equal(tally(0, 0, 8, "TWO_THIRDS_OF_CAST").outcome, "FAILED_VOTE");
  });
  it("counts abstain toward quorum only", () => {
    assert.equal(tally(1, 0, 4).outcome, "PASSED");
    assert.equal(tally(1, 0, 3).outcome, "FAILED_QUORUM");
    assert.equal(tally(2, 3, 5).outcome, "FAILED_VOTE");
  });
  it("applies the two thirds boundary", () => {
    const rule = "TWO_THIRDS_OF_CAST";
    assert.equal(tally(2, 1, 2, rule).outcome, "PASSED");
    assert.equal(tally(3, 2, 0, rule).outcome, "FAILED_VOTE");
    assert.equal(tally(4, 2, 0, rule).outcome, "PASSED");
  });
  it("lets failed quorum beat the vote result", () => {
    const r = tally(3, 0, 0);
    assert.equal(r.outcome, "FAILED_QUORUM");
    assert.equal(r.quorumMet, false);
  });
  it("handles zero eligible voters", () => {
    assert.equal(tally(0, 0, 0, "MAJORITY_OF_CAST", 0).outcome, "FAILED_VOTE");
  });
});

describe("validateClosesAt", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
  it("exposes the window", () => {
    assert.deepEqual(RATIFICATION_WINDOW, {
      defaultDays: 7,
      minDays: 1,
      maxDays: 60,
    });
  });
  it("accepts the bounds and the default", () => {
    assert.deepEqual(validateClosesAt(days(1), now), { ok: true });
    assert.deepEqual(validateClosesAt(days(7), now), { ok: true });
    assert.deepEqual(validateClosesAt(days(60), now), { ok: true });
  });
  it("rejects too soon and in the past", () => {
    const soon = validateClosesAt(new Date(days(1).getTime() - 1), now);
    assert.equal(soon.ok, false);
    if (!soon.ok) {
      assert.equal(soon.message, "Pick a closing time at least 1 day away.");
    }
    assert.equal(validateClosesAt(days(-3), now).ok, false);
  });
  it("rejects too far", () => {
    const far = validateClosesAt(new Date(days(60).getTime() + 1), now);
    assert.equal(far.ok, false);
    if (!far.ok) assert.match(far.message, /no more than 60 days/);
  });
  it("uses a shorter minimum in dev test mode, keeping the maximum", () => {
    const minMs = 2 * 60_000;
    const at = (ms: number) => new Date(now.getTime() + ms);
    assert.deepEqual(validateClosesAt(at(minMs), now, { minMs }), {
      ok: true,
    });
    const soon = validateClosesAt(at(minMs - 1), now, { minMs });
    assert.equal(soon.ok, false);
    if (!soon.ok) {
      assert.equal(
        soon.message,
        "Pick a closing time at least 2 minutes away.",
      );
    }
    assert.equal(
      validateClosesAt(new Date(days(60).getTime() + 1), now, { minMs }).ok,
      false,
    );
  });
});

describe("ratificationStatusFor", () => {
  it("maps each state", () => {
    assert.equal(ratificationStatusFor(null), "none");
    assert.equal(
      ratificationStatusFor({ status: "OPEN", outcome: null }),
      "open",
    );
    assert.equal(
      ratificationStatusFor({ status: "CLOSED", outcome: "PASSED" }),
      "passed",
    );
    assert.equal(
      ratificationStatusFor({ status: "CLOSED", outcome: "FAILED_QUORUM" }),
      "not_ratified",
    );
    assert.equal(
      ratificationStatusFor({ status: "CLOSED", outcome: "FAILED_VOTE" }),
      "not_ratified",
    );
    assert.equal(
      ratificationStatusFor({ status: "CANCELLED", outcome: null }),
      "cancelled",
    );
  });
});

describe("canOpenRatification", () => {
  const proposal: CanOpenInput["proposal"] = {
    state: "ACCEPTED",
    answerPublishedAt: new Date(),
    publishedAt: new Date(),
    withdrawnAt: null,
    hiddenAt: null,
    isEmendation: false,
  };
  const ok: CanOpenInput = {
    viewer: { id: "u1", role: "ADMIN" },
    process: { ratificationEnabled: true },
    proposal,
    latest: null,
  };
  const reason = (patch: Partial<CanOpenInput>) => {
    const r = canOpenRatification({ ...ok, ...patch });
    return r.ok ? "ok" : r.reason;
  };

  it("allows staff on an eligible proposal", () => {
    assert.deepEqual(canOpenRatification(ok), { ok: true });
    assert.equal(reason({ viewer: { id: "m", role: "MANAGER" } }), "ok");
  });
  it("allows a new vote after a failed or cancelled one", () => {
    assert.equal(
      reason({ latest: { status: "CLOSED", outcome: "FAILED_VOTE" } }),
      "ok",
    );
    assert.equal(
      reason({ latest: { status: "CANCELLED", outcome: null } }),
      "ok",
    );
  });
  it("denies non staff", () => {
    assert.equal(reason({ viewer: null }), "not_staff");
    assert.equal(reason({ viewer: { id: "a", role: "ARTISAN" } }), "not_staff");
  });
  it("denies a disabled process", () => {
    assert.equal(
      reason({ process: { ratificationEnabled: false } }),
      "disabled",
    );
  });
  it("denies proposals that are not eligible", () => {
    assert.equal(
      reason({ proposal: { ...proposal, state: "REJECTED" } }),
      "not_accepted",
    );
    assert.equal(
      reason({ proposal: { ...proposal, answerPublishedAt: null } }),
      "answer_unpublished",
    );
    assert.equal(
      reason({ proposal: { ...proposal, publishedAt: null } }),
      "not_published",
    );
    assert.equal(
      reason({ proposal: { ...proposal, withdrawnAt: new Date() } }),
      "withdrawn",
    );
    assert.equal(
      reason({ proposal: { ...proposal, hiddenAt: new Date() } }),
      "hidden",
    );
    assert.equal(
      reason({ proposal: { ...proposal, isEmendation: true } }),
      "is_emendation",
    );
  });
  it("denies when a vote is open or already passed", () => {
    assert.equal(
      reason({ latest: { status: "OPEN", outcome: null } }),
      "already_open",
    );
    assert.equal(
      reason({ latest: { status: "CLOSED", outcome: "PASSED" } }),
      "already_passed",
    );
  });
  it("has copy for every reason without em dashes", () => {
    for (const text of Object.values(OPEN_DENY_COPY)) {
      assert.ok(text.length > 0);
      assert.ok(!text.includes("—"));
    }
    assert.equal(Object.keys(OPEN_DENY_COPY).length, 10);
  });
});

describe("canVote", () => {
  const now = new Date("2026-01-05T00:00:00Z");
  const open = {
    status: "OPEN" as const,
    closesAt: new Date("2026-01-08T00:00:00Z"),
  };
  it("allows an eligible voter who has not voted", () => {
    assert.deepEqual(
      canVote({ ratification: open, voter: { votedAt: null }, now }),
      { ok: true },
    );
  });
  it("denies when not open", () => {
    assert.deepEqual(
      canVote({
        ratification: { ...open, status: "CLOSED" },
        voter: { votedAt: null },
        now,
      }),
      { ok: false, reason: "closed" },
    );
    assert.deepEqual(
      canVote({
        ratification: { ...open, status: "CANCELLED" },
        voter: { votedAt: null },
        now,
      }),
      { ok: false, reason: "closed" },
    );
  });
  it("denies at or after closesAt", () => {
    assert.deepEqual(
      canVote({
        ratification: open,
        voter: { votedAt: null },
        now: open.closesAt,
      }),
      { ok: false, reason: "closed" },
    );
  });
  it("denies without a voter row", () => {
    assert.deepEqual(canVote({ ratification: open, voter: null, now }), {
      ok: false,
      reason: "not_eligible",
    });
  });
  it("denies a second vote", () => {
    assert.deepEqual(
      canVote({ ratification: open, voter: { votedAt: now }, now }),
      { ok: false, reason: "already_voted" },
    );
  });
  it("has copy for every reason", () => {
    assert.equal(Object.keys(VOTE_DENY_COPY).length, 3);
    for (const text of Object.values(VOTE_DENY_COPY)) {
      assert.ok(!text.includes("—"));
    }
  });
});

describe("labels", () => {
  it("labels choices, rules and statuses", () => {
    assert.equal(BALLOT_CHOICE_LABELS.YES, "Yes");
    assert.equal(BALLOT_CHOICE_LABELS.NO, "No");
    assert.equal(BALLOT_CHOICE_LABELS.ABSTAIN, "Abstain");
    assert.equal(PASS_RULE_LABELS.MAJORITY_OF_CAST, "More yes than no");
    assert.equal(PASS_RULE_LABELS.TWO_THIRDS_OF_CAST, "Two thirds yes");
    assert.deepEqual(RATIFICATION_STATUS_LABELS, {
      none: "No member vote",
      open: "Member vote open",
      passed: "Ratified",
      not_ratified: "Not ratified",
      cancelled: "Vote cancelled",
    });
  });
});

describe("describeOutcome", () => {
  const describeFor = (
    yes: number,
    no: number,
    abstain: number,
    eligible: number,
  ) =>
    describeOutcome({
      ...tallyOutcome({
        eligible,
        quorumPercent: 50,
        passRule: "MAJORITY_OF_CAST",
        yes,
        no,
        abstain,
      }),
      eligible,
      yes,
      no,
      abstain,
    });

  it("describes a passed vote", () => {
    assert.equal(
      describeFor(34, 12, 3, 80),
      "Ratified: 34 yes, 12 no, 3 abstain. 49 of 80 members voted (quorum 40).",
    );
  });
  it("describes a failed vote", () => {
    assert.equal(
      describeFor(10, 20, 10, 80),
      "Not ratified: 10 yes, 20 no, 10 abstain. 40 of 80 members voted (quorum 40).",
    );
  });
  it("describes a failed quorum", () => {
    assert.equal(
      describeFor(10, 5, 5, 80),
      "Not ratified: only 20 of 80 members voted, short of the 40 needed.",
    );
  });
});

describe("latestClosedRatification", () => {
  it("skips open and cancelled re-runs", () => {
    const rows = [
      { id: "c", status: "CANCELLED" as const, outcome: null },
      { id: "o", status: "OPEN" as const, outcome: null },
      { id: "b", status: "CLOSED" as const, outcome: "FAILED_VOTE" as const },
      { id: "a", status: "CLOSED" as const, outcome: "PASSED" as const },
    ];
    assert.equal(latestClosedRatification(rows)?.id, "b");
  });
  it("is null without a closed vote", () => {
    assert.equal(latestClosedRatification([]), null);
    assert.equal(
      latestClosedRatification([{ status: "OPEN" as const, outcome: null }]),
      null,
    );
  });
});

describe("ratificationStanding", () => {
  const enabled = { ratificationEnabled: true };
  it("reports the closed result", () => {
    assert.equal(
      ratificationStanding(enabled, { status: "CLOSED", outcome: "PASSED" }),
      "passed",
    );
    assert.equal(
      ratificationStanding(enabled, {
        status: "CLOSED",
        outcome: "FAILED_QUORUM",
      }),
      "not_ratified",
    );
  });
  it("is null before a vote closes or when votes are off", () => {
    assert.equal(ratificationStanding(enabled, null), null);
    assert.equal(
      ratificationStanding(
        { ratificationEnabled: false },
        { status: "CLOSED", outcome: "FAILED_VOTE" },
      ),
      null,
    );
  });
});

describe("summarizeRatification", () => {
  const row: RatificationRow = {
    id: "r1",
    status: "OPEN",
    outcome: null,
    proposalVersion: 2,
    passRule: "MAJORITY_OF_CAST",
    quorumPercent: 50,
    opensAt: new Date("2026-01-01T00:00:00Z"),
    closesAt: new Date("2026-01-08T00:00:00Z"),
    closedAt: null,
    cancelledAt: null,
    cancelReason: null,
    eligibleCount: 9,
    votedCount: 3,
    // Defensive: even if counts were present they must not leak while open.
    yesCount: 2,
    noCount: 1,
    abstainCount: 0,
  };
  it("never returns tallies or an outcome while open", () => {
    const s = summarizeRatification(row);
    assert.equal(s.tallies, null);
    assert.equal(s.outcome, null);
    assert.equal(s.votedCount, 3);
    assert.equal(s.quorumRequired, 5);
  });
  it("never returns tallies for a cancelled vote", () => {
    const s = summarizeRatification({
      ...row,
      status: "CANCELLED",
      cancelReason: "Wrong text",
    });
    assert.equal(s.tallies, null);
    assert.equal(s.cancelReason, "Wrong text");
  });
  it("returns tallies and outcome once closed", () => {
    const s = summarizeRatification({
      ...row,
      status: "CLOSED",
      outcome: "PASSED",
      noCount: null,
    });
    assert.deepEqual(s.tallies, { yes: 2, no: 0, abstain: 0 });
    assert.equal(s.outcome, "PASSED");
    assert.equal(s.cancelReason, null);
  });
});

describe("isOverdue", () => {
  const closesAt = new Date("2026-01-08T00:00:00Z");
  it("is true for an open vote at or after closesAt", () => {
    assert.equal(isOverdue({ status: "OPEN", closesAt }, closesAt), true);
    assert.equal(
      isOverdue({ status: "OPEN", closesAt }, new Date("2026-01-07T23:59:59Z")),
      false,
    );
  });
  it("is false for closed or cancelled votes", () => {
    const later = new Date("2026-02-01T00:00:00Z");
    assert.equal(isOverdue({ status: "CLOSED", closesAt }, later), false);
    assert.equal(isOverdue({ status: "CANCELLED", closesAt }, later), false);
  });
});

describe("countsByChoice", () => {
  it("maps groups and defaults missing choices to 0", () => {
    assert.deepEqual(
      countsByChoice([
        { choice: "NO", count: 4 },
        { choice: "YES", count: 7 },
      ]),
      { yes: 7, no: 4, abstain: 0 },
    );
    assert.deepEqual(countsByChoice([]), { yes: 0, no: 0, abstain: 0 });
  });
});

/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NOTIFICATION_KINDS } from "../constants";
import {
  notificationCommentId,
  renderNotification,
  UNAVAILABLE_NOTIFICATION,
} from "./copy";

const sample: Record<string, unknown> = {
  actorName: "Rosa",
  proposalTitle: "Shared kiln schedule",
  reference: "AF-KILN-3",
  processTitle: "2027 priorities",
  state: "ACCEPTED",
  targetTitle: "Shared kiln schedule",
  excerpt: "I like this idea",
  emendationReference: "AF-KILN-4",
  meetingTitle: "Spring assembly",
  startsAt: "2027-03-04T23:00:00.000Z",
  code: "ABCD2345",
  phase: "SUPPORTING",
  contentKind: "comment",
  title: "Rude remark",
};

describe("renderNotification", () => {
  it("renders every kind with non-empty copy and no em dashes", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const out = renderNotification(kind, sample);
      assert.ok(out.title.length > 0, kind);
      assert.ok(out.body.length > 0, kind);
      assert.ok(out.ctaLabel.length > 0, kind);
      for (const part of [out.title, out.body, out.ctaLabel]) {
        assert.ok(!part.includes("—"), `${kind}: ${part}`);
      }
    }
  });

  it("survives missing or malformed data", () => {
    for (const kind of NOTIFICATION_KINDS) {
      for (const data of [null, undefined, 42, {}, { state: 7 }]) {
        const out = renderNotification(kind, data);
        assert.ok(out.title.length > 0, kind);
        assert.ok(!out.title.includes("undefined"), kind);
        assert.ok(!out.body.includes("undefined"), kind);
      }
    }
  });

  it("uses the state and phase labels", () => {
    assert.match(
      renderNotification("PROPOSAL_STATE_CHANGED", sample).title,
      /accepted/,
    );
    assert.match(
      renderNotification("PROCESS_PHASE_CHANGED", sample).title,
      /Support/i,
    );
  });

  it("falls back to Someone without an actor", () => {
    assert.match(
      renderNotification("PROPOSAL_ENDORSED", { proposalTitle: "X" }).body,
      /^Someone endorsed/,
    );
  });

  it("renders comment mentions", () => {
    const out = renderNotification("COMMENT_MENTION", sample);
    assert.equal(out.title, "Rosa mentioned you");
    assert.match(
      out.body,
      /In a comment on "Shared kiln schedule": I like this idea/,
    );
    assert.equal(out.ctaLabel, "View comment");
    assert.equal(
      renderNotification("COMMENT_MENTION", {}).title,
      "Someone mentioned you",
    );
  });

  it("renders implementation updates with a status label and clamped progress", () => {
    const out = renderNotification("IMPLEMENTATION_UPDATED", {
      ...sample,
      status: "IN_PROGRESS",
      progress: 42.4,
    });
    assert.equal(out.title, 'Progress update on "Shared kiln schedule"');
    assert.equal(out.body, "AF-KILN-3 is 42% complete. Status: In progress.");
    assert.equal(out.ctaLabel, "View progress");
    assert.match(
      renderNotification("IMPLEMENTATION_UPDATED", {
        status: "CANCELLED",
        progress: 250,
      }).body,
      /100% complete\. Status: Cancelled\./,
    );
    assert.match(
      renderNotification("IMPLEMENTATION_UPDATED", {
        progress: -5,
        status: "ODD",
      }).body,
      /^This proposal is 0% complete\. Status: ODD\./,
    );
  });

  it("renders implementation updates with missing data", () => {
    const out = renderNotification("IMPLEMENTATION_UPDATED", null);
    assert.equal(out.title, "Progress update on an item");
    assert.equal(out.body, "This proposal is 0% complete. Status: Unknown.");
  });

  it("renders the opening of a member vote", () => {
    const out = renderNotification("RATIFICATION_OPENED", {
      ...sample,
      closesAt: "2027-03-04T23:00:00.000Z",
    });
    assert.equal(out.title, 'Member vote open on "Shared kiln schedule"');
    assert.equal(
      out.body,
      "Vote yes, no or abstain on AF-KILN-3 before Mar 4, 2027. Your vote is secret.",
    );
    assert.equal(out.ctaLabel, "Vote now");
  });

  it("falls back when the vote closing date is missing or invalid", () => {
    for (const closesAt of [undefined, "", "not a date", 12]) {
      assert.match(
        renderNotification("RATIFICATION_OPENED", {
          proposalTitle: "X",
          reference: "AF-1",
          closesAt,
        }).body,
        /^Vote yes, no or abstain on AF-1 before the closing date\./,
      );
    }
  });

  it("renders the result of a passed member vote", () => {
    const out = renderNotification("RATIFICATION_CLOSED", {
      ...sample,
      outcome: "PASSED",
      yes: 12,
      no: 3,
      abstain: 1,
    });
    assert.equal(out.title, 'Member vote result for "Shared kiln schedule"');
    assert.equal(out.body, "AF-KILN-3 was ratified: 12 yes, 3 no, 1 abstain.");
    assert.equal(out.ctaLabel, "See the result");
  });

  it("renders the result of a vote that failed for lack of quorum", () => {
    const out = renderNotification("RATIFICATION_CLOSED", {
      ...sample,
      outcome: "FAILED_QUORUM",
      yes: 2,
      no: 0,
      abstain: 0,
    });
    assert.equal(
      out.body,
      "AF-KILN-3 was not ratified because too few members voted.",
    );
    assert.equal(out.ctaLabel, "See the result");
  });

  it("renders the result of a vote that failed on the count", () => {
    const out = renderNotification("RATIFICATION_CLOSED", {
      ...sample,
      outcome: "FAILED_VOTE",
      yes: 4,
      no: 9,
      abstain: 2,
    });
    assert.equal(
      out.body,
      "AF-KILN-3 was not ratified: 4 yes, 9 no, 2 abstain.",
    );
  });

  it("renders a generic closed message for an unknown outcome", () => {
    const out = renderNotification("RATIFICATION_CLOSED", {
      ...sample,
      outcome: "SOMETHING_ELSE",
    });
    assert.equal(out.body, "The member vote on AF-KILN-3 has closed.");
  });

  it("renders member vote notifications with missing or null data", () => {
    for (const kind of [
      "RATIFICATION_OPENED",
      "RATIFICATION_CLOSED",
    ] as const) {
      for (const data of [null, undefined, 42, {}]) {
        const out = renderNotification(kind, data);
        assert.ok(out.title.length > 0, kind);
        assert.ok(out.body.length > 0, kind);
        assert.ok(!out.body.includes("undefined"), kind);
        assert.ok(!out.body.includes("NaN"), kind);
      }
    }
    const closed = renderNotification("RATIFICATION_CLOSED", null);
    assert.equal(closed.title, "Member vote result for an item");
    assert.equal(closed.body, "The member vote on this proposal has closed.");
    const opened = renderNotification("RATIFICATION_OPENED", null);
    assert.equal(opened.title, "Member vote open on an item");
    assert.match(opened.body, /before the closing date\./);
  });
});

describe("notificationCommentId", () => {
  it("reads the comment id from stored data", () => {
    assert.equal(
      notificationCommentId({ commentId: "c1", excerpt: "x" }),
      "c1",
    );
  });

  it("returns null for rows without one", () => {
    assert.equal(notificationCommentId({ excerpt: "x" }), null);
    assert.equal(notificationCommentId({ commentId: "" }), null);
    assert.equal(notificationCommentId(null), null);
    assert.equal(notificationCommentId("text"), null);
  });
});

describe("UNAVAILABLE_NOTIFICATION", () => {
  it("has no em dashes", () => {
    const all = Object.values(UNAVAILABLE_NOTIFICATION).join(" ");
    assert.ok(!all.includes("\u2014"));
  });
});

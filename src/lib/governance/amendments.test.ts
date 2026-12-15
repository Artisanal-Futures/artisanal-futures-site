/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  allowedReactions,
  amendmentStateLabel,
  amendmentVisible,
  isPromotable,
  isPublicAmendmentState,
} from "./amendments";
import { AMENDMENT_STATES } from "./constants";

describe("amendmentVisible", () => {
  it("shows everyone the amendment when visibility is ALL", () => {
    assert.equal(amendmentVisible("ALL", null, "amender", false), true);
    assert.equal(amendmentVisible("ALL", "someone", "amender", false), true);
  });

  it("limits PARTICIPANTS visibility to the amender and staff", () => {
    assert.equal(amendmentVisible("PARTICIPANTS", null, "amender", false), false);
    assert.equal(amendmentVisible("PARTICIPANTS", "other", "amender", false), false);
    assert.equal(amendmentVisible("PARTICIPANTS", "amender", "amender", false), true);
    assert.equal(amendmentVisible("PARTICIPANTS", "staff", "amender", true), true);
  });

  it("lets the amended proposal's author see PARTICIPANTS amendments", () => {
    assert.equal(
      amendmentVisible("PARTICIPANTS", "owner", "amender", false, "owner"),
      true,
    );
    assert.equal(
      amendmentVisible("PARTICIPANTS", "other", "amender", false, "owner"),
      false,
    );
    assert.equal(
      amendmentVisible("PARTICIPANTS", null, "amender", false, null),
      false,
    );
  });
});

describe("allowedReactions", () => {
  it("only allows reacting while the amendment waits for a response", () => {
    for (const state of AMENDMENT_STATES) {
      assert.deepEqual(
        allowedReactions(state),
        state === "EVALUATING" ? ["accept", "reject"] : [],
      );
    }
  });
});

describe("isPromotable", () => {
  it("is true only for rejected amendments not yet promoted", () => {
    assert.equal(isPromotable({ state: "REJECTED", promotedProposalId: null }), true);
    assert.equal(isPromotable({ state: "REJECTED", promotedProposalId: "p1" }), false);
    for (const state of AMENDMENT_STATES.filter((s) => s !== "REJECTED")) {
      assert.equal(isPromotable({ state, promotedProposalId: null }), false);
    }
  });
});

describe("isPublicAmendmentState", () => {
  it("keeps drafts private", () => {
    assert.equal(isPublicAmendmentState("DRAFT"), false);
    assert.equal(isPublicAmendmentState("EVALUATING"), true);
    assert.equal(isPublicAmendmentState("WITHDRAWN"), true);
  });
});

describe("amendmentStateLabel", () => {
  it("has copy for every state without em dashes", () => {
    for (const state of AMENDMENT_STATES) {
      const label = amendmentStateLabel(state);
      assert.ok(label.length > 0);
      assert.ok(!label.includes("—"));
    }
  });
});

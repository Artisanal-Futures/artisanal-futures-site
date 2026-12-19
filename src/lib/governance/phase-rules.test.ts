/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GOVERNANCE_PHASES, type GovernancePhase } from "./constants";
import {
  canTransition,
  getEffectiveRules,
  isForwardTransition,
  nextPhase,
  PHASE_RULES,
  type PhaseRules,
  phaseLabel,
  type ProcessSwitches,
} from "./phase-rules";

// The approved matrix, phase order DRAFT, COLLECTING, SUPPORTING, EVALUATING, CLOSED.
const MATRIX: Record<keyof PhaseRules, [boolean, boolean, boolean, boolean, boolean]> = {
  publiclyVisible: [false, true, true, true, true],
  createProposals: [false, true, false, false, false],
  officialProposals: [false, true, true, true, false],
  authorEdit: [false, true, true, false, false],
  withdraw: [false, true, true, true, false],
  supports: [false, false, true, false, false],
  supportCountsVisible: [false, true, true, true, true],
  endorsements: [false, true, true, false, false],
  commentsOpen: [false, true, true, true, false],
  createAmendments: [false, true, false, false, false],
  reactToAmendments: [false, true, true, false, false],
  promoteAmendments: [false, true, false, false, false],
  valuation: [false, true, true, true, true],
  publishAnswers: [false, false, false, true, true],
  answersVisible: [false, true, true, true, true],
};

const allOn = (phase: GovernancePhase): ProcessSwitches => ({
  phase,
  endorsementsEnabled: true,
  commentsEnabled: true,
  amendmentsEnabled: true,
  officialProposalsEnabled: true,
  hideSupportCountsDuringSupporting: false,
});

describe("phase rules", () => {
  describe("defaults match the approved matrix", () => {
    for (const [rule, row] of Object.entries(MATRIX)) {
      it(rule, () => {
        GOVERNANCE_PHASES.forEach((phase, i) => {
          assert.equal(
            PHASE_RULES[phase][rule as keyof PhaseRules],
            row[i],
            `${rule} in ${phase}`,
          );
        });
      });
    }
  });

  it("with every switch on, effective rules equal the defaults", () => {
    for (const phase of GOVERNANCE_PHASES) {
      assert.deepEqual(getEffectiveRules(allOn(phase)), PHASE_RULES[phase]);
    }
  });

  it("switches turn their rules off in every phase", () => {
    for (const phase of GOVERNANCE_PHASES) {
      const rules = getEffectiveRules({
        ...allOn(phase),
        endorsementsEnabled: false,
        commentsEnabled: false,
        amendmentsEnabled: false,
        officialProposalsEnabled: false,
      });
      assert.equal(rules.endorsements, false);
      assert.equal(rules.commentsOpen, false);
      assert.equal(rules.createAmendments, false);
      assert.equal(rules.reactToAmendments, false);
      assert.equal(rules.promoteAmendments, false);
      assert.equal(rules.officialProposals, false);
      // Untouched rules keep their defaults.
      assert.equal(rules.supports, PHASE_RULES[phase].supports);
      assert.equal(rules.createProposals, PHASE_RULES[phase].createProposals);
    }
  });

  it("hidden support counts apply only while collecting and supporting", () => {
    const hidden = (phase: GovernancePhase) =>
      getEffectiveRules({ ...allOn(phase), hideSupportCountsDuringSupporting: true })
        .supportCountsVisible;
    assert.equal(hidden("COLLECTING"), false);
    assert.equal(hidden("SUPPORTING"), false);
    assert.equal(hidden("EVALUATING"), true);
    assert.equal(hidden("CLOSED"), true);
  });

  it("nextPhase walks the fixed order", () => {
    assert.equal(nextPhase("DRAFT"), "COLLECTING");
    assert.equal(nextPhase("EVALUATING"), "CLOSED");
    assert.equal(nextPhase("CLOSED"), null);
  });

  it("isForwardTransition", () => {
    assert.equal(isForwardTransition("COLLECTING", "EVALUATING"), true);
    assert.equal(isForwardTransition("EVALUATING", "SUPPORTING"), false);
  });

  describe("canTransition", () => {
    it("rejects staying in the same phase", () => {
      assert.deepEqual(canTransition("COLLECTING", "COLLECTING", { publishedCount: 0 }), {
        ok: false,
        reason: "same_phase",
      });
    });
    it("allows moving back to DRAFT only with no published proposals", () => {
      assert.deepEqual(canTransition("COLLECTING", "DRAFT", { publishedCount: 0 }), { ok: true });
      assert.deepEqual(canTransition("COLLECTING", "DRAFT", { publishedCount: 1 }), {
        ok: false,
        reason: "has_published_proposals",
      });
    });
    it("allows jumping forward and backward between public phases", () => {
      assert.deepEqual(canTransition("DRAFT", "CLOSED", { publishedCount: 0 }), { ok: true });
      assert.deepEqual(canTransition("CLOSED", "SUPPORTING", { publishedCount: 9 }), { ok: true });
    });
  });

  it("labels every phase without em dashes", () => {
    for (const phase of GOVERNANCE_PHASES) {
      assert.ok(phaseLabel(phase).length > 0);
      assert.ok(!phaseLabel(phase).includes("—"));
    }
  });
});

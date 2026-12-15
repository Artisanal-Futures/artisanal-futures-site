/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACTION_GROUP_LABELS,
  ACTION_LABELS,
  actionGroup,
  describeAction,
  excerptForLog,
  GOVERNANCE_ACTIONS,
  isGovernanceAction,
  PROCESS_FIELD_LABELS,
} from "./activity-log";

describe("action registry", () => {
  it("has no duplicates", () => {
    assert.equal(new Set(GOVERNANCE_ACTIONS).size, GOVERNANCE_ACTIONS.length);
  });

  it("gives every action a label and a group", () => {
    for (const action of GOVERNANCE_ACTIONS) {
      assert.ok(ACTION_LABELS[action], action);
      assert.ok(ACTION_GROUP_LABELS[actionGroup(action)], action);
    }
  });

  it("groups categories, members and check-ins", () => {
    assert.equal(actionGroup("category.reorder"), "process");
    assert.equal(actionGroup("user.block"), "member");
    assert.equal(actionGroup("meeting.check_in_undo"), "meeting");
  });

  it("groups member votes together", () => {
    assert.equal(actionGroup("ratification.open"), "ratification");
    assert.equal(actionGroup("ratification.close"), "ratification");
    assert.equal(actionGroup("ratification.cancel"), "ratification");
    assert.equal(ACTION_GROUP_LABELS.ratification, "Member votes");
  });

  it("recognises actions", () => {
    assert.equal(isGovernanceAction("process.create"), true);
    assert.equal(isGovernanceAction("nope"), false);
  });
});

describe("describeAction", () => {
  it("describes a phase change with phase labels", () => {
    assert.equal(
      describeAction(
        {
          action: "process.phase_change",
          actorId: "u1",
          data: {
            processTitle: "Budget 2027",
            from: "COLLECTING",
            to: "SUPPORTING",
          },
        },
        "Ana",
      ),
      'Ana moved "Budget 2027" from Collecting proposals to Supporting proposals.',
    );
  });

  it("shows raw phase strings when unknown", () => {
    const text = describeAction(
      {
        action: "process.phase_change",
        actorId: "u1",
        data: { processTitle: "P", from: "X", to: "Y" },
      },
      "Ana",
    );
    assert.match(text, /from X to Y/);
  });

  it("names the actor for system entries", () => {
    assert.match(
      describeAction(
        { action: "moderation.auto_hide", actorId: null, data: null },
        null,
      ),
      /^Automatic \(report threshold\) hid/,
    );
    assert.match(
      describeAction(
        { action: "process.update", actorId: null, data: null },
        null,
      ),
      /^System /,
    );
  });

  it("falls back for deleted actors", () => {
    assert.match(
      describeAction(
        {
          action: "meeting.close",
          actorId: "gone",
          data: { meetingTitle: "M" },
        },
        null,
      ),
      /^Former member closed meeting "M"\.$/,
    );
  });

  it("never throws on missing or garbled data", () => {
    for (const action of GOVERNANCE_ACTIONS) {
      for (const data of [
        null,
        undefined,
        "text",
        42,
        [],
        { a: 1 },
        { processTitle: 5, changes: "x", count: "y", from: 1 },
      ]) {
        const text = describeAction({ action, actorId: "u", data }, "Ana");
        assert.equal(typeof text, "string");
        assert.ok(text.startsWith("Ana "));
      }
    }
  });

  it("labels process field changes and falls back to raw names", () => {
    assert.equal(
      describeAction(
        {
          action: "process.update",
          actorId: "u1",
          data: {
            processTitle: "Test governance process",
            changes: ["editWindowMinutes", "commentsEnabled", "mystery"],
          },
        },
        "Andrew Hunn",
      ),
      'Andrew Hunn updated "Test governance process" (edit window, comments, mystery).',
    );
  });

  it("labels every process column", () => {
    assert.equal(
      PROCESS_FIELD_LABELS.proposalBodyMaxChars,
      "maximum proposal length",
    );
    assert.equal(
      PROCESS_FIELD_LABELS.collectingStartsAt,
      "collecting start date",
    );
    for (const label of Object.values(PROCESS_FIELD_LABELS)) {
      assert.match(label, /^[a-z]/);
    }
  });

  it("describes member votes without any ballot detail", () => {
    const ref = {
      proposalTitle: "Shared kiln",
      reference: "AF-P-3",
      ratificationId: "r1",
    };
    assert.equal(
      describeAction(
        {
          action: "ratification.open",
          actorId: "u1",
          data: { ...ref, closesAt: "2027-01-08T00:00:00.000Z", eligible: 12 },
        },
        "Ana",
      ),
      'Ana opened a member vote on "Shared kiln" (AF-P-3).',
    );
    assert.equal(
      describeAction(
        {
          action: "ratification.close",
          actorId: null,
          data: {
            ...ref,
            outcome: "FAILED_QUORUM",
            tallies: { yes: 1, no: 0, abstain: 0 },
          },
        },
        null,
      ),
      'System closed the member vote on "Shared kiln" (AF-P-3) (not ratified).',
    );
    assert.match(
      describeAction(
        {
          action: "ratification.close",
          actorId: null,
          data: { ...ref, outcome: "PASSED" },
        },
        null,
      ),
      /\(ratified\)\.$/,
    );
    assert.equal(
      describeAction(
        {
          action: "ratification.cancel",
          actorId: "u1",
          data: { ...ref, reason: "Wrong text attached" },
        },
        "Ana",
      ),
      'Ana cancelled the member vote on "Shared kiln" (AF-P-3) (reason: "Wrong text attached").',
    );
  });

  it("labels the member vote process settings", () => {
    assert.equal(PROCESS_FIELD_LABELS.ratificationEnabled, "member votes");
    assert.equal(
      PROCESS_FIELD_LABELS.ratificationQuorumPercent,
      "member vote quorum",
    );
  });

  it("handles unknown actions generically", () => {
    assert.equal(
      describeAction({ action: "foo.bar", actorId: "u", data: null }, "Ana"),
      "Ana performed foo.bar.",
    );
  });
});

describe("excerptForLog", () => {
  it("passes short input through, collapsing whitespace", () => {
    assert.equal(excerptForLog("a  b\n c"), "a b c");
  });

  it("truncates on a word boundary with an ellipsis", () => {
    const out = excerptForLog("alpha beta gamma delta", 12);
    assert.equal(out, "alpha beta…");
  });
});

/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type Ability,
  canAmend,
  canCancelRegistration,
  canComment,
  canCreateOfficialProposal,
  canCreateProposal,
  canDeleteComment,
  canEditComment,
  canEditProposal,
  canEndorse,
  canFollow,
  canUnfollow,
  canPromoteAmendment,
  canPublishAnswer,
  canReactToAmendment,
  canRegister,
  canReply,
  canReport,
  canSupport,
  canUnsupport,
  canValuate,
  canWithdraw,
  canWithdrawAmendment,
  type DenyReason,
  denyMessage,
  type MeetingForAbilities,
  type ProcessForAbilities,
  type ProposalForAbilities,
  type Viewer,
} from "./abilities";
import { BLOCKED_PARTICIPATION_MESSAGE } from "./blocking";
import {
  GOVERNANCE_PHASES,
  GOVERNANCE_ROLES,
  type GovernancePhase,
  type GovernanceRole,
  MAX_COMMENT_DEPTH,
} from "./constants";

const NOW = new Date("2026-12-14T12:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

const process = (
  phase: GovernancePhase,
  overrides: Partial<ProcessForAbilities> = {},
): ProcessForAbilities => ({
  phase,
  endorsementsEnabled: true,
  commentsEnabled: true,
  amendmentsEnabled: true,
  officialProposalsEnabled: true,
  hideSupportCountsDuringSupporting: false,
  proposalLimitPerUser: null,
  editWindowMinutes: 15,
  supportLimitPerUser: null,
  supportThreshold: null,
  canAccumulateBeyondThreshold: true,
  ...overrides,
});

const viewer = (role: GovernanceRole, id = "viewer"): Viewer => ({ id, role });

const proposal = (
  overrides: Partial<ProposalForAbilities> = {},
): ProposalForAbilities => ({
  authorId: "author",
  publishedAt: minutesAgo(5),
  withdrawnAt: null,
  hiddenAt: null,
  state: "NOT_ANSWERED",
  supportsCount: 0,
  isEmendation: false,
  isOfficial: false,
  meetingId: null,
  ...overrides,
});

const ok = (a: Ability) => a.ok;
const reason = (a: Ability): DenyReason | null => (a.ok ? null : a.reason);

const PARTICIPANTS: GovernanceRole[] = ["USER", "ADMIN", "ARTISAN", "DRIVER", "MANAGER"];
const AUTHORS: GovernanceRole[] = ["ADMIN", "ARTISAN"];

/** Assert `check(role, phase)` is ok exactly for allowed roles in allowed phases. */
function matrix(
  check: (role: GovernanceRole, phase: GovernancePhase) => Ability,
  roles: GovernanceRole[],
  phases: GovernancePhase[],
) {
  for (const phase of GOVERNANCE_PHASES) {
    for (const role of GOVERNANCE_ROLES) {
      const expected = roles.includes(role) && phases.includes(phase);
      assert.equal(ok(check(role, phase)), expected, `${role} in ${phase}`);
    }
  }
}

describe("abilities: signed out", () => {
  it("every participant action asks to sign in", () => {
    const p = process("SUPPORTING");
    for (const result of [
      canCreateProposal(null, p, { authoredCount: 0 }),
      canSupport(null, p, proposal(), { supported: false, userSupportsInProcess: 0 }),
      canEndorse(null, p, proposal()),
      canFollow(null),
      canComment(null, { commentsOpen: true }),
      canValuate(null, p),
      canPublishAnswer(null, p),
      canReport(null, { authorId: "x" }, { alreadyReported: false }),
    ]) {
      assert.equal(reason(result), "sign_in");
    }
  });

  it("GUEST gets the guest reason", () => {
    assert.equal(reason(canFollow(viewer("GUEST"))), "guest_account");
  });
});

describe("abilities: phase x role matrix", () => {
  it("canCreateProposal: ARTISAN and ADMIN while collecting", () => {
    matrix(
      (role, phase) => canCreateProposal(viewer(role), process(phase), { authoredCount: 0 }),
      AUTHORS,
      ["COLLECTING"],
    );
  });

  it("canCreateOfficialProposal: ADMIN while collecting, supporting, evaluating", () => {
    matrix(
      (role, phase) => canCreateOfficialProposal(viewer(role), process(phase)),
      ["ADMIN"],
      ["COLLECTING", "SUPPORTING", "EVALUATING"],
    );
  });

  it("canSupport: participants while supporting", () => {
    matrix(
      (role, phase) =>
        canSupport(viewer(role), process(phase), proposal(), {
          supported: false,
          userSupportsInProcess: 0,
        }),
      PARTICIPANTS,
      ["SUPPORTING"],
    );
  });

  it("canEndorse: participants while collecting and supporting", () => {
    matrix(
      (role, phase) => canEndorse(viewer(role), process(phase), proposal()),
      PARTICIPANTS,
      ["COLLECTING", "SUPPORTING"],
    );
  });

  it("canComment: participants while comments are open by phase", () => {
    matrix(
      (role, phase) => {
        const rulesOpen = ["COLLECTING", "SUPPORTING", "EVALUATING"].includes(phase);
        return canComment(viewer(role), { commentsOpen: rulesOpen });
      },
      PARTICIPANTS,
      ["COLLECTING", "SUPPORTING", "EVALUATING"],
    );
  });

  it("canAmend: ARTISAN and ADMIN while collecting, not on own proposal", () => {
    matrix(
      (role, phase) => canAmend(viewer(role), process(phase), proposal()),
      AUTHORS,
      ["COLLECTING"],
    );
  });

  it("canValuate: staff in every public phase", () => {
    matrix(
      (role, phase) => canValuate(viewer(role), process(phase)),
      ["ADMIN", "MANAGER"],
      ["COLLECTING", "SUPPORTING", "EVALUATING", "CLOSED"],
    );
  });

  it("canPublishAnswer: ADMIN while evaluating or closed", () => {
    matrix(
      (role, phase) => canPublishAnswer(viewer(role), process(phase)),
      ["ADMIN"],
      ["EVALUATING", "CLOSED"],
    );
  });

  it("canEditProposal: author while collecting and supporting", () => {
    matrix(
      (role, phase) =>
        canEditProposal(viewer(role, "author"), process(phase), proposal(), NOW),
      PARTICIPANTS,
      ["COLLECTING", "SUPPORTING"],
    );
  });

  it("canWithdraw: author while collecting, supporting, evaluating", () => {
    matrix(
      (role, phase) => canWithdraw(viewer(role, "author"), process(phase), proposal()),
      PARTICIPANTS,
      ["COLLECTING", "SUPPORTING", "EVALUATING"],
    );
  });
});

describe("abilities: proposals", () => {
  const collecting = process("COLLECTING");

  it("proposal limit", () => {
    const p = process("COLLECTING", { proposalLimitPerUser: 2 });
    assert.ok(ok(canCreateProposal(viewer("ARTISAN"), p, { authoredCount: 1 })));
    assert.equal(
      reason(canCreateProposal(viewer("ARTISAN"), p, { authoredCount: 2 })),
      "proposal_limit_reached",
    );
  });

  it("USER and MANAGER cannot author", () => {
    assert.equal(
      reason(canCreateProposal(viewer("USER"), collecting, { authoredCount: 0 })),
      "not_author_role",
    );
    assert.equal(
      reason(canCreateProposal(viewer("MANAGER"), collecting, { authoredCount: 0 })),
      "not_author_role",
    );
  });

  describe("edit", () => {
    const author = viewer("ARTISAN", "author");
    it("only the author", () => {
      assert.equal(
        reason(canEditProposal(viewer("ADMIN"), collecting, proposal(), NOW)),
        "not_owner",
      );
    });
    it("closes when the edit window passes", () => {
      assert.equal(
        reason(
          canEditProposal(author, collecting, proposal({ publishedAt: minutesAgo(16) }), NOW),
        ),
        "edit_window_expired",
      );
    });
    it("no limit when the window is null", () => {
      assert.ok(
        ok(
          canEditProposal(
            author,
            process("COLLECTING", { editWindowMinutes: null }),
            proposal({ publishedAt: minutesAgo(10_000) }),
            NOW,
          ),
        ),
      );
    });
    it("blocked once answered", () => {
      assert.equal(
        reason(canEditProposal(author, collecting, proposal({ state: "EVALUATING" }), NOW)),
        "already_answered",
      );
    });
    it("blocked when withdrawn or hidden", () => {
      assert.equal(
        reason(canEditProposal(author, collecting, proposal({ withdrawnAt: NOW }), NOW)),
        "withdrawn",
      );
      assert.equal(
        reason(canEditProposal(author, collecting, proposal({ hiddenAt: NOW }), NOW)),
        "hidden",
      );
    });
  });

  describe("withdraw", () => {
    const author = viewer("ARTISAN", "author");
    it("not once it has supports", () => {
      assert.equal(
        reason(canWithdraw(author, collecting, proposal({ supportsCount: 1 }))),
        "has_supports",
      );
    });
    it("not for amendments", () => {
      assert.equal(
        reason(canWithdraw(author, collecting, proposal({ isEmendation: true }))),
        "is_emendation",
      );
    });
    it("not before publishing", () => {
      assert.equal(
        reason(canWithdraw(author, collecting, proposal({ publishedAt: null }))),
        "not_published",
      );
    });
  });

  describe("support", () => {
    const user = viewer("USER");
    const base = { supported: false, userSupportsInProcess: 0 };
    it("support limit", () => {
      const p = process("SUPPORTING", { supportLimitPerUser: 3 });
      assert.ok(ok(canSupport(user, p, proposal(), { ...base, userSupportsInProcess: 2 })));
      assert.equal(
        reason(canSupport(user, p, proposal(), { ...base, userSupportsInProcess: 3 })),
        "support_limit_reached",
      );
    });
    it("threshold blocks only when accumulation is off", () => {
      const blocking = process("SUPPORTING", {
        supportThreshold: 10,
        canAccumulateBeyondThreshold: false,
      });
      const accumulating = process("SUPPORTING", { supportThreshold: 10 });
      const full = proposal({ supportsCount: 10 });
      assert.equal(reason(canSupport(user, blocking, full, base)), "threshold_reached");
      assert.ok(ok(canSupport(user, accumulating, full, base)));
      assert.ok(ok(canSupport(user, blocking, proposal({ supportsCount: 9 }), base)));
    });
    it("already supported, amendments, rejected", () => {
      const p = process("SUPPORTING");
      assert.equal(
        reason(canSupport(user, p, proposal(), { ...base, supported: true })),
        "already_supported",
      );
      assert.equal(
        reason(canSupport(user, p, proposal({ isEmendation: true }), base)),
        "is_emendation",
      );
      assert.equal(
        reason(canSupport(user, p, proposal({ state: "REJECTED" }), base)),
        "rejected",
      );
    });
    it("unsupport needs an existing support during supporting", () => {
      assert.ok(ok(canUnsupport(user, process("SUPPORTING"), { supported: true })));
      assert.equal(
        reason(canUnsupport(user, process("SUPPORTING"), { supported: false })),
        "not_supported",
      );
      assert.equal(
        reason(canUnsupport(user, process("EVALUATING"), { supported: true })),
        "phase",
      );
    });
  });

  it("endorsement switch", () => {
    assert.equal(
      reason(
        canEndorse(viewer("USER"), process("COLLECTING", { endorsementsEnabled: false }), proposal()),
      ),
      "phase",
    );
  });
});

describe("abilities: comments", () => {
  const open = { commentsOpen: true };
  const comment = {
    authorId: "viewer",
    depth: 0,
    deletedAt: null,
    hiddenAt: null,
  };

  it("replies stop at the maximum depth", () => {
    assert.ok(ok(canReply(viewer("USER"), open, { ...comment, depth: MAX_COMMENT_DEPTH - 1 })));
    assert.equal(
      reason(canReply(viewer("USER"), open, { ...comment, depth: MAX_COMMENT_DEPTH })),
      "max_depth",
    );
  });

  it("cannot reply to removed comments", () => {
    assert.equal(
      reason(canReply(viewer("USER"), open, { ...comment, deletedAt: NOW })),
      "comment_removed",
    );
  });

  it("edit needs the author and open comments", () => {
    assert.ok(ok(canEditComment(viewer("USER"), open, comment)));
    assert.equal(
      reason(canEditComment(viewer("USER", "other"), open, comment)),
      "not_owner",
    );
    assert.equal(
      reason(canEditComment(viewer("USER"), { commentsOpen: false }, comment)),
      "phase",
    );
  });

  it("delete is allowed even when comments are closed", () => {
    assert.ok(ok(canDeleteComment(viewer("USER"), comment)));
    assert.equal(
      reason(canDeleteComment(viewer("USER"), { ...comment, deletedAt: NOW })),
      "comment_removed",
    );
  });
});

describe("abilities: amendments", () => {
  const collecting = process("COLLECTING");
  const pending = {
    amenderId: "amender",
    state: "EVALUATING" as const,
    promotedProposalId: null,
    emendation: { hiddenAt: null },
  };
  const hiddenEmendation = { hiddenAt: NOW };

  it("cannot amend your own proposal or an amendment", () => {
    assert.equal(
      reason(canAmend(viewer("ARTISAN", "author"), collecting, proposal())),
      "own_proposal",
    );
    assert.equal(
      reason(canAmend(viewer("ARTISAN"), collecting, proposal({ isEmendation: true }))),
      "is_emendation",
    );
  });

  it("amendments switch", () => {
    assert.equal(
      reason(
        canAmend(viewer("ARTISAN"), process("COLLECTING", { amendmentsEnabled: false }), proposal()),
      ),
      "phase",
    );
  });

  it("the amended proposal's author reacts", () => {
    assert.ok(ok(canReactToAmendment(viewer("USER", "author"), collecting, proposal(), pending)));
    assert.equal(
      reason(canReactToAmendment(viewer("ADMIN"), collecting, proposal(), pending)),
      "not_amendable_owner",
    );
  });

  it("ADMIN reacts for official and meeting-born proposals", () => {
    for (const p of [proposal({ isOfficial: true }), proposal({ meetingId: "m1" })]) {
      assert.ok(ok(canReactToAmendment(viewer("ADMIN"), collecting, p, pending)));
      assert.equal(
        reason(canReactToAmendment(viewer("MANAGER"), collecting, p, pending)),
        "not_amendable_owner",
      );
    }
  });

  it("reacting requires a pending amendment and the right phase", () => {
    assert.equal(
      reason(
        canReactToAmendment(viewer("USER", "author"), collecting, proposal(), {
          ...pending,
          state: "ACCEPTED",
        }),
      ),
      "amendment_not_pending",
    );
    assert.equal(
      reason(canReactToAmendment(viewer("USER", "author"), process("EVALUATING"), proposal(), pending)),
      "phase",
    );
  });

  it("reacting is refused while either proposal is hidden or the original is withdrawn", () => {
    const author = viewer("USER", "author");
    assert.equal(
      reason(
        canReactToAmendment(author, collecting, proposal(), {
          ...pending,
          emendation: hiddenEmendation,
        }),
      ),
      "hidden",
    );
    assert.equal(
      reason(canReactToAmendment(author, collecting, proposal({ hiddenAt: NOW }), pending)),
      "hidden",
    );
    assert.equal(
      reason(canReactToAmendment(author, collecting, proposal({ withdrawnAt: NOW }), pending)),
      "withdrawn",
    );
  });

  it("a hidden amendment cannot be promoted", () => {
    const rejected = { ...pending, state: "REJECTED" as const, emendation: hiddenEmendation };
    assert.equal(
      reason(canPromoteAmendment(viewer("ARTISAN", "amender"), collecting, rejected)),
      "hidden",
    );
  });

  it("promote: amender, rejected, once, while collecting", () => {
    const rejected = { ...pending, state: "REJECTED" as const };
    const amender = viewer("ARTISAN", "amender");
    assert.ok(ok(canPromoteAmendment(amender, collecting, rejected)));
    assert.equal(reason(canPromoteAmendment(amender, collecting, pending)), "amendment_not_rejected");
    assert.equal(
      reason(canPromoteAmendment(amender, collecting, { ...rejected, promotedProposalId: "p2" })),
      "already_promoted",
    );
    assert.equal(
      reason(canPromoteAmendment(viewer("ARTISAN"), collecting, rejected)),
      "not_owner",
    );
    assert.equal(
      reason(canPromoteAmendment(amender, process("SUPPORTING"), rejected)),
      "phase",
    );
  });

  it("withdraw: only the amender, only while pending", () => {
    const amender = viewer("ARTISAN", "amender");
    assert.ok(ok(canWithdrawAmendment(amender, pending)));
    assert.equal(reason(canWithdrawAmendment(viewer("ADMIN"), pending)), "not_owner");
    assert.equal(
      reason(canWithdrawAmendment(amender, { ...pending, state: "REJECTED" })),
      "amendment_not_pending",
    );
    assert.equal(reason(canWithdrawAmendment(null, pending)), "sign_in");
  });
});

describe("abilities: meetings", () => {
  const meeting = (overrides: Partial<MeetingForAbilities> = {}): MeetingForAbilities => ({
    publishedAt: minutesAgo(60),
    hiddenAt: null,
    startsAt: new Date(NOW.getTime() + 86_400_000),
    registrationsEnabled: true,
    capacity: 2,
    registrationsCount: 0,
    ...overrides,
  });
  const ctx = { registered: false, now: NOW };

  it("registers participants while seats remain", () => {
    assert.ok(ok(canRegister(viewer("USER"), meeting(), ctx)));
    assert.equal(reason(canRegister(viewer("GUEST"), meeting(), ctx)), "guest_account");
    assert.equal(
      reason(canRegister(viewer("USER"), meeting({ registrationsCount: 2 }), ctx)),
      "meeting_full",
    );
    assert.ok(ok(canRegister(viewer("USER"), meeting({ capacity: null, registrationsCount: 99 }), ctx)));
  });

  it("closed, disabled, unpublished, already registered", () => {
    assert.equal(
      reason(canRegister(viewer("USER"), meeting({ startsAt: minutesAgo(1) }), ctx)),
      "registration_closed",
    );
    assert.equal(
      reason(canRegister(viewer("USER"), meeting({ registrationsEnabled: false }), ctx)),
      "registrations_disabled",
    );
    assert.equal(
      reason(canRegister(viewer("USER"), meeting({ publishedAt: null }), ctx)),
      "not_available",
    );
    assert.equal(
      reason(canRegister(viewer("USER"), meeting(), { ...ctx, registered: true })),
      "already_registered",
    );
  });

  it("cancel only when registered and before the start", () => {
    assert.ok(ok(canCancelRegistration(viewer("USER"), meeting(), { ...ctx, registered: true })));
    assert.equal(reason(canCancelRegistration(viewer("USER"), meeting(), ctx)), "not_registered");
    assert.equal(
      reason(
        canCancelRegistration(viewer("USER"), meeting({ startsAt: minutesAgo(1) }), {
          ...ctx,
          registered: true,
        }),
      ),
      "registration_closed",
    );
  });
});

describe("abilities: reporting", () => {
  it("participants report others' content once", () => {
    assert.ok(ok(canReport(viewer("USER"), { authorId: "x" }, { alreadyReported: false })));
    assert.ok(ok(canReport(viewer("USER"), { authorId: null }, { alreadyReported: false })));
    assert.equal(
      reason(canReport(viewer("USER", "x"), { authorId: "x" }, { alreadyReported: false })),
      "own_content",
    );
    assert.equal(
      reason(canReport(viewer("USER"), { authorId: "x" }, { alreadyReported: true })),
      "already_reported",
    );
  });
});

describe("abilities: blocked viewers", () => {
  const open = { commentsOpen: true };
  const comment = { authorId: "viewer", depth: 0, deletedAt: null, hiddenAt: null };
  const amendable = proposal();
  const pending = {
    amenderId: "viewer",
    state: "EVALUATING" as const,
    promotedProposalId: null,
    emendation: { hiddenAt: null },
  };
  const rejected = { ...pending, state: "REJECTED" as const };
  const meeting: MeetingForAbilities = {
    publishedAt: minutesAgo(60),
    hiddenAt: null,
    startsAt: new Date(NOW.getTime() + 86_400_000),
    registrationsEnabled: true,
    capacity: null,
    registrationsCount: 0,
  };
  const registered = { registered: true, now: NOW };
  const notRegistered = { registered: false, now: NOW };

  /** Each case: [name, check(viewer), fully-allowed viewer]. */
  const gated: Array<[string, (v: Viewer) => Ability, Viewer]> = [
    ["canCreateProposal", (v) => canCreateProposal(v, process("COLLECTING"), { authoredCount: 0 }), viewer("ARTISAN")],
    ["canEditProposal", (v) => canEditProposal(v, process("COLLECTING"), proposal({ authorId: "viewer" }), NOW), viewer("ARTISAN")],
    ["canSupport", (v) => canSupport(v, process("SUPPORTING"), proposal(), { supported: false, userSupportsInProcess: 0 }), viewer("USER")],
    ["canUnsupport", (v) => canUnsupport(v, process("SUPPORTING"), { supported: true }), viewer("USER")],
    ["canEndorse", (v) => canEndorse(v, process("COLLECTING"), proposal()), viewer("USER")],
    ["canFollow", (v) => canFollow(v), viewer("USER")],
    ["canComment", (v) => canComment(v, open), viewer("USER")],
    ["canReply", (v) => canReply(v, open, comment), viewer("USER")],
    ["canEditComment", (v) => canEditComment(v, open, comment), viewer("USER")],
    ["canAmend", (v) => canAmend(v, process("COLLECTING"), amendable), viewer("ARTISAN")],
    ["canReactToAmendment", (v) => canReactToAmendment(v, process("COLLECTING"), proposal({ authorId: "viewer" }), pending), viewer("USER")],
    ["canPromoteAmendment", (v) => canPromoteAmendment(v, process("COLLECTING"), rejected), viewer("ARTISAN")],
    ["canRegister", (v) => canRegister(v, meeting, notRegistered), viewer("USER")],
    ["canReport", (v) => canReport(v, { authorId: "x" }, { alreadyReported: false }), viewer("USER")],
  ];

  const exempt: Array<[string, (v: Viewer) => Ability, Viewer]> = [
    ["canDeleteComment", (v) => canDeleteComment(v, comment), viewer("USER")],
    ["canCancelRegistration", (v) => canCancelRegistration(v, meeting, registered), viewer("USER")],
    ["canWithdraw", (v) => canWithdraw(v, process("COLLECTING"), proposal({ authorId: "viewer" })), viewer("ARTISAN")],
    ["canWithdrawAmendment", (v) => canWithdrawAmendment(v, pending), viewer("USER")],
    ["canUnfollow", (v) => canUnfollow(v), viewer("USER")],
  ];

  for (const [name, check, allowed] of gated) {
    it(`${name}: allowed fixture is ok, blocked is denied`, () => {
      assert.ok(ok(check(allowed)), "fixture should be allowed");
      assert.equal(reason(check({ ...allowed!, blocked: true })), "blocked");
      assert.ok(ok(check({ ...allowed!, blocked: false })));
    });
  }

  for (const [name, check, allowed] of exempt) {
    it(`${name}: still allowed for a blocked viewer`, () => {
      assert.ok(ok(check(allowed)), "fixture should be allowed");
      assert.ok(ok(check({ ...allowed!, blocked: true })));
    });
  }

  it("exempt abilities still require sign in and a non-guest account", () => {
    for (const [, check] of exempt) {
      assert.equal(reason(check(null)), "sign_in");
      assert.equal(reason(check({ id: "viewer", role: "GUEST", blocked: true })), "guest_account");
    }
  });

  it("staff-only abilities are not gated by blocked", () => {
    assert.ok(ok(canValuate({ ...viewer("ADMIN"), blocked: true } as Viewer, process("COLLECTING"))));
  });

  it("blocked message is the paused copy", () => {
    assert.equal(denyMessage("blocked"), BLOCKED_PARTICIPATION_MESSAGE);
  });
});

describe("denyMessage", () => {
  it("has copy for every reason and no em dashes", () => {
    const reasons: DenyReason[] = [
      "sign_in", "guest_account", "not_author_role", "not_staff", "not_admin", "phase",
      "proposal_limit_reached", "not_owner", "not_published", "withdrawn", "hidden",
      "edit_window_expired", "already_answered", "has_supports", "is_emendation", "rejected",
      "already_supported", "not_supported", "support_limit_reached", "threshold_reached",
      "own_proposal", "max_depth", "comment_removed", "amendment_not_pending",
      "amendment_not_rejected", "already_promoted", "not_amendable_owner",
      "registrations_disabled", "registration_closed", "meeting_full", "already_registered",
      "not_registered", "not_available", "own_content", "already_reported",
      "blocked", "block_self", "block_staff", "already_blocked", "not_blocked",
    ];
    for (const r of reasons) {
      const message = denyMessage(r);
      assert.ok(message.length > 0, r);
      assert.ok(!message.includes("—"), `${r} contains an em dash`);
    }
  });
});

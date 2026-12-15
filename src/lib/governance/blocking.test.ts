/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BLOCKED_PARTICIPATION_MESSAGE,
  canBlockUser,
  canUnblockUser,
  shouldBeHidden,
} from "./blocking";

const v = (role: string | null, id = "viewer") => ({ id, role });
const t = (role: string | null, blocked = false, id = "target") => ({
  id,
  role,
  blocked,
});
const reason = (a: { ok: boolean; reason?: string }) =>
  a.ok ? null : a.reason;

describe("canBlockUser", () => {
  it("ADMIN and MANAGER can block a participant", () => {
    for (const role of ["ADMIN", "MANAGER"]) {
      assert.deepEqual(canBlockUser(v(role), t("USER")), { ok: true });
      assert.deepEqual(canBlockUser(v(role), t("ARTISAN")), { ok: true });
    }
  });
  it("signed out asks to sign in", () => {
    assert.equal(reason(canBlockUser(null, t("USER"))), "sign_in");
  });
  it("non-staff are refused", () => {
    for (const role of ["USER", "ARTISAN", "DRIVER", "GUEST", null]) {
      assert.equal(reason(canBlockUser(v(role), t("USER"))), "not_staff");
    }
  });
  it("cannot block yourself", () => {
    assert.equal(
      reason(canBlockUser(v("ADMIN", "x"), t("ADMIN", false, "x"))),
      "block_self",
    );
  });
  it("cannot block staff", () => {
    assert.equal(reason(canBlockUser(v("ADMIN"), t("MANAGER"))), "block_staff");
    assert.equal(reason(canBlockUser(v("MANAGER"), t("ADMIN"))), "block_staff");
  });
  it("cannot block someone already blocked", () => {
    assert.equal(
      reason(canBlockUser(v("ADMIN"), t("USER", true))),
      "already_blocked",
    );
  });
});

describe("canUnblockUser", () => {
  it("staff can unblock a blocked user", () => {
    for (const role of ["ADMIN", "MANAGER"]) {
      assert.deepEqual(canUnblockUser(v(role), t("USER", true)), { ok: true });
    }
  });
  it("signed out asks to sign in", () => {
    assert.equal(reason(canUnblockUser(null, t("USER", true))), "sign_in");
  });
  it("non-staff are refused", () => {
    assert.equal(
      reason(canUnblockUser(v("ARTISAN"), t("USER", true))),
      "not_staff",
    );
  });
  it("target must be blocked", () => {
    assert.equal(
      reason(canUnblockUser(v("ADMIN"), t("USER", false))),
      "not_blocked",
    );
  });
});

describe("shouldBeHidden", () => {
  it("is moderationHidden OR authorBlocked", () => {
    const cases: Array<[boolean, boolean, boolean]> = [
      [false, false, false],
      [true, false, true],
      [false, true, true],
      [true, true, true],
    ];
    for (const [moderationHidden, authorBlocked, expected] of cases) {
      assert.equal(
        shouldBeHidden({ moderationHidden, authorBlocked }),
        expected,
        `mod=${moderationHidden} blocked=${authorBlocked}`,
      );
    }
  });
});

describe("BLOCKED_PARTICIPATION_MESSAGE", () => {
  it("has no em dash", () => {
    assert.ok(!BLOCKED_PARTICIPATION_MESSAGE.includes("—"));
  });
});

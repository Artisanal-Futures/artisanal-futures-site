/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GOVERNANCE_ROLES, type GovernanceRole } from "./constants";
import {
  canAuthorProposals,
  canParticipate,
  isGovernanceAdmin,
  isGovernanceStaff,
} from "./roles";

const expected: Record<
  GovernanceRole,
  { participate: boolean; author: boolean; staff: boolean; admin: boolean }
> = {
  USER: { participate: true, author: false, staff: false, admin: false },
  ADMIN: { participate: true, author: true, staff: true, admin: true },
  ARTISAN: { participate: true, author: true, staff: false, admin: false },
  DRIVER: { participate: true, author: false, staff: false, admin: false },
  GUEST: { participate: false, author: false, staff: false, admin: false },
  MANAGER: { participate: true, author: false, staff: true, admin: false },
};

describe("governance roles", () => {
  for (const role of GOVERNANCE_ROLES) {
    it(`${role}`, () => {
      const e = expected[role];
      assert.equal(canParticipate(role), e.participate);
      assert.equal(canAuthorProposals(role), e.author);
      assert.equal(isGovernanceStaff(role), e.staff);
      assert.equal(isGovernanceAdmin(role), e.admin);
    });
  }

  it("signed-out visitors have no rights", () => {
    for (const fn of [
      canParticipate,
      canAuthorProposals,
      isGovernanceStaff,
      isGovernanceAdmin,
    ]) {
      assert.equal(fn(null), false);
      assert.equal(fn(undefined), false);
    }
  });
});

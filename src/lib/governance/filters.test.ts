/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  parseProposalFilters,
  serializeFilters,
  toProposalWhere,
} from "./filters";

describe("parseProposalFilters", () => {
  it("drops invalid values instead of throwing", () => {
    const filters = parseProposalFilters({
      state: ["accepted", "bogus"],
      order: "loudest",
      page: "-3",
      seed: "abc",
      mine: "supported",
      withdrawn: "1",
    });
    assert.deepEqual(filters.state, ["accepted"]);
    assert.equal(filters.order, undefined);
    assert.equal(filters.page, undefined);
    assert.equal(filters.seed, undefined);
    assert.equal(filters.mine, "supported");
    assert.equal(filters.withdrawn, true);
  });

  it("reads 'any' as every state and missing as the default", () => {
    assert.deepEqual(parseProposalFilters({ state: "any" }).state, []);
    assert.equal(parseProposalFilters({}).state, undefined);
    assert.equal(parseProposalFilters({ state: "bogus" }).state, undefined);
  });
});

describe("serializeFilters", () => {
  it("round-trips through the parser", () => {
    const filters = {
      process: "budget-2027",
      state: ["accepted" as const, "rejected" as const],
      q: "tools",
      order: "random" as const,
      seed: 99,
      page: 2,
    };
    const params = new URLSearchParams(serializeFilters(filters));
    const raw: Record<string, string | string[]> = {};
    for (const key of new Set(params.keys())) {
      const values = params.getAll(key);
      raw[key] = values.length > 1 ? values : values[0]!;
    }
    assert.deepEqual(parseProposalFilters(raw), {
      ...filters,
      category: undefined,
      mine: undefined,
      type: undefined,
      withdrawn: undefined,
    });
  });

  it("omits page 1 and empty values", () => {
    assert.equal(serializeFilters({ page: 1 }), "");
    assert.equal(serializeFilters({ state: [] }), "state=any");
  });
});

describe("toProposalWhere", () => {
  it("excludes withdrawn and rejected proposals by default", () => {
    assert.deepEqual(toProposalWhere({}, null), {
      AND: [
        { withdrawnAt: null },
        { state: { in: ["NOT_ANSWERED", "EVALUATING", "ACCEPTED"] } },
        { isEmendation: false },
      ],
    });
  });

  it("drops the state clause when every state is selected", () => {
    const where = toProposalWhere({ state: [], type: "all" }, null);
    assert.deepEqual(where, { AND: [{ withdrawnAt: null }] });
  });

  it("only applies 'mine' for a signed-in viewer", () => {
    const signedOut = toProposalWhere({ mine: "my_proposals", state: [] }, null);
    const signedIn = toProposalWhere({ mine: "my_proposals", state: [] }, "u1");
    assert.equal(JSON.stringify(signedOut).includes("authorId"), false);
    assert.equal(JSON.stringify(signedIn).includes('"authorId":"u1"'), true);
  });

  it("shows only withdrawn proposals when asked", () => {
    const where = toProposalWhere({ withdrawn: true, state: [] }, null);
    assert.deepEqual(where.AND, [
      { withdrawnAt: { not: null } },
      { isEmendation: false },
    ]);
  });
});

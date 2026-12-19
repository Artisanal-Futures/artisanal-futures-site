/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  formatDateRange,
  formatGovernanceDate,
  formatGovernanceDateTime,
} from "./dates";

describe("governance dates", () => {
  it("formats in America/Detroit, not UTC", () => {
    // 2027-03-05 02:00 UTC is still March 4 in Detroit.
    assert.equal(
      formatGovernanceDate(new Date("2027-03-05T02:00:00Z")),
      "Mar 4, 2027",
    );
  });

  it("includes the zone abbreviation with times", () => {
    assert.equal(
      formatGovernanceDateTime(new Date("2027-01-15T23:30:00Z")),
      "Jan 15, 2027, 6:30 PM EST",
    );
  });

  it("formats open and closed ranges", () => {
    const a = new Date("2027-03-04T15:00:00Z");
    const b = new Date("2027-04-01T15:00:00Z");
    assert.equal(formatDateRange(a, b), "Mar 4, 2027 to Apr 1, 2027");
    assert.equal(formatDateRange(a, null), "From Mar 4, 2027");
    assert.equal(formatDateRange(null, b), "Until Apr 1, 2027");
    assert.equal(formatDateRange(null, null), null);
  });
});

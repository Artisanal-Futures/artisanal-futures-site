/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatMeetingTimeRange, meetingDateParts } from "./meeting-dates";

describe("formatMeetingTimeRange", () => {
  it("shows one date for a same-day meeting in Detroit time", () => {
    assert.equal(
      formatMeetingTimeRange(
        new Date("2027-03-04T23:00:00Z"),
        new Date("2027-03-05T01:00:00Z"),
      ),
      "Thu, Mar 4, 2027, 6:00 PM to 8:00 PM EST",
    );
  });

  it("shows both dates for a multi-day meeting", () => {
    assert.equal(
      formatMeetingTimeRange(
        new Date("2027-07-10T14:00:00Z"),
        new Date("2027-07-11T21:00:00Z"),
      ),
      "Sat, Jul 10, 2027, 10:00 AM to Sun, Jul 11, 2027, 5:00 PM EDT",
    );
  });
});

describe("meetingDateParts", () => {
  it("uses the governance time zone", () => {
    assert.deepEqual(meetingDateParts(new Date("2027-03-05T02:00:00Z")), {
      month: "Mar",
      day: "4",
    });
  });
});

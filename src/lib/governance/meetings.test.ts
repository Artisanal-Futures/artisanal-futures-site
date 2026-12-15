/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canSeeOnlineUrl,
  checkInOpen,
  isDueForReminder,
  isRegistrationCodeShape,
  meetingTiming,
  normalizeRegistrationCode,
  registrationAvailability,
  registrationCodeFromBytes,
  remainingPlaces,
} from "./meetings";

const startsAt = new Date("2027-03-04T18:00:00Z");
const endsAt = new Date("2027-03-04T20:00:00Z");
const hour = 60 * 60 * 1000;

describe("meetingTiming", () => {
  it("is upcoming before the start", () => {
    assert.equal(
      meetingTiming({ startsAt, endsAt }, new Date(startsAt.getTime() - 1)),
      "upcoming",
    );
  });
  it("is ongoing between start and end, inclusive", () => {
    assert.equal(meetingTiming({ startsAt, endsAt }, startsAt), "ongoing");
    assert.equal(meetingTiming({ startsAt, endsAt }, endsAt), "ongoing");
  });
  it("is past after the end", () => {
    assert.equal(
      meetingTiming({ startsAt, endsAt }, new Date(endsAt.getTime() + 1)),
      "past",
    );
  });
});

describe("registrationAvailability", () => {
  const before = new Date(startsAt.getTime() - hour);
  const base = { registrationsEnabled: true, capacity: 2, startsAt };

  it("is disabled when registrations are off", () => {
    assert.equal(
      registrationAvailability(
        { ...base, registrationsEnabled: false },
        0,
        before,
      ),
      "disabled",
    );
  });
  it("is open below capacity", () => {
    assert.equal(registrationAvailability(base, 1, before), "open");
  });
  it("is full at capacity", () => {
    assert.equal(registrationAvailability(base, 2, before), "full");
  });
  it("is open without a capacity", () => {
    assert.equal(
      registrationAvailability({ ...base, capacity: null }, 500, before),
      "open",
    );
  });
  it("is closed once the meeting starts, even when full", () => {
    assert.equal(registrationAvailability(base, 2, startsAt), "closed");
  });
});

describe("remainingPlaces", () => {
  it("returns null without capacity and never goes negative", () => {
    assert.equal(remainingPlaces(null, 3), null);
    assert.equal(remainingPlaces(5, 3), 2);
    assert.equal(remainingPlaces(2, 3), 0);
  });
});

describe("canSeeOnlineUrl", () => {
  const participant = { canParticipate: true, isStaff: false };
  const guest = { canParticipate: false, isStaff: false };
  const staff = { canParticipate: true, isStaff: true };
  const online = { type: "ONLINE" as const, registrationsEnabled: true };
  const open = { type: "HYBRID" as const, registrationsEnabled: false };

  it("never shows a link for in-person meetings", () => {
    assert.equal(
      canSeeOnlineUrl(
        staff,
        { type: "IN_PERSON", registrationsEnabled: false },
        true,
      ),
      false,
    );
  });
  it("hides the link from signed-out visitors", () => {
    assert.equal(canSeeOnlineUrl(null, open, false), false);
  });
  it("hides the link from guests", () => {
    assert.equal(canSeeOnlineUrl(guest, open, false), false);
  });
  it("requires registration when registrations are on", () => {
    assert.equal(canSeeOnlineUrl(participant, online, false), false);
    assert.equal(canSeeOnlineUrl(participant, online, true), true);
  });
  it("shows the link to participants when registrations are off", () => {
    assert.equal(canSeeOnlineUrl(participant, open, false), true);
  });
  it("always shows the link to staff", () => {
    assert.equal(canSeeOnlineUrl(staff, online, false), true);
  });
});

describe("isDueForReminder", () => {
  it("is due within the lead window", () => {
    assert.equal(
      isDueForReminder(startsAt, null, new Date(startsAt.getTime() - 2 * hour)),
      true,
    );
  });
  it("is not due earlier than the lead window", () => {
    assert.equal(
      isDueForReminder(
        startsAt,
        null,
        new Date(startsAt.getTime() - 25 * hour),
      ),
      false,
    );
  });
  it("is not due once sent", () => {
    assert.equal(
      isDueForReminder(
        startsAt,
        new Date(startsAt.getTime() - 3 * hour),
        new Date(startsAt.getTime() - 2 * hour),
      ),
      false,
    );
  });
  it("is not due after the meeting started", () => {
    assert.equal(isDueForReminder(startsAt, null, startsAt), false);
  });
});

describe("registrationCodeFromBytes", () => {
  it("produces one unambiguous character per byte", () => {
    const code = registrationCodeFromBytes(
      new Uint8Array([0, 1, 2, 31, 32, 255, 100, 7]),
    );
    assert.equal(code.length, 8);
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.equal(code[0], "A");
    assert.equal(code[4], "A");
  });
});

describe("normalizeRegistrationCode", () => {
  it("uppercases and strips spaces and dashes", () => {
    assert.equal(normalizeRegistrationCode(" ab cd-2345 "), "ABCD2345");
  });
  it("keeps characters outside the alphabet so the shape check fails", () => {
    assert.equal(normalizeRegistrationCode("abcd0123"), "ABCD0123");
  });
});

describe("isRegistrationCodeShape", () => {
  it("accepts eight alphabet characters", () => {
    assert.equal(isRegistrationCodeShape("ABCD2345"), true);
  });
  it("rejects the wrong length", () => {
    assert.equal(isRegistrationCodeShape("ABCD234"), false);
    assert.equal(isRegistrationCodeShape("ABCD23456"), false);
  });
  it("rejects ambiguous characters", () => {
    assert.equal(isRegistrationCodeShape("ABCD0345"), false);
    assert.equal(isRegistrationCodeShape("ABCD1345"), false);
    assert.equal(isRegistrationCodeShape("ABCDI345"), false);
    assert.equal(isRegistrationCodeShape("ABCDO345"), false);
  });
});

describe("checkInOpen", () => {
  const meeting = { startsAt, endsAt, closedAt: null };
  it("opens two hours before the start", () => {
    assert.equal(
      checkInOpen(meeting, new Date(startsAt.getTime() - 2 * hour - 1)),
      false,
    );
    assert.equal(
      checkInOpen(meeting, new Date(startsAt.getTime() - 2 * hour)),
      true,
    );
  });
  it("stays open until six hours after the end", () => {
    assert.equal(
      checkInOpen(meeting, new Date(endsAt.getTime() + 6 * hour)),
      true,
    );
    assert.equal(
      checkInOpen(meeting, new Date(endsAt.getTime() + 6 * hour + 1)),
      false,
    );
  });
  it("is shut once the meeting is closed", () => {
    assert.equal(
      checkInOpen({ ...meeting, closedAt: new Date() }, startsAt),
      false,
    );
  });
});

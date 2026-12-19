/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildIcs, escapeIcsText, foldIcsLine, formatIcsDate } from "./ics";

const octets = (s: string) => new TextEncoder().encode(s).length;

describe("escapeIcsText", () => {
  it("escapes backslashes, semicolons, commas and newlines", () => {
    assert.equal(
      escapeIcsText("a\\b; c, d\ne\r\nf"),
      "a\\\\b\\; c\\, d\\ne\\nf",
    );
  });
});

describe("formatIcsDate", () => {
  it("writes UTC basic format", () => {
    assert.equal(
      formatIcsDate(new Date("2027-03-04T18:05:09.123Z")),
      "20270304T180509Z",
    );
  });
});

describe("foldIcsLine", () => {
  it("leaves short lines alone", () => {
    assert.equal(foldIcsLine("SUMMARY:Short"), "SUMMARY:Short");
  });

  it("folds long lines at 75 octets with a leading space", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split("\r\n");
    assert.ok(parts.length > 1);
    for (const part of parts) assert.ok(octets(part) <= 75);
    for (const part of parts.slice(1)) assert.ok(part.startsWith(" "));
    assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(""), line);
  });

  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"é".repeat(60)}`;
    const parts = foldIcsLine(line).split("\r\n");
    for (const part of parts) {
      assert.ok(octets(part) <= 75);
      assert.ok(!part.includes("�"));
    }
    assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(""), line);
  });
});

describe("buildIcs", () => {
  const ics = buildIcs({
    uid: "meeting-abc@artisanalfutures.org",
    dtstamp: new Date("2027-01-01T00:00:00Z"),
    start: new Date("2027-03-04T23:00:00Z"),
    end: new Date("2027-03-05T01:00:00Z"),
    title: "Assembly, March",
    description: "Agenda: budget; roles",
    location: "Detroit, MI",
    url: "https://example.org/governance/meetings/abc",
  });

  it("uses CRLF line endings and wraps a single event", () => {
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
    assert.ok(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n"));
    assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
    assert.ok(!/[^\r]\n/.test(ics));
  });

  it("writes UTC times and escaped text", () => {
    assert.ok(ics.includes("DTSTART:20270304T230000Z\r\n"));
    assert.ok(ics.includes("DTEND:20270305T010000Z\r\n"));
    assert.ok(ics.includes("SUMMARY:Assembly\\, March\r\n"));
    assert.ok(ics.includes("DESCRIPTION:Agenda: budget\\; roles\r\n"));
    assert.ok(ics.includes("LOCATION:Detroit\\, MI\r\n"));
    assert.ok(ics.includes("URL:https://example.org/governance/meetings/abc"));
  });

  it("omits optional fields when empty", () => {
    const bare = buildIcs({
      uid: "x",
      dtstamp: new Date("2027-01-01T00:00:00Z"),
      start: new Date("2027-03-04T23:00:00Z"),
      end: new Date("2027-03-05T01:00:00Z"),
      title: "Bare",
      description: null,
      location: null,
    });
    assert.ok(!bare.includes("DESCRIPTION"));
    assert.ok(!bare.includes("LOCATION"));
    assert.ok(!bare.includes("URL:"));
  });
});

/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildVersionTimeline,
  hasProposalChanges,
  nextVersionNumber,
  versionPair,
  versionSourceLabel,
  type VersionRow,
} from "./versions";

const base = { title: "Title", body: "Line one\nLine two", categoryId: "c1" };

function row(number: number): VersionRow {
  return {
    ...base,
    number,
    source: "EDITED",
    authorId: "a",
    actorId: "a",
    amendmentId: null,
    createdAt: new Date(2026, 0, number),
  };
}

describe("hasProposalChanges", () => {
  it("ignores line endings and trailing whitespace", () => {
    assert.equal(
      hasProposalChanges(base, {
        ...base,
        body: "Line one\r\nLine two  \n",
        title: "Title ",
      }),
      false,
    );
  });

  it("detects title, body and category changes", () => {
    assert.equal(hasProposalChanges(base, { ...base, title: "Other" }), true);
    assert.equal(hasProposalChanges(base, { ...base, body: "New" }), true);
    assert.equal(
      hasProposalChanges(base, { ...base, categoryId: "c2" }),
      true,
    );
    assert.equal(
      hasProposalChanges(base, { ...base, categoryId: null }),
      true,
    );
  });

  it("treats null and undefined categories as equal", () => {
    const a = { ...base, categoryId: null };
    const b = { ...base, categoryId: undefined } as unknown as typeof a;
    assert.equal(hasProposalChanges(a, b), false);
  });
});

describe("buildVersionTimeline", () => {
  const current = {
    ...base,
    publishedAt: new Date(2026, 0, 1),
    authorId: "author",
    editedAt: null,
  };

  it("sorts existing rows ascending", () => {
    const result = buildVersionTimeline([row(3), row(1), row(2)], current);
    assert.deepEqual(
      result.map((r) => r.number),
      [1, 2, 3],
    );
  });

  it("creates a virtual v1 for legacy published proposals", () => {
    const [v1, ...rest] = buildVersionTimeline([], current);
    assert.equal(rest.length, 0);
    assert.equal(v1?.number, 1);
    assert.equal(v1?.source, "PUBLISHED");
    assert.equal(v1?.authorId, "author");
    assert.equal(v1?.actorId, "author");
    assert.equal(v1?.createdAt, current.publishedAt);
    assert.equal(v1?.body, base.body);
  });

  it("returns nothing for unpublished proposals", () => {
    assert.deepEqual(
      buildVersionTimeline([], { ...current, publishedAt: null }),
      [],
    );
  });
});

describe("versionPair", () => {
  const timeline = [row(1), row(2), row(3)];

  it("has no previous for the first version", () => {
    assert.equal(versionPair(timeline, 1)?.previous, null);
  });

  it("returns the neighbouring pair", () => {
    const pair = versionPair(timeline, 2);
    assert.equal(pair?.version.number, 2);
    assert.equal(pair?.previous?.number, 1);
  });

  it("returns null for a missing number", () => {
    assert.equal(versionPair(timeline, 9), null);
  });
});

describe("nextVersionNumber", () => {
  it("writes a baseline for unversioned proposals", () => {
    assert.deepEqual(nextVersionNumber(0), { baseline: true, number: 2 });
  });

  it("increments otherwise", () => {
    assert.deepEqual(nextVersionNumber(1), { baseline: false, number: 2 });
    assert.deepEqual(nextVersionNumber(4), { baseline: false, number: 5 });
  });
});

describe("versionSourceLabel", () => {
  it("labels every source", () => {
    assert.equal(versionSourceLabel("PUBLISHED"), "Published");
    assert.equal(versionSourceLabel("EDITED"), "Edited by the author");
    assert.equal(
      versionSourceLabel("AMENDMENT_ACCEPTED"),
      "Amendment accepted",
    );
    assert.equal(versionSourceLabel("BASELINE"), "Text before version history");
  });
});

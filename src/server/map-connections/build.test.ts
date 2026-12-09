/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ConnectionRow, PublicConnectionRow } from "./build";
import {
  mapPlaceSchema,
  shopConnectionSchema,
} from "~/lib/validators/map-connections";

import {
  buildMapConnectionsPayload,
  findDuplicateConnection,
  normalizeWebsite,
  placeAddressChanged,
} from "./build";

const place = {
  id: "p1",
  name: "Co-op",
  description: "  ",
  website: null,
  street: " 1 Main St ",
  city: "Detroit",
  state: "MI",
  zip: null,
  latitude: 42.3,
  longitude: -83,
  upcoming: true,
};

function row(overrides: Partial<PublicConnectionRow>): PublicConnectionRow {
  return {
    id: "c1",
    kind: "SOLD_AT",
    note: null,
    fromShopId: "a",
    toShopId: "b",
    toPlaceId: null,
    fromShop: { isPublic: true },
    toShop: { isPublic: true },
    toPlace: null,
    ...overrides,
  };
}

describe("buildMapConnectionsPayload", () => {
  it("drops connections with a hidden shop on either end", () => {
    const payload = buildMapConnectionsPayload([
      row({ id: "1", fromShop: { isPublic: false } }),
      row({ id: "2", toShop: { isPublic: false } }),
      row({ id: "3" }),
    ]);
    assert.deepEqual(
      payload.connections.map((c) => c.id),
      ["3"],
    );
  });

  it("includes each referenced place once, trimmed, without audit fields", () => {
    const placeRow = {
      toShopId: null,
      toShop: null,
      toPlaceId: "p1",
      toPlace: place,
    };
    const payload = buildMapConnectionsPayload([
      row({ id: "1", ...placeRow }),
      row({ id: "2", fromShopId: "z", ...placeRow }),
    ]);
    assert.equal(payload.places.length, 1);
    assert.deepEqual(payload.places[0], {
      id: "p1",
      name: "Co-op",
      description: null,
      website: null,
      streetAddress: "1 Main St",
      locality: "Detroit, MI",
      location: { lat: 42.3, lng: -83 },
      upcoming: true,
    });
    assert.deepEqual(payload.connections[0]?.to, {
      type: "place",
      placeId: "p1",
    });
  });

  it("keeps an unlocated place with a null location", () => {
    const payload = buildMapConnectionsPayload([
      row({
        toShopId: null,
        toShop: null,
        toPlaceId: "p1",
        toPlace: { ...place, latitude: null, longitude: null },
      }),
    ]);
    assert.equal(payload.places[0]?.location, null);
  });
});

describe("findDuplicateConnection", () => {
  const existing: ConnectionRow[] = [
    {
      id: "1",
      kind: "FAMILY",
      note: null,
      fromShopId: "a",
      toShopId: "b",
      toPlaceId: null,
    },
    {
      id: "2",
      kind: "SOLD_AT",
      note: null,
      fromShopId: "a",
      toShopId: "b",
      toPlaceId: null,
    },
  ];

  it("matches the reverse of a two-way kind", () => {
    const found = findDuplicateConnection(existing, {
      fromShopId: "b",
      toShopId: "a",
      toPlaceId: null,
      kind: "FAMILY",
    });
    assert.equal(found?.id, "1");
  });

  it("does not match the reverse of a one-way kind", () => {
    const found = findDuplicateConnection(existing, {
      fromShopId: "b",
      toShopId: "a",
      toPlaceId: null,
      kind: "SOLD_AT",
    });
    assert.equal(found, null);
  });

  it("ignores the row being edited", () => {
    const found = findDuplicateConnection(
      existing,
      { fromShopId: "a", toShopId: "b", toPlaceId: null, kind: "FAMILY" },
      "1",
    );
    assert.equal(found, null);
  });
});

describe("helpers", () => {
  it("detects address changes ignoring case and spacing", () => {
    const before = {
      street: "1 Main St",
      city: "Detroit",
      state: "MI",
      zip: null,
    };
    assert.equal(
      placeAddressChanged(before, { ...before, street: " 1  main st" }),
      false,
    );
    assert.equal(
      placeAddressChanged(before, { ...before, zip: "48201" }),
      true,
    );
  });

  it("normalizes websites", () => {
    assert.equal(normalizeWebsite("example.org"), "https://example.org");
    assert.equal(normalizeWebsite("http://a.co"), "http://a.co");
    assert.equal(normalizeWebsite("  "), null);
  });
});

describe("validators", () => {
  it("rejects a shop connected to itself", () => {
    const result = shopConnectionSchema.safeParse({
      fromShopId: "a",
      target: { type: "shop", shopId: "a" },
      kind: "FAMILY",
    });
    assert.equal(result.success, false);
  });

  it("allows the same id as a place target", () => {
    const result = shopConnectionSchema.safeParse({
      fromShopId: "a",
      target: { type: "place", placeId: "a" },
      kind: "SOLD_AT",
    });
    assert.equal(result.success, true);
  });

  it("limits note length", () => {
    const result = shopConnectionSchema.safeParse({
      fromShopId: "a",
      target: { type: "shop", shopId: "b" },
      kind: "FAMILY",
      note: "x".repeat(201),
    });
    assert.equal(result.success, false);
  });

  it("requires a place name and a plausible website", () => {
    const base = { name: "X", upcoming: false };
    assert.equal(
      mapPlaceSchema.safeParse({ ...base, name: " " }).success,
      false,
    );
    assert.equal(
      mapPlaceSchema.safeParse({ ...base, website: "not a url" }).success,
      false,
    );
    assert.equal(
      mapPlaceSchema.safeParse({ ...base, website: "example.org" }).success,
      true,
    );
    assert.equal(
      mapPlaceSchema.safeParse({ ...base, website: "" }).success,
      true,
    );
  });
});

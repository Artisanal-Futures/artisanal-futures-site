/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MapShop } from "./types";

import {
  circlePolygon,
  serviceAreaBounds,
  serviceAreaCollection,
} from "./service-areas";
import { mapShop } from "./test-shop";

const EARTH_RADIUS_MILES = 3958.7613;

function haversineMiles([lng1, lat1]: number[], [lng2, lat2]: number[]) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2! - lat1!);
  const dLng = toRad(lng2! - lng1!);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1!)) * Math.cos(toRad(lat2!)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

const withRadius = (
  id: string,
  serviceRadiusMiles: number | null,
  location: MapShop["location"] = { lat: 42.33, lng: -83.05 },
) =>
  mapShop({
    id,
    name: `Shop ${id}`,
    sector: "food-land",
    location,
    reach: {
      visit: false,
      serviceRadiusMiles,
      shipsTo: "NONE",
      sellsOnline: false,
    },
  });

describe("circlePolygon", () => {
  const center: [number, number] = [-83.05, 42.33];

  it("is a closed ring with steps + 1 positions", () => {
    const ring = circlePolygon(center, 10, 32).coordinates[0]!;
    assert.equal(ring.length, 33);
    assert.deepEqual(ring[0], ring.at(-1));
  });

  it("defaults to 64 vertices", () => {
    assert.equal(circlePolygon(center, 10).coordinates[0]!.length, 65);
  });

  it("keeps every vertex within 1% of the radius at 42°N", () => {
    for (const miles of [1, 25, 100]) {
      for (const vertex of circlePolygon(center, miles).coordinates[0]!) {
        const distance = haversineMiles(center, vertex);
        assert.ok(
          Math.abs(distance - miles) / miles < 0.01,
          `${miles} mi: ${distance}`,
        );
      }
    }
  });
});

describe("serviceAreaCollection", () => {
  it("draws one circle per located shop with a radius", () => {
    const collection = serviceAreaCollection([
      withRadius("a", 20),
      withRadius("none", null),
      withRadius("unlocated", 20, null),
    ]);
    assert.equal(collection.type, "FeatureCollection");
    assert.deepEqual(
      collection.features.map((feature) => feature.properties),
      [{ id: "a", sector: "food-land", name: "Shop a" }],
    );
  });

  it("draws a tiny radius at least 1 mile wide", () => {
    const [feature] = serviceAreaCollection([withRadius("tiny", 0.1)]).features;
    const vertex = feature!.geometry.coordinates[0]![0]!;
    const distance = haversineMiles([-83.05, 42.33], vertex);
    assert.ok(Math.abs(distance - 1) < 0.01, `${distance}`);
  });
});

describe("serviceAreaBounds", () => {
  it("is null when no shop has an area", () => {
    assert.equal(serviceAreaBounds([withRadius("none", null)]), null);
  });

  it("covers every circle", () => {
    const bounds = serviceAreaBounds([withRadius("a", 25)]);
    assert.ok(bounds);
    const [[west, south], [east, north]] = bounds;
    // 25 miles is ~0.36 degrees of latitude.
    assert.ok(Math.abs(north - 42.33 - 0.362) < 0.01, `${north}`);
    assert.ok(Math.abs(42.33 - south - 0.362) < 0.01, `${south}`);
    assert.ok(west < -83.05 && east > -83.05);
  });
});

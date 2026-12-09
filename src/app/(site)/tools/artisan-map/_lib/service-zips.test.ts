/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  checkServiceArea,
  formatServiceAreaCheck,
  formatServiceRadius,
  PIN_OFFSET_MARGIN_MILES,
  zipsInServiceArea,
} from "./service-zips";

// Near Detroit, a degree of latitude is ~69 miles; of longitude, ~51.
const CENTER = { lat: 42.33, lng: -83.05 };
const MILE_LAT = 1 / 69.09;
const MILE_LNG = 1 / 51.07;

/** A square ring, `half` miles from its centre to each side. */
function square(
  [lng, lat]: [number, number],
  half: number,
): GeoJSON.Position[] {
  const dx = half * MILE_LNG;
  const dy = half * MILE_LAT;
  return [
    [lng - dx, lat - dy],
    [lng + dx, lat - dy],
    [lng + dx, lat + dy],
    [lng - dx, lat + dy],
    [lng - dx, lat - dy],
  ];
}

/** `[lng, lat]` offset from the centre by miles east and north. */
const at = (east: number, north: number): [number, number] => [
  CENTER.lng + east * MILE_LNG,
  CENTER.lat + north * MILE_LAT,
];

const feature = (
  label: string,
  geometry: GeoJSON.Geometry,
): GeoJSON.Feature => ({ type: "Feature", properties: { label }, geometry });

const collection = (
  ...features: GeoJSON.Feature[]
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const polygon = (...rings: GeoJSON.Position[][]): GeoJSON.Polygon => ({
  type: "Polygon",
  coordinates: rings,
});

describe("zipsInServiceArea", () => {
  it("counts the ZIP holding the centre, even when it holds the whole circle", () => {
    const zips = collection(feature("48201", polygon(square(at(0, 0), 20))));
    assert.deepEqual(zipsInServiceArea(zips, CENTER, 2), ["48201"]);
  });

  it("counts a ZIP that a circle vertex falls in", () => {
    // A thin strip whose own corners are all outside the circle.
    const strip = polygon([
      at(2.8, -10),
      at(3.2, -10),
      at(3.2, 10),
      at(2.8, 10),
      at(2.8, -10),
    ]);
    assert.deepEqual(
      zipsInServiceArea(collection(feature("48207", strip)), CENTER, 3),
      ["48207"],
    );
  });

  it("counts a ZIP with a vertex inside the circle", () => {
    const small = polygon(square(at(2, 0), 0.25));
    assert.deepEqual(
      zipsInServiceArea(collection(feature("48211", small)), CENTER, 3),
      ["48211"],
    );
  });

  it("leaves out ZIPs beyond the circle", () => {
    const far = polygon(square(at(10, 0), 1));
    assert.deepEqual(
      zipsInServiceArea(collection(feature("48226", far)), CENTER, 3),
      [],
    );
  });

  it("treats a hole as outside", () => {
    // The circle sits wholly inside the hole, touching nothing.
    const ring = polygon(square(at(0, 0), 20), square(at(0, 0), 10));
    assert.deepEqual(
      zipsInServiceArea(collection(feature("48212", ring)), CENTER, 3),
      [],
    );
  });

  it("checks every part of a MultiPolygon", () => {
    const multi: GeoJSON.MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [[square(at(30, 0), 1)], [square(at(0, 0), 0.5)]],
    };
    assert.deepEqual(
      zipsInServiceArea(collection(feature("48209", multi)), CENTER, 3),
      ["48209"],
    );
  });

  it("ignores Point features and non-ZIP labels, sorts numerically, de-duplicates", () => {
    const zips = collection(
      feature("48212", polygon(square(at(1, 0), 0.5))),
      feature("48201", polygon(square(at(-1, 0), 0.5))),
      feature("48212", polygon(square(at(0, 1), 0.5))),
      feature("48207", { type: "Point", coordinates: at(0, 0) }),
      feature("Downtown", polygon(square(at(0, 0), 0.5))),
    );
    assert.deepEqual(zipsInServiceArea(zips, CENTER, 3), ["48201", "48212"]);
  });

  it("uses the drawn circle's 1 mile floor", () => {
    const zips = collection(feature("48216", polygon(square(at(0.8, 0), 0.1))));
    assert.deepEqual(zipsInServiceArea(zips, CENTER, 0.2), ["48216"]);
  });
});

describe("checkServiceArea", () => {
  const pin = CENTER;
  const north = (miles: number) => ({
    lat: CENTER.lat + miles * MILE_LAT,
    lng: CENTER.lng,
  });

  it("is within inside the radius", () => {
    const check = checkServiceArea(north(4), pin, 5);
    assert.equal(check.within, true);
    assert.ok(Math.abs(check.miles - 4) < 0.05, `${check.miles}`);
  });

  it("allows for the pin's offset past the radius", () => {
    assert.equal(checkServiceArea(north(5.5), pin, 5).within, true);
    assert.equal(
      checkServiceArea(north(5 + PIN_OFFSET_MARGIN_MILES + 0.1), pin, 5).within,
      false,
    );
  });

  it("is outside well beyond it", () => {
    const check = checkServiceArea(north(12), pin, 5);
    assert.equal(check.within, false);
    assert.ok(Math.abs(check.miles - 12) < 0.1, `${check.miles}`);
  });
});

describe("copy", () => {
  it("words the location check approximately", () => {
    assert.equal(
      formatServiceAreaCheck({ within: true, miles: 3 }),
      "Your location is roughly within their area",
    );
    assert.equal(
      formatServiceAreaCheck({ within: false, miles: 11.6 }),
      "Your location looks outside their area (about 12 miles away)",
    );
    assert.equal(
      formatServiceAreaCheck({ within: false, miles: 0.6 }),
      "Your location looks outside their area (about 1 mile away)",
    );
  });

  it("names the locality when there is one", () => {
    assert.equal(
      formatServiceRadius(5, "Hamtramck, MI"),
      "Serves within 5 miles of Hamtramck, MI",
    );
    assert.equal(formatServiceRadius(1, null), "Serves within 1 mile");
    assert.equal(formatServiceRadius(10, "  "), "Serves within 10 miles");
  });

  it("has no em dashes", () => {
    for (const text of [
      formatServiceAreaCheck({ within: true, miles: 1 }),
      formatServiceAreaCheck({ within: false, miles: 9 }),
      formatServiceRadius(5, "Detroit, MI"),
    ]) {
      assert.ok(!text.includes("—"), text);
    }
  });
});

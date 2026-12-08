/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ShippingScopeValue } from "~/lib/constants/shipping-scope";

import {
  countCoverage,
  COVERAGE_BOUNDS,
  COVERAGE_CENTROIDS,
  COVERAGE_REGIONS,
  regionsForScope,
} from "./coverage";
import { mapShop } from "./test-shop";

const shipping = (shipsTo: ShippingScopeValue) =>
  mapShop({
    reach: {
      visit: false,
      serviceRadiusMiles: null,
      shipsTo,
      sellsOnline: false,
    },
  });

describe("regionsForScope", () => {
  it("includes every narrower region", () => {
    assert.deepEqual(regionsForScope("NONE"), []);
    assert.deepEqual(regionsForScope("MICHIGAN"), ["MI"]);
    assert.deepEqual(regionsForScope("US"), ["MI", "US"]);
    assert.deepEqual(regionsForScope("US_CANADA"), ["MI", "US", "CA"]);
    assert.deepEqual(regionsForScope("INTERNATIONAL"), [
      "MI",
      "US",
      "CA",
      "WORLD",
    ]);
  });
});

describe("countCoverage", () => {
  it("counts each shop toward every region it reaches", () => {
    assert.deepEqual(
      countCoverage([
        shipping("NONE"),
        shipping("MICHIGAN"),
        shipping("US"),
        shipping("US_CANADA"),
        shipping("INTERNATIONAL"),
      ]),
      { MI: 4, US: 3, CA: 2, WORLD: 1 },
    );
  });

  it("is all zeros with no shops", () => {
    assert.deepEqual(countCoverage([]), { MI: 0, US: 0, CA: 0, WORLD: 0 });
  });
});

describe("COVERAGE_CENTROIDS", () => {
  it("puts every region's centroid inside the coverage bounds", () => {
    const [[west, south], [east, north]] = COVERAGE_BOUNDS;
    for (const region of COVERAGE_REGIONS) {
      const [lng, lat] = COVERAGE_CENTROIDS[region];
      assert.ok(lng >= west && lng <= east, region);
      assert.ok(lat >= south && lat <= north, region);
    }
  });
});

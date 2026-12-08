import type { MapShop } from "./types";
import type { ShippingScopeValue } from "~/lib/constants/shipping-scope";

/**
 * The "ships to" coverage view: how many shops ship into each region. Regions
 * nest (a shop shipping to the US also covers Michigan), so a shop counts
 * toward every region its scope includes.
 */

export const COVERAGE_REGIONS = ["MI", "US", "CA", "WORLD"] as const;

export type CoverageRegion = (typeof COVERAGE_REGIONS)[number];

export const COVERAGE_REGION_LABELS: Record<CoverageRegion, string> = {
  MI: "Michigan",
  US: "United States",
  CA: "Canada",
  WORLD: "Worldwide",
};

const SCOPE_REGIONS: Record<ShippingScopeValue, readonly CoverageRegion[]> = {
  NONE: [],
  MICHIGAN: ["MI"],
  US: ["MI", "US"],
  US_CANADA: ["MI", "US", "CA"],
  INTERNATIONAL: ["MI", "US", "CA", "WORLD"],
};

/** Every region a shipping scope reaches. */
export function regionsForScope(
  scope: ShippingScopeValue,
): readonly CoverageRegion[] {
  return SCOPE_REGIONS[scope];
}

/** Shops shipping into each region. */
export function countCoverage(
  shops: readonly MapShop[],
): Record<CoverageRegion, number> {
  const counts: Record<CoverageRegion, number> = {
    MI: 0,
    US: 0,
    CA: 0,
    WORLD: 0,
  };
  for (const shop of shops) {
    for (const region of regionsForScope(shop.reach.shipsTo)) {
      counts[region] += 1;
    }
  }
  return counts;
}

/**
 * `[lng, lat]` label points, and the fallback circles' centres when the
 * region GeoJSON can't load. WORLD sits in the Atlantic, inside
 * `COVERAGE_BOUNDS`, so it doesn't cover the others.
 */
export const COVERAGE_CENTROIDS: Record<CoverageRegion, [number, number]> = {
  MI: [-84.6, 43.6],
  US: [-98.5, 39.5],
  CA: [-106, 58],
  WORLD: [-60, 24],
};

/** Camera bounds for the coverage view: North America, `[[w, s], [e, n]]`. */
export const COVERAGE_BOUNDS: [[number, number], [number, number]] = [
  [-170, 15],
  [-50, 72],
];

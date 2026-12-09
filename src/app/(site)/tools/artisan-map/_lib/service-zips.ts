import type { LatLng } from "~/lib/geo/distance";
import { distanceMiles } from "~/lib/geo/distance";

import { circlePolygon, MIN_RADIUS_MILES } from "./service-areas";

/**
 * Text equivalents of a service-area circle: the ZIP codes it touches, and
 * whether the viewer's own location falls inside it. Both work from the
 * shop's public pin, which is offset up to 1.2 km from the real location, so
 * every answer is approximate and the copy says so.
 */

/** The farthest an approximate pin sits from the real location (1.2 km). */
export const PIN_OFFSET_MARGIN_MILES = 1.2 / 1.609344;

/** ZIP codes listed before the rest collapse into "+N more". */
export const SERVICE_ZIP_LIMIT = 6;

type Ring = GeoJSON.Position[];

/** Even-odd ray cast over every ring, so a point in a hole is outside. */
function inPolygon([x, y]: GeoJSON.Position, rings: readonly Ring[]) {
  if (x === undefined || y === undefined) return false;
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (xi === undefined || yi === undefined) continue;
      if (xj === undefined || yj === undefined) continue;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function polygonsOf(geometry: GeoJSON.Geometry | null): Ring[][] {
  if (geometry?.type === "Polygon") return [geometry.coordinates];
  if (geometry?.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

/**
 * ZIP codes (`label`) whose polygons meet a circle of `radiusMiles` around
 * `center`, sorted numerically. A ZIP counts when it holds the centre or a
 * vertex of the drawn circle, or has a vertex inside the circle. Point
 * features (label anchors) are ignored. The radius is floored at
 * `MIN_RADIUS_MILES`, matching the circle on the map.
 */
export function zipsInServiceArea(
  zips: GeoJSON.FeatureCollection,
  center: LatLng,
  radiusMiles: number,
): string[] {
  const miles = Math.max(radiusMiles, MIN_RADIUS_MILES);
  const circle = circlePolygon([center.lng, center.lat], miles).coordinates[0]!;
  const lngs = circle.map(([lng]) => lng!);
  const lats = circle.map(([, lat]) => lat!);
  const west = Math.min(...lngs);
  const east = Math.max(...lngs);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const centerPoint: GeoJSON.Position = [center.lng, center.lat];
  const inCircle = ([lng, lat]: GeoJSON.Position) =>
    lng !== undefined &&
    lat !== undefined &&
    lng >= west &&
    lng <= east &&
    lat >= south &&
    lat <= north &&
    distanceMiles(center, { lat, lng }) <= miles;

  const found = new Set<string>();
  for (const feature of zips.features) {
    const label: unknown = feature.properties?.label;
    if (typeof label !== "string" || !/^\d{5}$/.test(label)) continue;
    if (found.has(label)) continue;
    const touches = polygonsOf(feature.geometry).some(
      (rings) =>
        inPolygon(centerPoint, rings) ||
        circle.some((vertex) => inPolygon(vertex, rings)) ||
        rings.some((ring) => ring.some(inCircle)),
    );
    if (touches) found.add(label);
  }
  return [...found].sort((a, b) => Number(a) - Number(b));
}

export type ServiceAreaCheck = {
  /** Within the radius, allowing for the pin's offset. */
  within: boolean;
  /** Miles from the viewer to the shop's pin. */
  miles: number;
};

/**
 * Is `user` inside the shop's service area? Measured to the public pin, so
 * anything up to `PIN_OFFSET_MARGIN_MILES` past the radius still counts as
 * "roughly within".
 */
export function checkServiceArea(
  user: LatLng,
  pin: LatLng,
  radiusMiles: number,
): ServiceAreaCheck {
  const miles = distanceMiles(user, pin);
  const radius = Math.max(radiusMiles, MIN_RADIUS_MILES);
  return { within: miles <= radius + PIN_OFFSET_MARGIN_MILES, miles };
}

/** The card's line for a `checkServiceArea` result. */
export function formatServiceAreaCheck({
  within,
  miles,
}: ServiceAreaCheck): string {
  if (within) return "Your location is roughly within their area";
  const rounded = Math.max(1, Math.round(miles));
  return `Your location looks outside their area (about ${rounded} ${rounded === 1 ? "mile" : "miles"} away)`;
}

/** "Serves within 5 miles of Hamtramck, MI", or without the place. */
export function formatServiceRadius(
  radiusMiles: number,
  locality: string | null,
): string {
  const unit = radiusMiles === 1 ? "mile" : "miles";
  const place = locality?.trim();
  return `Serves within ${radiusMiles} ${unit}${place ? ` of ${place}` : ""}`;
}

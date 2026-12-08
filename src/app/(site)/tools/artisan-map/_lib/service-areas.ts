import type { MapShop } from "./types";

/**
 * Service areas: a circle of `reach.serviceRadiusMiles` around each shop's
 * public location. That location is already the server's jittered pin for
 * anything but a storefront, and circles are at least `MIN_RADIUS_MILES`
 * wide, so a circle never narrows a home down further than the pin does.
 */

/** Smallest circle drawn, so a tiny radius can't point at a home. */
export const MIN_RADIUS_MILES = 1;

const MILES_PER_DEGREE_LAT = 69.0934;

export type ServiceAreaProperties = {
  id: string;
  /** Sector slug, for the fill color. */
  sector: string;
  name: string;
};

export type ServiceAreaCollection = GeoJSON.FeatureCollection<
  GeoJSON.Polygon,
  ServiceAreaProperties
>;

/**
 * A closed ring approximating a circle of `miles` around `[lng, lat]`, with
 * `steps` distinct vertices. An equirectangular offset (longitude scaled by
 * 1/cos(lat)), accurate to well under 1% at the sizes and latitudes we draw.
 */
export function circlePolygon(
  [lng, lat]: [number, number],
  miles: number,
  steps = 64,
): GeoJSON.Polygon {
  const dLat = miles / MILES_PER_DEGREE_LAT;
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 1e-6);
  const dLng = dLat / cosLat;

  const ring: GeoJSON.Position[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)]);
  }
  ring.push([...ring[0]!]);
  return { type: "Polygon", coordinates: [ring] };
}

/** One circle per located shop with a service radius. */
export function serviceAreaCollection(
  shops: readonly MapShop[],
): ServiceAreaCollection {
  const features: ServiceAreaCollection["features"] = [];
  for (const shop of shops) {
    const radius = shop.reach.serviceRadiusMiles;
    if (!shop.location || radius === null || !Number.isFinite(radius)) {
      continue;
    }
    features.push({
      type: "Feature",
      id: shop.id,
      geometry: circlePolygon(
        [shop.location.lng, shop.location.lat],
        Math.max(radius, MIN_RADIUS_MILES),
      ),
      properties: { id: shop.id, sector: shop.sector, name: shop.name },
    });
  }
  return { type: "FeatureCollection", features };
}

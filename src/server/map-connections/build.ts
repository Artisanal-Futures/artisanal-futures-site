import type {
  MapConnection,
  MapConnectionsPayload,
  MapPlacePin,
  ShopConnectionKindValue,
} from "~/lib/constants/shop-connections";
import {
  blankToNull,
  formatLocality,
} from "~/server/geocoding/approximate-location";

/** Kinds that read the same from either side, so A→B and B→A are one tie. */
const TWO_WAY_KINDS: ReadonlySet<ShopConnectionKindValue> = new Set([
  "SAME_PLACE",
  "FAMILY",
  "WORKS_WITH",
]);

export function isTwoWayKind(kind: ShopConnectionKindValue): boolean {
  return TWO_WAY_KINDS.has(kind);
}

export type ConnectionRow = {
  id: string;
  kind: ShopConnectionKindValue;
  note: string | null;
  fromShopId: string;
  toShopId: string | null;
  toPlaceId: string | null;
};

export type PlaceRow = {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  latitude: number | null;
  longitude: number | null;
  upcoming: boolean;
};

export type PublicConnectionRow = ConnectionRow & {
  fromShop: { isPublic: boolean };
  toShop: { isPublic: boolean } | null;
  toPlace: PlaceRow | null;
};

/**
 * The public map payload: only connections whose shops are public, and only
 * the places those connections point at. Never carries audit fields.
 */
export function buildMapConnectionsPayload(
  rows: PublicConnectionRow[],
): MapConnectionsPayload {
  const connections: MapConnection[] = [];
  const places = new Map<string, MapPlacePin>();

  for (const row of rows) {
    if (!row.fromShop.isPublic) continue;

    if (row.toShopId && row.toShop?.isPublic) {
      connections.push({
        id: row.id,
        kind: row.kind,
        note: blankToNull(row.note),
        fromShopId: row.fromShopId,
        to: { type: "shop", shopId: row.toShopId },
      });
    } else if (row.toPlaceId && row.toPlace) {
      connections.push({
        id: row.id,
        kind: row.kind,
        note: blankToNull(row.note),
        fromShopId: row.fromShopId,
        to: { type: "place", placeId: row.toPlaceId },
      });
      if (!places.has(row.toPlace.id)) {
        places.set(row.toPlace.id, toPlacePin(row.toPlace));
      }
    }
  }

  return { connections, places: [...places.values()] };
}

export function toPlacePin(place: PlaceRow): MapPlacePin {
  return {
    id: place.id,
    name: place.name,
    description: blankToNull(place.description),
    website: blankToNull(place.website),
    streetAddress: blankToNull(place.street),
    locality: formatLocality(place.city, place.state),
    location:
      place.latitude !== null && place.longitude !== null
        ? { lat: place.latitude, lng: place.longitude }
        : null,
    upcoming: place.upcoming,
  };
}

export type ConnectionCandidate = {
  fromShopId: string;
  toShopId: string | null;
  toPlaceId: string | null;
  kind: ShopConnectionKindValue;
};

/**
 * An existing row with the same from, to and kind. Two-way kinds also match
 * the pair reversed (shop to shop only). `excludeId` skips the row being edited.
 */
export function findDuplicateConnection(
  existing: ConnectionRow[],
  candidate: ConnectionCandidate,
  excludeId?: string,
): ConnectionRow | null {
  const twoWay = isTwoWayKind(candidate.kind);

  return (
    existing.find((row) => {
      if (row.id === excludeId || row.kind !== candidate.kind) return false;
      const sameDirection =
        row.fromShopId === candidate.fromShopId &&
        row.toShopId === candidate.toShopId &&
        row.toPlaceId === candidate.toPlaceId;
      if (sameDirection) return true;
      return (
        twoWay &&
        candidate.toShopId !== null &&
        row.fromShopId === candidate.toShopId &&
        row.toShopId === candidate.fromShopId
      );
    }) ?? null
  );
}

export type PlaceAddress = {
  street?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

/** True when the address parts differ, ignoring case and extra whitespace. */
export function placeAddressChanged(
  before: PlaceAddress,
  after: PlaceAddress,
): boolean {
  const norm = (value: string | null | undefined) =>
    (blankToNull(value) ?? "").replace(/\s+/g, " ").toLowerCase();
  return (["street", "city", "state", "zip"] as const).some(
    (key) => norm(before[key]) !== norm(after[key]),
  );
}

/** Adds https:// to a bare domain; blank becomes null. */
export function normalizeWebsite(
  value: string | null | undefined,
): string | null {
  const trimmed = blankToNull(value);
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export type PlaceGeocodeStatus =
  | "street"
  | "locality"
  | "not_found"
  | "failed"
  | "no_address";

/** What the admin sees after saving a place. */
export function describeGeocodeStatus(status: PlaceGeocodeStatus): string {
  switch (status) {
    case "street":
      return "Pinned at the street address.";
    case "locality":
      return "Pinned at the city, since the street couldn't be found.";
    case "not_found":
      return "Saved, but the address couldn't be located, so it won't show a pin.";
    case "failed":
      return "Saved, but the geocoder was unreachable. Save again later to retry.";
    case "no_address":
      return "Saved without an address, so it won't show a pin.";
  }
}

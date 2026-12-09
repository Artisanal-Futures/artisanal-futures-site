/**
 * Admin-recorded connections between shops, and between shops and places
 * (`ShopConnection` / `MapPlace` in prisma/models/map-connections.prisma).
 * Client-safe: shared by the admin page, the router and the Artisan Map.
 */

export const SHOP_CONNECTION_KINDS = [
  "SAME_PLACE",
  "FAMILY",
  "SOLD_AT",
  "WORKS_WITH",
  "RUNS",
] as const;

export type ShopConnectionKindValue = (typeof SHOP_CONNECTION_KINDS)[number];

type KindCopy = {
  /** Admin form label. */
  label: string;
  /** Read from the `from` side: "<from> · Sold at <to>". */
  forward: string;
  /** Read from the target side: "<to> · Stocks <from>". */
  backward: string;
  /** Admin form hint. */
  hint: string;
};

export const SHOP_CONNECTION_KIND_COPY: Record<
  ShopConnectionKindValue,
  KindCopy
> = {
  SAME_PLACE: {
    label: "Same campus / building",
    forward: "Same campus",
    backward: "Same campus",
    hint: "They share a campus, building or block.",
  },
  FAMILY: {
    label: "Family",
    forward: "Family",
    backward: "Family",
    hint: "The people behind them are family.",
  },
  SOLD_AT: {
    label: "Sold at",
    forward: "Sold at",
    backward: "Stocks",
    hint: "The first shop's work is sold at the second shop or place.",
  },
  WORKS_WITH: {
    label: "Works together",
    forward: "Works with",
    backward: "Works with",
    hint: "They collaborate or partner regularly.",
  },
  RUNS: {
    label: "Runs / is opening",
    forward: "Runs",
    backward: "Run by",
    hint: "The first shop runs, or is opening, the second shop or place.",
  },
};

export const SHOP_CONNECTION_NOTE_MAX = 200;
export const MAP_PLACE_DESCRIPTION_MAX = 300;

/** One recorded connection as the public map receives it. */
export type MapConnection = {
  id: string;
  kind: ShopConnectionKindValue;
  note: string | null;
  fromShopId: string;
  to: { type: "shop"; shopId: string } | { type: "place"; placeId: string };
};

/** A non-shop place on the map (co-op, market, venue). */
export type MapPlacePin = {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
  /** Street line; places are public venues, so it's shown. */
  streetAddress: string | null;
  /** "City, ST". */
  locality: string | null;
  location: { lat: number; lng: number } | null;
  /** Not open yet. */
  upcoming: boolean;
};

/** `mapConnection.getForMap`: only connections whose shops are public. */
export type MapConnectionsPayload = {
  connections: MapConnection[];
  /** Places with at least one public connection. */
  places: MapPlacePin[];
};

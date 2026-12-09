import type { BoundaryLayerId } from "./boundaries";
import type { HowToShop } from "./reach";
import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import { MAX_CATEGORY_LENGTH } from "~/lib/search/map-listing-types";

import { parseBoundaryLayer } from "./boundaries";
import { parseCollabTags } from "./collab";
import { parseHow, serializeHow } from "./reach";
import { parseSectors } from "./sectors";

/**
 * The Artisan Map's shareable state lives in the query string. Everything is
 * parsed here, once, into a single `MapUrlState`; adding a param means adding
 * a field and a line in `parseMapUrlState`.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Every query param the map reads or writes. */
export type MapUrlParam =
  | "q"
  | "attributes"
  | "how"
  | "visit"
  | "sectors"
  | "collab"
  | "offers"
  | "needs"
  | "category"
  | "shop"
  | "place"
  | "lng"
  | "lat"
  | "zoom"
  | "layer"
  | "online"
  | "areas"
  | "view"
  | "links"
  | "panel";

/** `value` sets the param, `null` (or "") removes it. */
export type MapUrlUpdates = Partial<Record<MapUrlParam, string | null>>;

export type MapUrlState = {
  /** Free-text search, untrimmed. */
  query: string;
  /** Store attributes; a shop needs any one of them. */
  attributes: string[];
  /**
   * How to shop (`how=visit,local,ships`); a shop needs any one. `[]` means
   * all. A legacy `visit=1` link reads as `["visit"]` when `how` is absent.
   */
  how: HowToShop[];
  /** Selected sectors; `[]` means all. */
  sectors: string[];
  /** "Open to collaborate" only (`collab=1`). */
  collab: boolean;
  /** Can offer any of these (`offers=slug,…`). */
  offers: CollaborationTag[];
  /** Looking for any of these (`needs=slug,…`). */
  needs: CollaborationTag[];
  /** Selected product or service category name (`category=`), single-select. */
  category: string | null;
  /** Selected shop id. */
  shop: string | null;
  /** Selected place id (`place=`); never set alongside `shop`, which wins. */
  place: string | null;
  /** Camera from `lng`/`lat`/`zoom`; null unless all three are valid. */
  viewport: MapViewport | null;
  /** Detroit boundary overlay (`layer=council|neighborhoods|zip`). */
  layer: BoundaryLayerId | null;
  /** Service-area circles (`areas=1`). */
  areas: boolean;
  /**
   * What the map area shows (`view=themes|shipping`, default the map). A
   * legacy `online=coverage` link reads as `shipping`.
   */
  view: MapView;
  /** Weakest collaboration link drawn in the themes view (`links=1..4`). */
  minLinkStrength: number;
  /** A panel open over the map (`panel=online`); null when none. */
  panel: MapPanel | null;
};

/** Panels that open over the map: "online" lists the online-only shops. */
export type MapPanel = "online";

/** The map, the connections graph, or where shops ship. */
export type MapView = "geo" | "themes" | "shipping";

/** A map camera, in react-map-gl's `initialViewState` shape. */
export type MapViewport = {
  longitude: number;
  latitude: number;
  zoom: number;
};

/** The subset of `URLSearchParams` we read, so tests can pass a plain one. */
type SearchParamsLike = Pick<URLSearchParams, "get">;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * The filter params "Clear filters" resets. The selection, the camera
 * (`lng`/`lat`/`zoom`) and the view params (`layer`, `areas`, `view`, `links`,
 * `panel`) are
 * deliberately not filters and survive it. The legacy `visit` is cleared
 * along with `how`, which replaced it.
 */
export const FILTER_PARAMS = [
  "q",
  "attributes",
  "how",
  "visit",
  "sectors",
  "collab",
  "offers",
  "needs",
  "category",
] as const satisfies readonly MapUrlParam[];

export const DEFAULT_MAP_VIEW: MapView = "geo";
export const MIN_LINK_STRENGTH_RANGE = [1, 4] as const;
export const DEFAULT_MIN_LINK_STRENGTH = 1;

/** Valid camera ranges. Latitude stops where Web Mercator does. */
const LNG_RANGE = [-180, 180] as const;
const LAT_RANGE = [-85.0511, 85.0511] as const;
const ZOOM_RANGE = [0, 22] as const;

/** Decimal places written to the URL: ~11 m of position, plenty for zoom. */
const LNG_LAT_DECIMALS = 4;
const ZOOM_DECIMALS = 2;

// ---------------------------------------------------------------------------
// Parse / write
// ---------------------------------------------------------------------------

/** Splits a comma list, dropping blanks and duplicates. */
export function parseList(param: string | null | undefined): string[] {
  if (!param) return [];
  return [
    ...new Set(
      param
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

/** A plain decimal (no hex, exponents or blanks) within `[min, max]`. */
function parseNumberIn(
  raw: string | null,
  [min, max]: readonly [number, number],
): number | null {
  if (!raw || !/^-?\d+(\.\d+)?$/.test(raw.trim())) return null;
  const value = Number(raw);
  return value >= min && value <= max ? value : null;
}

/**
 * Reads the camera from `lng`, `lat` and `zoom`. All three are required and
 * range-checked; anything missing or out of range gives null (auto-fit).
 */
export function parseViewport(sp: SearchParamsLike): MapViewport | null {
  const longitude = parseNumberIn(sp.get("lng"), LNG_RANGE);
  const latitude = parseNumberIn(sp.get("lat"), LAT_RANGE);
  const zoom = parseNumberIn(sp.get("zoom"), ZOOM_RANGE);
  if (longitude === null || latitude === null || zoom === null) return null;
  return { longitude, latitude, zoom };
}

/** Rounds to `decimals` places, without trailing zeros ("12" not "12.00"). */
const round = (value: number, decimals: number) =>
  String(Number(value.toFixed(decimals)));

/** Into [-180, 180): panning past the antimeridian can unwrap the centre. */
const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** Updates that write the camera, rounded to keep the URL short. */
export function viewportUpdates({
  longitude,
  latitude,
  zoom,
}: MapViewport): MapUrlUpdates {
  return {
    lng: round(wrapLng(longitude), LNG_LAT_DECIMALS),
    lat: round(latitude, LNG_LAT_DECIMALS),
    zoom: round(zoom, ZOOM_DECIMALS),
  };
}

/** `view=themes|shipping`; anything else (or absent) is the geographic map. */
export function parseMapView(raw: string | null | undefined): MapView {
  return raw === "themes" || raw === "shipping" ? raw : DEFAULT_MAP_VIEW;
}

/**
 * `view`, or for an old link without one, the retired `online=coverage`
 * ships-to map as `shipping`. The other `online` values are ignored.
 */
function parseViewParam(sp: SearchParamsLike): MapView {
  const view = sp.get("view");
  if (view !== null) return parseMapView(view);
  return sp.get("online") === "coverage" ? "shipping" : DEFAULT_MAP_VIEW;
}

/** `links=1..4` (whole numbers); anything else is the default. */
export function parseMinLinkStrength(raw: string | null | undefined): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return DEFAULT_MIN_LINK_STRENGTH;
  const value = Number(raw);
  return value >= MIN_LINK_STRENGTH_RANGE[0] &&
    value <= MIN_LINK_STRENGTH_RANGE[1]
    ? value
    : DEFAULT_MIN_LINK_STRENGTH;
}

/**
 * Updates that write the view; the default removes the param. Always drops
 * the retired `online`, so a legacy link can't bring it back.
 */
export function viewUpdates(view: MapView): MapUrlUpdates {
  return { view: view === DEFAULT_MAP_VIEW ? null : view, online: null };
}

/** Updates that write the minimum link strength; the default removes it. */
export function minLinkStrengthUpdates(strength: number): MapUrlUpdates {
  return {
    links: strength === DEFAULT_MIN_LINK_STRENGTH ? null : String(strength),
  };
}

/** `panel=online`; anything else (or absent) is no panel. */
export function parseMapPanel(raw: string | null | undefined): MapPanel | null {
  return raw === "online" ? raw : null;
}

/** Updates that open `panel`, or with null close any. */
export function panelUpdates(panel: MapPanel | null): MapUrlUpdates {
  return { panel };
}

/** Trimmed, or null when blank or too long for the search endpoint to accept. */
function parseCategory(raw: string | null): string | null {
  const category = raw?.trim();
  return category && category.length <= MAX_CATEGORY_LENGTH ? category : null;
}

/** `how`, or for an old link without it, `visit=1` as "Visit in person". */
function parseHowParam(sp: SearchParamsLike): HowToShop[] {
  const how = sp.get("how");
  if (how !== null) return parseHow(how);
  return sp.get("visit") === "1" ? ["visit"] : [];
}

export function parseMapUrlState(
  sp: SearchParamsLike,
  sectorSlugs: readonly string[],
): MapUrlState {
  const shop = sp.get("shop")?.trim() ? sp.get("shop") : null;
  const place = sp.get("place")?.trim() ? sp.get("place") : null;
  return {
    query: sp.get("q") ?? "",
    attributes: parseList(sp.get("attributes")),
    how: parseHowParam(sp),
    sectors: parseSectors(sp.get("sectors"), sectorSlugs),
    collab: sp.get("collab") === "1",
    offers: parseCollabTags(sp.get("offers")),
    needs: parseCollabTags(sp.get("needs")),
    category: parseCategory(sp.get("category")),
    shop,
    place: shop ? null : place,
    viewport: parseViewport(sp),
    layer: parseBoundaryLayer(sp.get("layer")),
    areas: sp.get("areas") === "1",
    view: parseViewParam(sp),
    minLinkStrength: parseMinLinkStrength(sp.get("links")),
    panel: parseMapPanel(sp.get("panel")),
  };
}

/**
 * Updates that write a how-to-shop selection. Always drops the legacy
 * `visit`, so it can't come back once `how` is removed.
 */
export function howUpdates(how: readonly HowToShop[]): MapUrlUpdates {
  return { how: serializeHow(how), visit: null };
}

/** Selecting a shop (or nothing) drops any selected place, and vice versa. */
export function selectionUpdates(
  selection: { shop: string | null } | { place: string | null },
): MapUrlUpdates {
  return "shop" in selection
    ? { shop: selection.shop, place: null }
    : { place: selection.place, shop: null };
}

/** Updates that remove every filter param (see `FILTER_PARAMS`). */
export function clearFilterUpdates(): MapUrlUpdates {
  return Object.fromEntries(FILTER_PARAMS.map((key) => [key, null]));
}

/**
 * Applies `updates` to an existing query string and returns the new one
 * (without "?"). Params not mentioned in `updates` are kept as they are.
 */
export function applyUrlUpdates(search: string, updates: MapUrlUpdates) {
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(updates)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params.toString();
}

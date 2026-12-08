import type { MapShop } from "./types";
import type { ShippingScopeValue } from "~/lib/constants/shipping-scope";

/**
 * "How to shop": the ways a customer can get a shop's work, from
 * `MapShop.reach`. A shop can match several (a storefront that also ships).
 */

// ---------------------------------------------------------------------------
// How to shop
// ---------------------------------------------------------------------------

export type HowToShop = "visit" | "local" | "ships";

/** The options, in display and URL order. */
export const HOW_TO_SHOP: readonly { value: HowToShop; label: string }[] = [
  { value: "visit", label: "Visit in person" },
  { value: "local", label: "Comes to you / by appointment" },
  { value: "ships", label: "Ships or sells online" },
];

const HOW_VALUES = HOW_TO_SHOP.map((option) => option.value);

export const isHowToShop = (value: string): value is HowToShop =>
  (HOW_VALUES as readonly string[]).includes(value);

/**
 * Does `shop` match each option?
 * - visit: a storefront.
 * - local: serves a radius, or is a home-based/area shop that isn't online-only
 *   (met by arrangement in its area).
 * - ships: ships anywhere or sells online.
 */
export const HOW_TO_SHOP_PREDICATES: Record<
  HowToShop,
  (shop: MapShop) => boolean
> = {
  visit: (shop) => shop.reach.visit,
  local: (shop) =>
    shop.reach.serviceRadiusMiles !== null ||
    (!shop.reach.visit && !shop.onlineOnly),
  ships: (shop) => shop.reach.sellsOnline || shop.reach.shipsTo !== "NONE",
};

/** True when `shop` matches any of `how`; an empty list matches every shop. */
export function matchesHow(shop: MapShop, how: readonly HowToShop[]): boolean {
  return how.length === 0 || how.some((h) => HOW_TO_SHOP_PREDICATES[h](shop));
}

/**
 * Reads a `how=visit,ships` list: known values only, de-duplicated, in
 * `HOW_TO_SHOP` order so equal selections give equal URLs.
 */
export function parseHow(raw: string | null | undefined): HowToShop[] {
  if (!raw) return [];
  const picked = new Set(raw.split(",").map((part) => part.trim()));
  return HOW_VALUES.filter((value) => picked.has(value));
}

/** The `how` param value for a selection, or null to remove it. */
export function serializeHow(how: readonly HowToShop[]): string | null {
  const canonical = HOW_VALUES.filter((value) => how.includes(value));
  return canonical.length > 0 ? canonical.join(",") : null;
}

// ---------------------------------------------------------------------------
// Online-only views (Phase 1 comparison)
// ---------------------------------------------------------------------------

/**
 * How online-only shops are shown, switchable live with `?online=`:
 * a side panel, a parcel icon near their home area, or a ships-to map.
 */
export type OnlineView = "panel" | "pins" | "coverage";

export const DEFAULT_ONLINE_VIEW: OnlineView = "pins";

export const ONLINE_VIEWS: readonly { value: OnlineView; label: string }[] = [
  { value: "panel", label: "Side panel" },
  { value: "pins", label: "Map icon" },
  { value: "coverage", label: "Ships-to map" },
];

/** `?online=` value, defaulting to `pins` for anything unknown or missing. */
export function parseOnlineView(raw: string | null | undefined): OnlineView {
  return ONLINE_VIEWS.some((view) => view.value === raw)
    ? (raw as OnlineView)
    : DEFAULT_ONLINE_VIEW;
}

// ---------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------

const SHIPS_TO_COPY: Record<ShippingScopeValue, string | null> = {
  NONE: null,
  MICHIGAN: "Ships within Michigan",
  US: "Ships across the US",
  US_CANADA: "Ships to the US & Canada",
  INTERNATIONAL: "Ships worldwide",
};

/** A badge line like "Ships across the US"; null when it doesn't ship. */
export function formatShipsTo(scope: ShippingScopeValue): string | null {
  return SHIPS_TO_COPY[scope];
}

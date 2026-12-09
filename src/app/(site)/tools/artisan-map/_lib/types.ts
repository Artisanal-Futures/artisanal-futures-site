import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import type { ShippingScopeValue } from "~/lib/constants/shipping-scope";

/** A shop's public "Open to collaborate" listing. */
export type MapShopCollab = {
  /** Kinds of help the shop can offer. */
  offerTags: CollaborationTag[];
  /** Kinds of help the shop is looking for. */
  needTags: CollaborationTag[];
  offers: string | null;
  needs: string | null;
};

/** How customers can get a shop's work. */
export type MapShopReach = {
  /** A storefront customers can visit. */
  visit: boolean;
  /** Serves customers within this many miles of its location; null if unset. */
  serviceRadiusMiles: number | null;
  /** Farthest it ships; "NONE" when it doesn't. */
  shipsTo: ShippingScopeValue;
  /** Sells through its own site or a marketplace. */
  sellsOnline: boolean;
};

export type MapShop = {
  id: string;
  /** Public profile slug; null until one is generated. */
  slug: string | null;
  name: string;
  ownerName: string;
  logoPhoto: string | null;
  ownerPhoto: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  /** Short plain-text bio (or description) shown on the shop card. */
  about: string | null;
  attributeTags: string[];
  /** Sector slug, which colors the pin; "other" when the shop has none. */
  sector: string;
  /** "City, ST", one part, or null. Never a street address. */
  locality: string | null;
  /**
   * Exact for a storefront geocoded from its street, otherwise the
   * server-offset approximate location; null if not geocoded.
   */
  location: { lat: number; lng: number } | null;
  /** "exact" only for a storefront pinned at its street address. */
  precision: "exact" | "approximate";
  /** Public street line, only for an exact (storefront) pin. */
  streetAddress?: string | null;
  /** Public products listed by the shop. */
  productCount: number;
  /** Public services listed by the shop. */
  serviceCount: number;
  /** Category names of the shop's public products and services. */
  categories: string[];
  /** Joined within the last 30 days. */
  isNew: boolean;
  /** Open-to-collaborate listing; null when the shop hasn't filled one in. */
  collab: MapShopCollab | null;
  /** How customers can get the shop's work. */
  reach: MapShopReach;
  /**
   * Ships or sells online, isn't a storefront and has no service radius: its
   * pin is only a home area, not a place to go. Computed on the server.
   */
  onlineOnly: boolean;
};

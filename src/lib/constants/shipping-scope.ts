/**
 * How far a shop ships (`Shop.shipsTo`). Mirrors the Prisma `ShippingScope`
 * enum without importing it, so client code can use these. Each scope covers
 * the ones before it: US includes Michigan, INTERNATIONAL includes everything.
 */
export const SHIPPING_SCOPES = [
  "NONE",
  "MICHIGAN",
  "US",
  "US_CANADA",
  "INTERNATIONAL",
] as const;

export type ShippingScopeValue = (typeof SHIPPING_SCOPES)[number];

export const SHIPPING_SCOPE_LABELS: Record<ShippingScopeValue, string> = {
  NONE: "None",
  MICHIGAN: "Michigan",
  US: "United States",
  US_CANADA: "US & Canada",
  INTERNATIONAL: "Worldwide",
};

export const isShippingScope = (value: unknown): value is ShippingScopeValue =>
  (SHIPPING_SCOPES as readonly unknown[]).includes(value);

/** Largest service radius the admin form accepts, in miles. */
export const MAX_SERVICE_RADIUS_MILES = 500;

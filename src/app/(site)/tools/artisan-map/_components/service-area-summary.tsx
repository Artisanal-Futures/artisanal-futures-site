"use client";

import { useEffect, useMemo, useState } from "react";

import type { MapShop } from "../_lib/types";
import type { LatLng } from "~/lib/geo/distance";

import { BOUNDARY_LAYERS, loadBoundary } from "../_lib/boundaries";
import {
  checkServiceArea,
  formatServiceAreaCheck,
  formatServiceRadius,
  SERVICE_ZIP_LIMIT,
  zipsInServiceArea,
} from "../_lib/service-zips";

/**
 * Detroit-area ZIP polygons, fetched the first time a card with a service
 * radius shows and shared after that. Null while loading or if the file
 * can't be had; the card then just leaves the ZIP line out.
 */
function useZipCodes(): GeoJSON.FeatureCollection | null {
  const [zips, setZips] = useState<GeoJSON.FeatureCollection | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadBoundary(BOUNDARY_LAYERS.zip.url)
      .then((data) => {
        if (!cancelled) setZips(data.geojson);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return zips;
}

/** "Covers about: 48201, 48207 +4 more"; nothing while loading or empty. */
function ZipList({
  center,
  radiusMiles,
}: {
  center: LatLng;
  radiusMiles: number;
}) {
  const zipFile = useZipCodes();
  const zips = useMemo(
    () => (zipFile ? zipsInServiceArea(zipFile, center, radiusMiles) : []),
    [zipFile, center, radiusMiles],
  );
  const [expanded, setExpanded] = useState(false);
  if (zips.length === 0) return null;
  const hidden = zips.length - SERVICE_ZIP_LIMIT;
  const shown =
    expanded || hidden <= 0 ? zips : zips.slice(0, SERVICE_ZIP_LIMIT);
  return (
    <p className="text-muted-foreground">
      Covers about: <span className="tabular-nums">{shown.join(", ")}</span>
      {hidden > 0 && (
        <>
          {" "}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className="text-foreground focus-visible:outline-foreground cursor-pointer rounded-sm whitespace-nowrap underline underline-offset-2 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:py-3"
          >
            {expanded ? "Show fewer" : `+${hidden} more`}
            <span className="sr-only"> ZIP codes</span>
          </button>
        </>
      )}
    </p>
  );
}

/**
 * The service radius in words: the radius and place, the ZIP codes the
 * circle touches, and (after "Near me") whether the viewer is inside it.
 * Everything is measured from the approximate pin, so the copy hedges.
 */
export function ServiceAreaSummary({
  shop,
  radiusMiles,
  userLocation,
}: {
  shop: MapShop;
  radiusMiles: number;
  userLocation: LatLng | null;
}) {
  const location = shop.location;
  const check =
    userLocation && location
      ? checkServiceArea(userLocation, location, radiusMiles)
      : null;

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span>{formatServiceRadius(radiusMiles, shop.locality)}</span>
      {location && (
        <ZipList key={shop.id} center={location} radiusMiles={radiusMiles} />
      )}
      {check && <p>{formatServiceAreaCheck(check)}</p>}
    </div>
  );
}

"use client";

import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  FilterSpecification,
} from "maplibre-gl";
import type { LayerProps } from "react-map-gl/maplibre";
import { useEffect, useMemo, useState } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import type { BoundaryData } from "../_lib/boundaries";
import type { CoverageRegion } from "../_lib/coverage";
import type { MapShop } from "../_lib/types";
import type { MapTheme } from "./map-style";

import { loadBoundary } from "../_lib/boundaries";
import {
  countCoverage,
  COVERAGE_CENTROIDS,
  COVERAGE_REGION_LABELS,
  COVERAGE_REGIONS,
  regionsForScope,
} from "../_lib/coverage";
import {
  basemapLabelColors,
  MAP_BRAND_COLORS,
  MAP_FONT_BOLD,
} from "./map-style";

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const COVERAGE_URL = "/map/coverage/coverage-regions.v1.geojson";
const SOURCE_ID = "artisan-coverage";
const LABEL_SOURCE_ID = "artisan-coverage-labels";

const ATTRIBUTION =
  'Regions: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>';

/** Draw order: big regions first, so Michigan sits on top of the US. */
const SORT_KEY: Record<CoverageRegion, number> = {
  WORLD: 0,
  CA: 1,
  US: 2,
  MI: 3,
};

/** Not in the file: the whole map, under everything else. */
const WORLD_POLYGON: GeoJSON.Polygon = {
  type: "Polygon",
  coordinates: [
    [
      [-180, -85],
      [180, -85],
      [180, 85],
      [-180, 85],
      [-180, -85],
    ],
  ],
};

type CoverageProps = {
  region: CoverageRegion;
  count: number;
  /** count / the busiest region's count, 0..1. */
  ratio: number;
  text: string;
  sort: number;
};

type CoverageStatus = "loading" | "ready" | "error";

const isRegion = (value: unknown): value is CoverageRegion =>
  (COVERAGE_REGIONS as readonly unknown[]).includes(value);

/** The regions file, via the boundary overlay's request cache. */
function useCoverageRegions(): {
  status: CoverageStatus;
  data: BoundaryData | null;
} {
  const [state, setState] = useState<{
    status: CoverageStatus;
    data: BoundaryData | null;
  }>({ status: "loading", data: null });

  useEffect(() => {
    let cancelled = false;
    loadBoundary(COVERAGE_URL)
      .then((data) => {
        if (!cancelled) setState({ status: "ready", data });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.warn("[artisan-map] Coverage regions unavailable", err);
        setState({ status: "error", data: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

/** Shops per region, or for one selected shop, just the regions it reaches. */
function regionCounts(
  shops: readonly MapShop[],
  selectedShop: MapShop | null,
): Record<CoverageRegion, number> {
  if (!selectedShop) return countCoverage(shops);
  const reached = regionsForScope(selectedShop.reach.shipsTo);
  return Object.fromEntries(
    COVERAGE_REGIONS.map((region) => [
      region,
      reached.includes(region) ? 1 : 0,
    ]),
  ) as Record<CoverageRegion, number>;
}

function buildCollections(
  file: BoundaryData | null,
  shops: readonly MapShop[],
  selectedShop: MapShop | null,
) {
  const counts = regionCounts(shops, selectedShop);
  const max = Math.max(1, ...Object.values(counts));
  const props = (region: CoverageRegion): CoverageProps => {
    const count = counts[region];
    const label = COVERAGE_REGION_LABELS[region];
    return {
      region,
      count,
      // One shop's regions are all "reached": a flat, lighter tint, since
      // the nested regions stack anyway.
      ratio: selectedShop ? (count > 0 ? 0.5 : 0) : count / max,
      text: selectedShop ? label : `${label} · ${count}`,
      sort: SORT_KEY[region],
    };
  };

  const areas: GeoJSON.Feature<GeoJSON.Geometry, CoverageProps>[] = [];
  const labels: GeoJSON.Feature<GeoJSON.Point, CoverageProps>[] = [];
  const labelled = new Set<CoverageRegion>();

  if (file) {
    areas.push({
      type: "Feature",
      geometry: WORLD_POLYGON,
      properties: props("WORLD"),
    });
    for (const feature of file.geojson.features) {
      const region = (feature.properties as { region?: unknown } | null)
        ?.region;
      if (!isRegion(region) || !feature.geometry) continue;
      if (feature.geometry.type === "Point") {
        labels.push({
          type: "Feature",
          geometry: feature.geometry,
          properties: props(region),
        });
        labelled.add(region);
      } else {
        areas.push({
          type: "Feature",
          geometry: feature.geometry,
          properties: props(region),
        });
      }
    }
  }
  // Without the file (or a label point in it), regions sit at fixed centroids.
  for (const region of COVERAGE_REGIONS) {
    if (labelled.has(region)) continue;
    labels.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: COVERAGE_CENTROIDS[region] },
      properties: props(region),
    });
  }

  return {
    areas: { type: "FeatureCollection", features: areas },
    labels: { type: "FeatureCollection", features: labels },
  } satisfies Record<string, GeoJSON.FeatureCollection>;
}

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

const HAS_SHOPS: ExpressionSpecification = [">", ["get", "count"], 0];
const NOT_WORLD: FilterSpecification = ["!=", ["get", "region"], "WORLD"];
const RATIO: ExpressionSpecification = ["get", "ratio"];

function buildLayers(theme: MapTheme) {
  const color = MAP_BRAND_COLORS[theme].accent;
  const ink = MAP_BRAND_COLORS[theme].ink;
  const { halo } = basemapLabelColors(theme);

  // Darker where more shops ship. The world tint stays faint: it covers the
  // whole map, under the other regions.
  const fillOpacity: DataDrivenPropertyValueSpecification<number> = [
    "case",
    ["==", ["get", "count"], 0],
    0,
    ["==", ["get", "region"], "WORLD"],
    ["+", 0.04, ["*", 0.12, RATIO]],
    ["+", 0.1, ["*", 0.38, RATIO]],
  ];

  const fill: LayerProps = {
    id: `${SOURCE_ID}-fill`,
    type: "fill",
    layout: { "fill-sort-key": ["get", "sort"] },
    paint: { "fill-color": color, "fill-opacity": fillOpacity },
  };

  const outline: LayerProps = {
    id: `${SOURCE_ID}-line`,
    type: "line",
    filter: NOT_WORLD,
    layout: { "line-join": "round" },
    paint: {
      "line-color": color,
      "line-opacity": ["case", HAS_SHOPS, 0.85, 0.25],
      "line-width": ["case", HAS_SHOPS, 1.5, 0.75],
    },
  };

  // The fallback: a circle per region, its area proportional to the count.
  const circles: LayerProps = {
    id: `${LABEL_SOURCE_ID}-circle`,
    type: "circle",
    filter: HAS_SHOPS,
    paint: {
      "circle-radius": ["+", 8, ["*", 32, ["sqrt", RATIO]]],
      "circle-color": color,
      "circle-opacity": 0.35,
      "circle-stroke-width": 1.5,
      "circle-stroke-color": color,
    },
  };

  const labels: LayerProps = {
    id: `${LABEL_SOURCE_ID}-text`,
    type: "symbol",
    filter: HAS_SHOPS,
    layout: {
      "text-field": ["get", "text"],
      "text-font": MAP_FONT_BOLD,
      "text-size": 13,
      "text-max-width": 10,
      "text-padding": 2,
    },
    paint: {
      "text-color": ink,
      "text-halo-color": halo,
      "text-halo-width": 1.5,
    },
  };

  return { fill, outline, circles, labels };
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

/**
 * The "Ships-to map": Michigan, the US, Canada and the world, each shaded by
 * how many of the current results ship there. With a shop selected, only that
 * shop's regions. If the regions file can't load, proportional circles at
 * fixed centroids stand in, so the view still works.
 */
export function CoverageOverlay({
  shops,
  selectedShop,
  theme,
  beforeId,
}: {
  /** The filtered results. */
  shops: readonly MapShop[];
  selectedShop: MapShop | null;
  theme: MapTheme;
  /** Bottom-most Artisan Map layer; the shading is drawn beneath it. */
  beforeId: string;
}) {
  const { status, data } = useCoverageRegions();
  const fallback = status === "error";
  const layers = useMemo(() => buildLayers(theme), [theme]);
  const collections = useMemo(
    () => buildCollections(data, shops, selectedShop),
    [data, shops, selectedShop],
  );

  if (status === "loading") return null;

  return (
    <>
      {!fallback && (
        <Source
          id={SOURCE_ID}
          type="geojson"
          data={collections.areas}
          attribution={ATTRIBUTION}
        >
          <Layer {...layers.fill} beforeId={beforeId} />
          <Layer {...layers.outline} beforeId={beforeId} />
        </Source>
      )}
      <Source id={LABEL_SOURCE_ID} type="geojson" data={collections.labels}>
        {fallback && <Layer {...layers.circles} beforeId={beforeId} />}
        {/* On top of the basemap's own place names, so ours win collisions. */}
        <Layer {...layers.labels} />
      </Source>
    </>
  );
}

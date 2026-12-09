"use client";

import type { LayerProps } from "react-map-gl/maplibre";
import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import type { MapShop } from "../_lib/types";
import type { MapTheme } from "./map-style";
import type { DisplaySector } from "~/lib/constants/shop-sectors";

import { serviceAreaCollection } from "../_lib/service-areas";
import { MAP_BRAND_COLORS, sectorColorExpr } from "./map-style";

const SOURCE_ID = "artisan-service-areas";
const SELECTED_SOURCE_ID = "artisan-selected-service-area";
const PREVIEW_SOURCE_ID = "artisan-preview-service-area";

/** Translucent enough that overlapping areas build up like a heat map. */
const FILL_OPACITY = 0.08;
const LINE_OPACITY = 0.4;

const EMPTY: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function buildLayers(theme: MapTheme, sectors: readonly DisplaySector[]) {
  const sectorColor = sectorColorExpr(theme, sectors);
  const { ink } = MAP_BRAND_COLORS[theme];

  const fill: LayerProps = {
    id: `${SOURCE_ID}-fill`,
    type: "fill",
    paint: { "fill-color": sectorColor, "fill-opacity": FILL_OPACITY },
  };
  const line: LayerProps = {
    id: `${SOURCE_ID}-line`,
    type: "line",
    layout: { "line-join": "round" },
    paint: {
      "line-color": sectorColor,
      "line-opacity": LINE_OPACITY,
      "line-width": 1,
    },
  };
  // The selected shop's area, in ink, whether or not the view is on.
  const selectedFill: LayerProps = {
    id: `${SELECTED_SOURCE_ID}-fill`,
    type: "fill",
    paint: { "fill-color": sectorColor, "fill-opacity": 0.08 },
  };
  const selectedLine: LayerProps = {
    id: `${SELECTED_SOURCE_ID}-line`,
    type: "line",
    layout: { "line-join": "round" },
    paint: {
      "line-color": ink,
      "line-opacity": 0.85,
      "line-width": 2,
      "line-dasharray": [3, 2],
    },
  };
  // A hovered or focused shop's area: like the selected one but lighter
  // (thinner, finer dashes, fainter fill). Ink at 0.8 still clears 4:1
  // against every basemap colour under up to four stacked area fills.
  const previewFill: LayerProps = {
    id: `${PREVIEW_SOURCE_ID}-fill`,
    type: "fill",
    paint: { "fill-color": sectorColor, "fill-opacity": 0.05 },
  };
  const previewLine: LayerProps = {
    id: `${PREVIEW_SOURCE_ID}-line`,
    type: "line",
    layout: { "line-join": "round" },
    paint: {
      "line-color": ink,
      "line-opacity": 0.8,
      "line-width": 1.5,
      "line-dasharray": [2, 2],
    },
  };
  return {
    fill,
    line,
    previewFill,
    previewLine,
    selectedFill,
    selectedLine,
  };
}

/**
 * Service areas: a circle of each shop's service radius around its public
 * (already jittered) location, in its sector colour. Drawn beneath every
 * Artisan Map layer (`beforeId`) so pins stay on top. The selected shop's
 * circle is always outlined, even with the view off, and so, more lightly, is
 * a previewed (hovered or focused) shop's.
 */
export function ServiceAreaOverlay({
  shops,
  visible,
  selectedShop,
  previewShop = null,
  theme,
  sectors,
  beforeId,
}: {
  /** Shops on the map; those without a radius or location are skipped. */
  shops: readonly MapShop[];
  /** The "Service areas" layer toggle. */
  visible: boolean;
  selectedShop: MapShop | null;
  /** A hovered or focused shop to preview; never the selected one. */
  previewShop?: MapShop | null;
  theme: MapTheme;
  sectors: readonly DisplaySector[];
  /** Bottom-most Artisan Map layer; the overlay is drawn beneath it. */
  beforeId: string;
}) {
  const layers = useMemo(() => buildLayers(theme, sectors), [theme, sectors]);
  const areas = useMemo(
    () => (visible ? serviceAreaCollection(shops) : EMPTY),
    [visible, shops],
  );
  const previewArea = useMemo(
    () => (previewShop ? serviceAreaCollection([previewShop]) : EMPTY),
    [previewShop],
  );
  const selectedArea = useMemo(
    () => (selectedShop ? serviceAreaCollection([selectedShop]) : EMPTY),
    [selectedShop],
  );

  return (
    <>
      <Source id={SOURCE_ID} type="geojson" data={areas}>
        <Layer {...layers.fill} beforeId={beforeId} />
        <Layer {...layers.line} beforeId={beforeId} />
      </Source>
      <Source id={PREVIEW_SOURCE_ID} type="geojson" data={previewArea}>
        <Layer {...layers.previewFill} beforeId={beforeId} />
        <Layer {...layers.previewLine} beforeId={beforeId} />
      </Source>
      <Source id={SELECTED_SOURCE_ID} type="geojson" data={selectedArea}>
        <Layer {...layers.selectedFill} beforeId={beforeId} />
        <Layer {...layers.selectedLine} beforeId={beforeId} />
      </Source>
    </>
  );
}

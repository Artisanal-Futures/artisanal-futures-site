"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import "./artisan-map.css";

import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MaplibreMap,
  MapStyleImageMissingEvent,
  SymbolLayerSpecification,
} from "maplibre-gl";
import type { CSSProperties } from "react";
import type {
  LayerProps,
  MapLayerMouseEvent,
  MapRef,
  ViewStateChangeEvent,
} from "react-map-gl/maplibre";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Loader2, LocateFixed, Minus, Plus } from "lucide-react";
import MapGL, {
  AttributionControl,
  Layer,
  Marker,
  Source,
  useMap,
} from "react-map-gl/maplibre";
import { toast } from "sonner";

import type { ConnectionProperties } from "../_lib/arcs";
import type { BoundaryLayerId, LngLatBoundsTuple } from "../_lib/boundaries";
import type { RelatedPeer } from "../_lib/related";
import type { MapShop } from "../_lib/types";
import type { MapViewport } from "../_lib/url-state";
import type { MapKeyFlags } from "./map-legend";
import type { MapTheme } from "./map-style";
import type { MapPlacePin } from "~/lib/constants/shop-connections";
import type { DisplaySector } from "~/lib/constants/shop-sectors";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";

import { connectionFeatures } from "../_lib/arcs";
import { DETROIT_BOUNDS, isOffDetroit } from "../_lib/boundaries";
import { groupCoLocatedShops } from "../_lib/co-located";
import { COVERAGE_BOUNDS } from "../_lib/coverage";
import { placeKey } from "../_lib/related";
import { serviceAreaBounds } from "../_lib/service-areas";
import { BoundaryOverlay, useBoundaryData } from "./boundary-overlay";
import { CoverageOverlay } from "./coverage-overlay";
import { MapIconButton } from "./map-icon-button";
import { MapLayersControl } from "./map-layers-control";
import { MapKey } from "./map-legend";
import { useMapSectors } from "./map-sectors-context";
import {
  MAP_BRAND_COLORS,
  MAP_FONT_BOLD,
  sectorColorExpr,
  useArtisanMapStyle,
  useMapTheme,
} from "./map-style";
import {
  createParcelImage,
  createPinImage,
  createPlaceImage,
  createUpcomingPlaceImage,
  PARCEL_IMAGE_ID,
  PIN_IMAGE_ID,
  PIN_PIXEL_RATIO,
  PIN_TIP_INSET,
  PIN_VISUAL_HEIGHT,
  PLACE_IMAGE_ID,
  PLACE_TIP_INSET,
  PLACE_UPCOMING_IMAGE_ID,
} from "./pin-image";
import { ServiceAreaOverlay } from "./service-area-overlay";
import { usePrefersReducedMotion } from "./use-reduced-motion";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * MapLibre v6 derives its worker URL from `import.meta.url`, which the bundler
 * rewrites, so point it at the worker file emitted as a static asset instead.
 */
const MAPLIBRE_WORKER_URL = new URL(
  "maplibre-gl/dist/maplibre-gl-worker.mjs",
  import.meta.url,
).toString();

/** Home view: most shops are in or near Detroit, so the map never opens on the whole US. */
const HOME_VIEW = {
  longitude: (DETROIT_BOUNDS[0][0] + DETROIT_BOUNDS[1][0]) / 2,
  latitude: (DETROIT_BOUNDS[0][1] + DETROIT_BOUNDS[1][1]) / 2,
  zoom: 10,
} as const;

const SOURCE_ID = "artisan-shops";
/** Online-only shops: parcels, never clustered. */
const ONLINE_SOURCE_ID = "artisan-online-shops";
const SELECTED_SOURCE_ID = "artisan-selected-shop";
const ONLINE_PIN_LAYER_ID = "artisan-online-pins";
const AREA_RING_LAYER_ID = "artisan-area-rings";
const CLUSTER_LAYER_ID = "artisan-clusters";
const CLUSTER_COUNT_LAYER_ID = "artisan-cluster-count";
const SELECTED_RING_LAYER_ID = "artisan-selected-ring";
const SELECTED_SHADOW_LAYER_ID = "artisan-selected-shadow";
const SELECTED_PIN_LAYER_ID = "artisan-selected-pin";
const SELECTED_BADGE_LAYER_ID = "artisan-selected-badge";
const SELECTED_BADGE_COUNT_LAYER_ID = "artisan-selected-badge-count";
const ONLINE_LABEL_LAYER_ID = "artisan-online-label";
const SELECTED_LABEL_LAYER_ID = "artisan-selected-label";

/** Shadow, pin, count badge and name layers for one source of pins. */
function pinLayerIds(prefix: string) {
  return {
    shadow: `${prefix}-pin-shadow`,
    pin: `${prefix}-pins`,
    badge: `${prefix}-pin-badge`,
    badgeCount: `${prefix}-pin-badge-count`,
    label: `${prefix}-pin-label`,
  };
}
const MAIN_PIN_IDS = pinLayerIds("artisan");
const PIN_LAYER_ID = MAIN_PIN_IDS.pin;

/**
 * The selected shop's connections: their pins leave the clustered and online
 * sources for this unclustered one, so every peer is a pin of its own.
 */
const NETWORK_SOURCE_ID = "artisan-network-shops";
const NETWORK_PIN_IDS = pinLayerIds("artisan-network");
const CONNECTIONS_SOURCE_ID = "artisan-connections";
const CONNECTION_LAYER_ID = "artisan-connection-lines";

/** Non-shop places (co-ops, markets, venues), never clustered. */
const PLACES_SOURCE_ID = "artisan-places";
const PLACE_RING_LAYER_ID = "artisan-place-ring";
const PLACE_PIN_LAYER_ID = "artisan-place-pins";
const PLACE_LABEL_LAYER_ID = "artisan-place-label";

const INTERACTIVE_LAYER_IDS = [
  SELECTED_PIN_LAYER_ID,
  PLACE_PIN_LAYER_ID,
  NETWORK_PIN_IDS.pin,
  ONLINE_PIN_LAYER_ID,
  PIN_LAYER_ID,
  CLUSTER_LAYER_ID,
];
/** Layers the map key reads to say what is in view. */
const IN_VIEW_LAYER_IDS = [
  PIN_LAYER_ID,
  ONLINE_PIN_LAYER_ID,
  NETWORK_PIN_IDS.pin,
  SELECTED_PIN_LAYER_ID,
  CLUSTER_LAYER_ID,
  PLACE_PIN_LAYER_ID,
];
const PIN_LAYERS = new Set([
  PIN_LAYER_ID,
  ONLINE_PIN_LAYER_ID,
  NETWORK_PIN_IDS.pin,
  SELECTED_PIN_LAYER_ID,
]);
/** Sources whose features carry hover / selected feature-state. */
const STATEFUL_SOURCES = new Set([
  SOURCE_ID,
  ONLINE_SOURCE_ID,
  NETWORK_SOURCE_ID,
  CONNECTIONS_SOURCE_ID,
  PLACES_SOURCE_ID,
]);

/** Opacity of everything outside the selected shop's network. */
const DIM_OPACITY = 0.3;

const SELECTED_PIN_SCALE = 1.3;

/** Outline widths (px) around a pin: resting, hovered, selected. */
const PIN_HALO_WIDTH = 1.5;
const PIN_HOVER_HALO_WIDTH = 2.5;
const SELECTED_HALO_WIDTH = 2.5;
/** Ground ring under the selected pin's tip, so selection never relies on colour. */
const SELECTED_RING_RADIUS = 11;

/**
 * Count badge for pins shared by several shops. It sits on the pin head's
 * top-right; px offsets from the pin tip (the feature's coordinate) scale with
 * the enlarged selected pin.
 */
const BADGE_RADIUS = 8;
const BADGE_OFFSET_X = 9;
const BADGE_OFFSET_Y = PIN_VISUAL_HEIGHT - 3;

function badgeTranslate(scale: number): [number, number] {
  return [
    Math.round(BADGE_OFFSET_X * scale),
    -Math.round(BADGE_OFFSET_Y * scale),
  ];
}

/** Shop names show beside unclustered pins from this zoom. */
const LABEL_MIN_ZOOM = 12;
/** A connected shop's name shows sooner: there are only a few of them. */
const NETWORK_LABEL_MIN_ZOOM = 10;
const LABEL_SIZE = 12;

type LabelOffsets = (string | [number, number])[];

/**
 * Where a name may sit around a pin, in ems from the pin tip: right or left
 * of the head (10.5px radius, centred 23px up), under the tip (`below`), or
 * above the head and its count badge.
 */
function pinLabelOffsets(scale: number, below = 0.4): LabelOffsets {
  const x = 1.1 * scale;
  const y = -1.3 * scale;
  return [
    "left",
    [x, y],
    "right",
    [-x, y],
    "top",
    [0, below],
    "bottom",
    [0, -3.3 * scale],
  ];
}

/** Around a parcel (21×19px, centred on its point). */
function parcelLabelOffsets(scale: number): LabelOffsets {
  const x = 1.1 * scale;
  const y = 1 * scale;
  return ["left", [x, 0], "right", [-x, 0], "top", [0, y], "bottom", [0, -y]];
}

/**
 * Approximate pins sit 0.4-1.2 km from their locality centroid, so they get a
 * faint ~1.2 km ring once zoomed in far enough for that to be readable. Circle
 * radii are in pixels: ~20px at z10 (about 1.2 km at US latitudes), doubling
 * per zoom level so the ring keeps its ground size.
 */
const AREA_RING_MIN_ZOOM = 10;
const AREA_RING_RADIUS_Z10 = 20;
const FIT_PADDING = 60;
const FIT_MAX_ZOOM = 10;
const SELECT_MIN_ZOOM = 11;
const NEAR_ME_ZOOM = 9;
/** Room for the view switch and the right rail when framing shipping. */
const COVERAGE_PADDING = { top: 72, right: 64, bottom: 24, left: 24 };

/** "Show all": a text button, as tall as the rail's icon buttons. */
const SHOW_ALL_CLASS =
  "border-border bg-card text-foreground hover:bg-secondary h-8 rounded-md border px-2.5 text-xs font-medium shadow-sm pointer-coarse:h-11 pointer-coarse:px-3 pointer-coarse:text-sm";

/** Hover dwell before a shop's service circle is previewed. */
const SERVICE_PREVIEW_DELAY_MS = 150;

/** Map left visible beside a docked card, however wide the card. */
const MIN_VISIBLE_WIDTH = 160;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export type ArtisanMapProps = {
  /** Already filtered; shops with `location === null` are ignored. */
  shops: MapShop[];
  selectedShopId: string | null;
  hoveredShopId: string | null;
  onSelectShop: (id: string | null) => void;
  onHoverShop?: (id: string | null) => void;
  /** Called when "Near me" resolves the viewer's position (used for distances in the list). */
  onUserLocationChange?: (loc: { lat: number; lng: number } | null) => void;
  /**
   * Camera to open on (e.g. from a shared URL). Read once on mount; when set,
   * the first fit-to-shops and the first fly-to-selection are skipped.
   */
  initialViewport?: MapViewport | null;
  /**
   * Called after the camera settles, whether the user or a filter moved it.
   * Not called for the automatic first fit, so an untouched map has no camera
   * to share.
   */
  onViewportChange?: (viewport: MapViewport) => void;
  /** Detroit boundary overlay drawn under the pins, or null for none. */
  boundaryLayer?: BoundaryLayerId | null;
  /** Shows the Layers control when provided. */
  onBoundaryLayerChange?: (layer: BoundaryLayerId | null) => void;
  /**
   * The shipping view: shaded regions for where shops ship replace the pins,
   * and the camera from before is put back on leaving it.
   */
  coverage?: boolean;
  /** Draw every shop's service-area circle. */
  serviceAreas?: boolean;
  /** Adds the "Service areas" checkbox to the Layers control. */
  onServiceAreasChange?: (on: boolean) => void;
  /**
   * Pixels covered by the docked card along the map's right edge, kept clear
   * when framing shops and flying to the selection.
   */
  rightInset?: number;
  /** The same along the left edge, for the docked "Online shops" panel. */
  leftInset?: number;
  /**
   * Height of a sheet fixed to the bottom of the viewport (the phone's
   * selection sheet). The part over the map is kept clear the same way, and
   * the attribution sits above it.
   */
  bottomInset?: number;
  /** Hide the right rail (while the phone's sheet is open). */
  controlsHidden?: boolean;
  /**
   * The selected shop's (or place's) connections, strongest first. Drawn as
   * arcs to unclustered pins while the rest of the map dims.
   */
  focusPeers?: RelatedPeer[];
  /** A connection hovered in the card; its arc and pin are highlighted. */
  highlightedPeerId?: string | null;
  /** Non-shop places; ones without a location are ignored. */
  places?: MapPlacePin[];
  /** Selected place id; the focus instead of a shop (never both). */
  selectedPlaceId?: string | null;
  hoveredPlaceId?: string | null;
  onSelectPlace?: (id: string | null) => void;
  onHoverPlace?: (id: string | null) => void;
  /** The selected shop's places, drawn with arcs like its peers. */
  focusPlaceIds?: readonly string[];
  /** Receives the map's API once it loads, and null when it unmounts. */
  onMapApiChange?: (api: ArtisanMapApi | null) => void;
  /**
   * Another view covers the map (the themes graph): shop layers and
   * controls are hidden, and the camera stays where it is.
   */
  suspended?: boolean;
  className?: string;
};

export type ArtisanMapApi = {
  /** Screen position (px from the map's top-left) of a coordinate. */
  project: (lngLat: { lng: number; lat: number }) => { x: number; y: number };
  /**
   * Frames the results now, without animating, if they changed since the
   * last fit (fits skipped while suspended catch up here).
   */
  fitToResults: () => void;
};

type LocatedShop = MapShop & { location: { lat: number; lng: number } };

type ShopFeatureProps = {
  /** First shop's id; stable per location and the promoted feature id. */
  groupId: string;
  shopId: string;
  name: string;
  precision: MapShop["precision"];
  /** Fills the pin; a shared pin uses its first shop's sector. */
  sector: MapShop["sector"];
  /** Shops sharing this pin (1 unless co-located storefronts). */
  count: number;
  /** Drawn as a parcel (general area) rather than a pin. */
  onlineOnly: boolean;
};

/** One map pin: the group's first shop plus how many shops share it. */
type PinGroup = { first: LocatedShop; count: number };

type LocatedPlace = MapPlacePin & { location: { lat: number; lng: number } };

type PlaceFeatureProps = {
  placeId: string;
  name: string;
  upcoming: boolean;
  selected: boolean;
  /** The selected place, or one of the selected shop's places. */
  focus: boolean;
};

/** Kinds of mark drawn in view, for the map key. */
type InView = {
  exact: boolean;
  approximate: boolean;
  parcels: boolean;
  clusters: boolean;
  shared: boolean;
  places: boolean;
  upcoming: boolean;
};
const NOTHING_IN_VIEW: InView = {
  exact: false,
  approximate: false,
  parcels: false,
  clusters: false,
  shared: false,
  places: false,
  upcoming: false,
};

const NO_PEERS: RelatedPeer[] = [];
const NO_PLACES: MapPlacePin[] = [];
const NO_PLACE_IDS: readonly string[] = [];
const NO_GROUP_IDS: ReadonlySet<string> = new Set();
const NO_CONNECTIONS: GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  ConnectionProperties
> = { type: "FeatureCollection", features: [] };

/** The peer offers what the shop needs, or needs what it offers. */
const isComplement = (peer: RelatedPeer) =>
  peer.reasons.some((r) => r.kind === "offers" || r.kind === "needs");

// ---------------------------------------------------------------------------
// Hooks / helpers
// ---------------------------------------------------------------------------

function isLocated(shop: MapShop): shop is LocatedShop {
  return (
    shop.location !== null &&
    Number.isFinite(shop.location.lat) &&
    Number.isFinite(shop.location.lng)
  );
}

function isLocatedPlace(place: MapPlacePin): place is LocatedPlace {
  return (
    place.location !== null &&
    Number.isFinite(place.location.lat) &&
    Number.isFinite(place.location.lng)
  );
}

function toFeatureCollection(
  pins: PinGroup[],
): GeoJSON.FeatureCollection<GeoJSON.Point, ShopFeatureProps> {
  return {
    type: "FeatureCollection",
    features: pins.map(({ first, count }) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [first.location.lng, first.location.lat],
      },
      properties: {
        groupId: first.id,
        shopId: first.id,
        name: first.name,
        precision: first.precision,
        sector: first.sector,
        count,
        onlineOnly: first.onlineOnly,
      },
    })),
  };
}

const PIN_IMAGES = {
  [PIN_IMAGE_ID]: createPinImage,
  [PARCEL_IMAGE_ID]: createParcelImage,
  [PLACE_IMAGE_ID]: createPlaceImage,
  [PLACE_UPCOMING_IMAGE_ID]: createUpcomingPlaceImage,
} as const;

function registerPinImage(map: MaplibreMap) {
  try {
    for (const [id, create] of Object.entries(PIN_IMAGES)) {
      if (!map.hasImage(id)) {
        map.addImage(id, create(), { sdf: true, pixelRatio: PIN_PIXEL_RATIO });
      }
    }
  } catch {
    // Style not ready yet; `style.load` / `styleimagemissing` will retry.
  }
}

/**
 * Registers the SDF pin and parcel images as early as possible and
 * re-registers them if a style swap drops them. Rendered as the first child
 * of <Map>.
 */
function PinImageRegistrar() {
  const { current } = useMap();
  useEffect(() => {
    const map = current?.getMap();
    if (!map) return;
    const onMissing = (e: MapStyleImageMissingEvent) => {
      if (e.id in PIN_IMAGES) registerPinImage(map);
    };
    const onStyleLoad = () => registerPinImage(map);
    registerPinImage(map);
    map.on("styleimagemissing", onMissing);
    map.on("style.load", onStyleLoad);
    return () => {
      map.off("styleimagemissing", onMissing);
      map.off("style.load", onStyleLoad);
    };
  }, [current]);
  return null;
}

// ---------------------------------------------------------------------------
// Layer definitions
// ---------------------------------------------------------------------------

function buildLayers(
  theme: MapTheme,
  selectedGroupId: string | null,
  sectors: readonly DisplaySector[],
  /** Hide every shop layer (the ships-to map replaces them). */
  hidden: boolean,
  /** A selected shop's connections are drawn: dim everything else. */
  focusActive: boolean,
) {
  const colors = MAP_BRAND_COLORS[theme];
  const sectorColor = sectorColorExpr(theme, sectors);
  const dim = focusActive ? DIM_OPACITY : 1;

  const notSelected: ExpressionSpecification = [
    "all",
    ["!", ["has", "point_count"]],
    ["!=", ["get", "groupId"], selectedGroupId ?? ""],
  ];

  const isShared: ExpressionSpecification = [">", ["get", "count"], 1];
  const isOnline: ExpressionSpecification = [
    "boolean",
    ["get", "onlineOnly"],
    false,
  ];
  const isPin: ExpressionSpecification = ["!", isOnline];

  const pinLayout: SymbolLayerSpecification["layout"] = {
    "icon-image": PIN_IMAGE_ID,
    "icon-anchor": "bottom",
    "icon-offset": [0, PIN_TIP_INSET],
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
  };

  // A parcel for an online-only shop, else the pin.
  const pinOrParcelLayout = (
    scale: number,
  ): SymbolLayerSpecification["layout"] => ({
    ...pinLayout,
    "icon-image": ["case", isOnline, PARCEL_IMAGE_ID, PIN_IMAGE_ID],
    "icon-anchor": ["case", isOnline, "center", "bottom"],
    "icon-offset": [
      "case",
      isOnline,
      ["literal", [0, 0]],
      ["literal", [0, PIN_TIP_INSET]],
    ],
    "icon-size": scale,
  });

  // Hover (and a selected pin, before the selected source takes it over)
  // only thickens the outline to ink; the sector fill never changes.
  const isHighlighted: ExpressionSpecification = [
    "any",
    ["boolean", ["feature-state", "selected"], false],
    ["boolean", ["feature-state", "hover"], false],
  ];

  const shadowPaint = {
    "circle-radius": 5,
    "circle-blur": 1,
    "circle-color": "#000000",
    "circle-opacity": 0.28,
    "circle-pitch-alignment": "map",
  } as const;

  // Drawn under everything else and never interactive: it only says "the
  // shop is somewhere around here".
  const areaRing: LayerProps = {
    id: AREA_RING_LAYER_ID,
    type: "circle",
    minzoom: AREA_RING_MIN_ZOOM,
    filter: [
      "all",
      ["!", ["has", "point_count"]],
      ["==", ["get", "precision"], "approximate"],
      // A parcel marks a general area already; no ring that reads as a place.
      isPin,
    ],
    paint: {
      "circle-radius": [
        "interpolate",
        ["exponential", 2],
        ["zoom"],
        AREA_RING_MIN_ZOOM,
        AREA_RING_RADIUS_Z10,
        AREA_RING_MIN_ZOOM + 8,
        AREA_RING_RADIUS_Z10 * 2 ** 8,
      ],
      "circle-color": sectorColor,
      "circle-opacity": [
        "interpolate",
        ["linear"],
        ["zoom"],
        AREA_RING_MIN_ZOOM,
        0,
        AREA_RING_MIN_ZOOM + 1,
        0.08 * dim,
      ],
      "circle-stroke-width": 1,
      "circle-stroke-color": sectorColor,
      "circle-stroke-opacity": [
        "interpolate",
        ["linear"],
        ["zoom"],
        AREA_RING_MIN_ZOOM,
        0,
        AREA_RING_MIN_ZOOM + 1,
        0.35 * dim,
      ],
      "circle-pitch-alignment": "map",
    },
  };

  const cluster: LayerProps = {
    id: CLUSTER_LAYER_ID,
    type: "circle",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": colors.cluster,
      "circle-radius": [
        "step",
        ["get", "shopCount"],
        17,
        5,
        21,
        15,
        26,
        50,
        32,
      ],
      "circle-opacity": dim,
      "circle-stroke-width": 3,
      "circle-stroke-color": colors.clusterStroke,
      "circle-stroke-opacity": 0.95 * dim,
    },
  };

  const clusterCount: LayerProps = {
    id: CLUSTER_COUNT_LAYER_ID,
    type: "symbol",
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["to-string", ["get", "shopCount"]],
      "text-font": MAP_FONT_BOLD,
      "text-size": 13,
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: { "text-color": colors.clusterText, "text-opacity": dim },
  };

  const pinPaint: SymbolLayerSpecification["paint"] = {
    "icon-color": sectorColor,
    "icon-halo-color": ["case", isHighlighted, colors.ink, colors.pinStroke],
    "icon-halo-width": [
      "case",
      isHighlighted,
      PIN_HOVER_HALO_WIDTH,
      PIN_HALO_WIDTH,
    ],
  };

  // A dimmed pin comes back to full strength while hovered.
  const iconOpacity = (opacity: number): ExpressionSpecification | number =>
    opacity === 1 ? 1 : ["case", isHighlighted, 1, opacity];

  // Online-only shops: a parcel at the shop's (approximate) home area.
  const onlinePins: LayerProps = {
    id: ONLINE_PIN_LAYER_ID,
    type: "symbol",
    filter: ["!=", ["get", "groupId"], selectedGroupId ?? ""],
    layout: {
      "icon-image": PARCEL_IMAGE_ID,
      "icon-anchor": "center",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: { ...pinPaint, "icon-opacity": iconOpacity(dim) },
  };

  // Ink ring on the ground around the selected pin's tip.
  const selectedRing: LayerProps = {
    id: SELECTED_RING_LAYER_ID,
    type: "circle",
    filter: isPin,
    paint: {
      "circle-radius": SELECTED_RING_RADIUS,
      "circle-color": colors.ink,
      "circle-opacity": 0.12,
      "circle-stroke-width": 2,
      "circle-stroke-color": colors.ink,
      "circle-pitch-alignment": "map",
    },
  };

  const selectedShadow: LayerProps = {
    id: SELECTED_SHADOW_LAYER_ID,
    type: "circle",
    filter: isPin,
    paint: { ...shadowPaint, "circle-radius": 6, "circle-opacity": 0.32 },
  };

  const selectedPin: LayerProps = {
    id: SELECTED_PIN_LAYER_ID,
    type: "symbol",
    layout: pinOrParcelLayout(SELECTED_PIN_SCALE),
    paint: {
      "icon-color": sectorColor,
      "icon-halo-color": colors.ink,
      "icon-halo-width": SELECTED_HALO_WIDTH,
    },
  };

  // Count badges for shared pins. Purely decorative: the pin underneath
  // takes the click, so these are never interactive.
  const badgeCircle = (scale: number, opacity = 1) =>
    ({
      type: "circle",
      paint: {
        "circle-radius": BADGE_RADIUS * scale,
        "circle-color": colors.cluster,
        "circle-opacity": opacity,
        "circle-stroke-width": 1.5,
        "circle-stroke-color": colors.clusterStroke,
        "circle-stroke-opacity": opacity,
        "circle-translate": badgeTranslate(scale),
        "circle-translate-anchor": "viewport",
      },
    }) satisfies Partial<LayerProps>;

  const badgeText = (scale: number, opacity = 1) =>
    ({
      type: "symbol",
      layout: {
        "text-field": ["to-string", ["get", "count"]],
        "text-font": MAP_FONT_BOLD,
        "text-size": 11 * scale,
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: {
        "text-color": colors.clusterText,
        "text-opacity": opacity,
        "text-translate": badgeTranslate(scale),
        "text-translate-anchor": "viewport",
      },
    }) satisfies Partial<LayerProps>;

  const selectedBadge: LayerProps = {
    id: SELECTED_BADGE_LAYER_ID,
    filter: isShared,
    ...badgeCircle(SELECTED_PIN_SCALE),
  };

  const selectedBadgeCount: LayerProps = {
    id: SELECTED_BADGE_COUNT_LAYER_ID,
    filter: isShared,
    ...badgeText(SELECTED_PIN_SCALE),
  };

  // Names, once zoomed in. A shared pin reads "First shop +N". Labels skip
  // a spot rather than overlap, and pins never block them.
  const nameLabel = (
    id: string,
    filter: FilterSpecification | null,
    offsets: NonNullable<
      SymbolLayerSpecification["layout"]
    >["text-variable-anchor-offset"],
    { minzoom = LABEL_MIN_ZOOM, opacity = 1 } = {},
  ): LayerProps => ({
    id,
    type: "symbol",
    minzoom,
    ...(filter ? { filter } : {}),
    layout: {
      "text-field": [
        "case",
        [">", ["get", "count"], 1],
        [
          "concat",
          ["get", "name"],
          " +",
          ["to-string", ["-", ["get", "count"], 1]],
        ],
        ["get", "name"],
      ],
      "text-font": MAP_FONT_BOLD,
      "text-size": LABEL_SIZE,
      "text-max-width": 10,
      "text-variable-anchor-offset": offsets,
      "text-justify": "auto",
      "text-optional": true,
      "text-padding": 2,
    },
    paint: {
      "text-color": colors.ink,
      "text-halo-color": colors.pinStroke,
      "text-halo-width": 1.5,
      "text-opacity": opacity,
    },
  });

  // Shadow, pin (or parcel), count badge and name for one source.
  const pinLayerSet = (
    ids: ReturnType<typeof pinLayerIds>,
    filter: ExpressionSpecification,
    { opacity, labelMinZoom }: { opacity: number; labelMinZoom: number },
  ) => {
    const shadow: LayerProps = {
      id: ids.shadow,
      type: "circle",
      filter: ["all", filter, isPin],
      paint: {
        ...shadowPaint,
        "circle-opacity": shadowPaint["circle-opacity"] * opacity,
      },
    };
    const pins: LayerProps = {
      id: ids.pin,
      type: "symbol",
      filter,
      layout: pinOrParcelLayout(1),
      paint: { ...pinPaint, "icon-opacity": iconOpacity(opacity) },
    };
    const badge: LayerProps = {
      id: ids.badge,
      filter: ["all", filter, isShared],
      ...badgeCircle(1, opacity),
    };
    const badgeCount: LayerProps = {
      id: ids.badgeCount,
      filter: ["all", filter, isShared],
      ...badgeText(1, opacity),
    };
    const label = nameLabel(
      ids.label,
      filter,
      [
        "case",
        isOnline,
        ["literal", parcelLabelOffsets(1)],
        ["literal", pinLabelOffsets(1)],
      ],
      { minzoom: labelMinZoom, opacity },
    );
    return { shadow, pins, badge, badgeCount, label };
  };

  const main = pinLayerSet(MAIN_PIN_IDS, notSelected, {
    opacity: dim,
    labelMinZoom: LABEL_MIN_ZOOM,
  });
  const network = pinLayerSet(
    NETWORK_PIN_IDS,
    ["!=", ["get", "groupId"], selectedGroupId ?? ""],
    { opacity: 1, labelMinZoom: NETWORK_LABEL_MIN_ZOOM },
  );

  const onlineLabel = nameLabel(
    ONLINE_LABEL_LAYER_ID,
    ["!=", ["get", "groupId"], selectedGroupId ?? ""],
    parcelLabelOffsets(1),
    { opacity: dim },
  );
  const selectedLabel = nameLabel(SELECTED_LABEL_LAYER_ID, null, [
    "case",
    isOnline,
    ["literal", parcelLabelOffsets(SELECTED_PIN_SCALE)],
    [
      "literal",
      pinLabelOffsets(
        SELECTED_PIN_SCALE,
        (SELECTED_RING_RADIUS + 2) / LABEL_SIZE,
      ),
    ],
  ]);

  // Arcs from the selected shop to its connections. Offer-meets-need links
  // take the accent; a hovered card row thickens its arc.
  const isHovered: ExpressionSpecification = [
    "boolean",
    ["feature-state", "hover"],
    false,
  ];
  const strengthWidth = (min: number, max: number): ExpressionSpecification => [
    "interpolate",
    ["linear"],
    ["get", "strength"],
    1,
    min,
    4,
    max,
  ];
  // Recorded links are solid sage, a little heavier, and drawn on top.
  const isRecorded: ExpressionSpecification = [
    "boolean",
    ["get", "recorded"],
    false,
  ];
  const connections: LayerProps = {
    id: CONNECTION_LAYER_ID,
    type: "line",
    layout: {
      "line-cap": "round",
      "line-join": "round",
      "line-sort-key": ["case", isRecorded, 1, 0],
    },
    paint: {
      "line-color": [
        "case",
        isRecorded,
        colors.accent,
        ["boolean", ["get", "complement"], false],
        colors.accentActive,
        colors.ink,
      ],
      "line-width": [
        "case",
        isHovered,
        ["case", isRecorded, 7.5, strengthWidth(3, 7)],
        ["case", isRecorded, 5.5, strengthWidth(1.5, 5)],
      ],
      "line-opacity": [
        "case",
        isRecorded,
        ["case", isHovered, 1, 0.9],
        ["case", isHovered, 0.9, 0.55],
      ],
    },
  };

  // Places: an ink marker (dashed while not open yet), named like shops.
  const isUpcoming: ExpressionSpecification = [
    "boolean",
    ["get", "upcoming"],
    false,
  ];
  const isPlaceSelected: ExpressionSpecification = [
    "boolean",
    ["get", "selected"],
    false,
  ];
  const isPlaceFocus: ExpressionSpecification = [
    "boolean",
    ["get", "focus"],
    false,
  ];
  const placeBaseOpacity: ExpressionSpecification = [
    "case",
    isUpcoming,
    0.8,
    1,
  ];
  const placeOpacity: ExpressionSpecification = focusActive
    ? [
        "case",
        ["any", isHovered, isPlaceFocus],
        placeBaseOpacity,
        ["*", placeBaseOpacity, DIM_OPACITY],
      ]
    : placeBaseOpacity;
  const placeRing: LayerProps = {
    id: PLACE_RING_LAYER_ID,
    type: "circle",
    filter: isPlaceSelected,
    paint: {
      "circle-radius": SELECTED_RING_RADIUS,
      "circle-color": colors.ink,
      "circle-opacity": 0.12,
      "circle-stroke-width": 2,
      "circle-stroke-color": colors.ink,
      "circle-pitch-alignment": "map",
    },
  };
  const placePins: LayerProps = {
    id: PLACE_PIN_LAYER_ID,
    type: "symbol",
    layout: {
      "icon-image": [
        "case",
        isUpcoming,
        PLACE_UPCOMING_IMAGE_ID,
        PLACE_IMAGE_ID,
      ],
      "icon-anchor": "bottom",
      "icon-offset": [0, PLACE_TIP_INSET],
      "icon-size": ["case", isPlaceSelected, SELECTED_PIN_SCALE, 1],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["case", isPlaceSelected, 2, isPlaceFocus, 1, 0],
    },
    paint: {
      "icon-color": colors.ink,
      "icon-halo-color": colors.pinStroke,
      "icon-halo-width": [
        "case",
        ["any", isHovered, isPlaceSelected],
        SELECTED_HALO_WIDTH,
        PIN_HALO_WIDTH,
      ],
      "icon-opacity": placeOpacity,
    },
  };
  const placeLabel: LayerProps = {
    id: PLACE_LABEL_LAYER_ID,
    type: "symbol",
    minzoom: NETWORK_LABEL_MIN_ZOOM,
    layout: {
      "text-field": [
        "case",
        isUpcoming,
        [
          "format",
          ["get", "name"],
          {},
          "\n",
          {},
          "Opening soon",
          { "font-scale": 0.85 },
        ],
        ["get", "name"],
      ],
      "text-font": MAP_FONT_BOLD,
      "text-size": LABEL_SIZE,
      "text-max-width": 10,
      "text-variable-anchor-offset": [
        "case",
        isPlaceSelected,
        [
          "literal",
          pinLabelOffsets(
            SELECTED_PIN_SCALE,
            (SELECTED_RING_RADIUS + 2) / LABEL_SIZE,
          ),
        ],
        ["literal", pinLabelOffsets(1)],
      ],
      "text-justify": "auto",
      "text-optional": true,
      "text-padding": 2,
    },
    paint: {
      "text-color": colors.ink,
      "text-halo-color": colors.pinStroke,
      "text-halo-width": 1.5,
      "text-opacity": placeOpacity,
    },
  };

  const layers = {
    areaRing,
    cluster,
    clusterCount,
    pinShadow: main.shadow,
    pins: main.pins,
    pinBadge: main.badge,
    pinBadgeCount: main.badgeCount,
    pinLabel: main.label,
    onlinePins,
    onlineLabel,
    connections,
    networkShadow: network.shadow,
    networkPins: network.pins,
    networkBadge: network.badge,
    networkBadgeCount: network.badgeCount,
    networkLabel: network.label,
    placeRing,
    placePins,
    placeLabel,
    selectedRing,
    selectedShadow,
    selectedPin,
    selectedBadge,
    selectedBadgeCount,
    selectedLabel,
  };
  if (hidden) {
    for (const layer of Object.values(layers) as {
      layout?: Record<string, unknown>;
    }[]) {
      layer.layout = { ...layer.layout, visibility: "none" };
    }
  }
  return layers;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ArtisanMap({
  shops,
  selectedShopId,
  hoveredShopId,
  onSelectShop,
  onHoverShop,
  onUserLocationChange,
  initialViewport,
  onViewportChange,
  boundaryLayer = null,
  onBoundaryLayerChange,
  coverage = false,
  serviceAreas = false,
  onServiceAreasChange,
  rightInset = 0,
  leftInset = 0,
  bottomInset = 0,
  controlsHidden = false,
  focusPeers = NO_PEERS,
  highlightedPeerId = null,
  places = NO_PLACES,
  selectedPlaceId = null,
  hoveredPlaceId = null,
  onSelectPlace,
  onHoverPlace,
  focusPlaceIds = NO_PLACE_IDS,
  onMapApiChange,
  suspended = false,
  className,
}: ArtisanMapProps) {
  const mapStyle = useArtisanMapStyle();
  const theme = useMapTheme();
  const colors = MAP_BRAND_COLORS[theme];
  const sectors = useMapSectors();
  const reducedMotion = usePrefersReducedMotion();

  const mapRef = useRef<MapRef>(null);
  const [mapReady, setMapReady] = useState(false);
  const [cursor, setCursor] = useState<string>("");
  const [localHoverId, setLocalHoverId] = useState<string | null>(null);
  const localHoverRef = useRef<string | null>(null);
  const [localHoverPlaceId, setLocalHoverPlaceId] = useState<string | null>(
    null,
  );
  const localHoverPlaceRef = useRef<string | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  /** Hover follows a mouse only; a touch's compatibility mousemove is ignored. */
  const pointerTypeRef = useRef<string>("mouse");

  // Keep latest callbacks in refs so map event handlers stay stable.
  const onSelectRef = useRef(onSelectShop);
  const onHoverRef = useRef(onHoverShop);
  const onUserLocationRef = useRef(onUserLocationChange);
  const onViewportRef = useRef(onViewportChange);
  const onBoundaryLayerRef = useRef(onBoundaryLayerChange);
  const onMapApiRef = useRef(onMapApiChange);
  const onSelectPlaceRef = useRef(onSelectPlace);
  const onHoverPlaceRef = useRef(onHoverPlace);
  const selectedIdRef = useRef(selectedShopId);
  /** Ships-to map on: shop layers are hidden and the camera is its own. */
  const coverageRef = useRef(coverage);
  useEffect(() => {
    coverageRef.current = coverage;
    onSelectRef.current = onSelectShop;
    onHoverRef.current = onHoverShop;
    onUserLocationRef.current = onUserLocationChange;
    onViewportRef.current = onViewportChange;
    onBoundaryLayerRef.current = onBoundaryLayerChange;
    onMapApiRef.current = onMapApiChange;
    onSelectPlaceRef.current = onSelectPlace;
    onHoverPlaceRef.current = onHoverPlace;
    selectedIdRef.current = selectedShopId;
  });

  // Only the mount-time value matters (it's the camera the map opens on).
  const [openingViewport] = useState(() => initialViewport ?? null);
  /** Set while the automatic first fit runs, so it isn't reported. */
  const silentMoveRef = useRef(false);
  /** A shared camera wins over flying to the shared selection, once. */
  const skipFirstFlyRef = useRef(openingViewport !== null);

  const located = useMemo(() => shops.filter(isLocated), [shops]);
  const pinShops = useMemo(
    () => located.filter((s) => !s.onlineOnly),
    [located],
  );
  const onlineShops = useMemo(
    () => located.filter((s) => s.onlineOnly),
    [located],
  );
  const shopById = useMemo(() => {
    const m = new Map<string, LocatedShop>();
    for (const s of located) m.set(s.id, s);
    return m;
  }, [located]);
  // Shops sharing a storefront collapse into one pin (see `co-located.ts`).
  // Online-only shops are parcels in their own source, never in a group.
  const groups = useMemo(() => {
    const byShopId = groupCoLocatedShops(pinShops);
    const pins: PinGroup[] = [];
    for (const shop of pinShops) {
      const group = byShopId.get(shop.id);
      if (group?.[0] === shop) {
        pins.push({ first: shop, count: group.length });
      }
    }
    return { byShopId, pins };
  }, [pinShops]);
  const groupsRef = useRef(groups.byShopId);
  useEffect(() => {
    groupsRef.current = groups.byShopId;
  });
  const groupIdByShopId = useMemo(() => {
    const m = new Map<string, string>();
    for (const [shopId, group] of groups.byShopId) m.set(shopId, group[0]!.id);
    return m;
  }, [groups]);
  const idsKey = useMemo(
    () =>
      located
        .map((s) => s.id)
        .sort()
        .join("|"),
    [located],
  );

  const selectedShop = selectedShopId
    ? (shopById.get(selectedShopId) ?? null)
    : null;
  // The selected shop is drawn at its group's pin,
  // so cycling through co-located shops never moves either.
  // An online-only parcel is never grouped: it stands alone.
  const selectedGroup = selectedShop
    ? (groups.byShopId.get(selectedShop.id) ?? null)
    : null;
  const selectedPinShop = selectedShop
    ? ((selectedGroup?.[0] as LocatedShop | undefined) ?? selectedShop)
    : null;
  const selectedGroupId = selectedPinShop?.id ?? null;
  const selectedGroupSize = selectedGroup?.length ?? 1;
  const selectedGeojson = useMemo(
    () =>
      toFeatureCollection(
        selectedPinShop
          ? [{ first: selectedPinShop, count: selectedGroupSize }]
          : [],
      ),
    [selectedPinShop, selectedGroupSize],
  );

  const placeById = useMemo(() => {
    const m = new Map<string, LocatedPlace>();
    for (const place of places)
      if (isLocatedPlace(place)) m.set(place.id, place);
    return m;
  }, [places]);
  const selectedPlace =
    !selectedShop && selectedPlaceId
      ? (placeById.get(selectedPlaceId) ?? null)
      : null;
  /** Where the arcs start: the selected shop's pin, or the selected place. */
  const focusOrigin = useMemo(
    () =>
      selectedPinShop
        ? { id: selectedPinShop.id, location: selectedPinShop.location }
        : selectedPlace
          ? { id: placeKey(selectedPlace.id), location: selectedPlace.location }
          : null,
    [selectedPinShop, selectedPlace],
  );

  // Connections the map can draw: located, on this view, and not sharing
  // the selected shop's own pin. None on the ships-to map.
  const networkPeers = useMemo(
    () =>
      coverage || !focusOrigin
        ? NO_PEERS
        : focusPeers.filter(
            (peer) =>
              shopById.has(peer.id) &&
              (groupIdByShopId.get(peer.id) ?? peer.id) !== selectedGroupId,
          ),
    [
      coverage,
      focusOrigin,
      selectedGroupId,
      focusPeers,
      shopById,
      groupIdByShopId,
    ],
  );
  // The selected shop's places that are on the map.
  const networkPlaceIds = useMemo(
    () =>
      coverage || !selectedPinShop
        ? NO_PLACE_IDS
        : focusPlaceIds.filter((id) => placeById.has(id)),
    [coverage, selectedPinShop, focusPlaceIds, placeById],
  );
  const focusActive = networkPeers.length > 0 || networkPlaceIds.length > 0;
  // Whole co-located groups move, so a shared pin never splits.
  const networkGroupIds = useMemo(
    () =>
      networkPeers.length === 0
        ? NO_GROUP_IDS
        : new Set(
            networkPeers.map((peer) => groupIdByShopId.get(peer.id) ?? peer.id),
          ),
    [networkPeers, groupIdByShopId],
  );

  const geojson = useMemo(
    () =>
      toFeatureCollection(
        groups.pins.filter((pin) => !networkGroupIds.has(pin.first.id)),
      ),
    [groups, networkGroupIds],
  );
  const onlineGeojson = useMemo(
    () =>
      toFeatureCollection(
        onlineShops
          .filter((shop) => !networkGroupIds.has(shop.id))
          .map((first) => ({ first, count: 1 })),
      ),
    [onlineShops, networkGroupIds],
  );
  const networkGeojson = useMemo(
    () =>
      toFeatureCollection([
        ...groups.pins.filter((pin) => networkGroupIds.has(pin.first.id)),
        ...onlineShops
          .filter((shop) => networkGroupIds.has(shop.id))
          .map((first) => ({ first, count: 1 })),
      ]),
    [groups, onlineShops, networkGroupIds],
  );
  // Arcs run between pins as drawn: peers sharing a pin get one arc, keyed
  // by that pin's group id, at their strongest link.
  const connectionsGeojson = useMemo(() => {
    if (!focusOrigin || !focusActive) return NO_CONNECTIONS;
    const positions = new Map<string, [number, number]>();
    const byPin = new Map<
      string,
      { id: string; strength: number; complement: boolean; recorded: boolean }
    >();
    for (const peer of networkPeers) {
      const pinId = groupIdByShopId.get(peer.id) ?? peer.id;
      const pin = shopById.get(pinId);
      if (!pin) continue;
      positions.set(pinId, [pin.location.lng, pin.location.lat]);
      const complement = isComplement(peer);
      const merged = byPin.get(pinId);
      if (merged) {
        merged.strength = Math.max(merged.strength, peer.strength);
        merged.complement ||= complement;
        merged.recorded ||= peer.recorded;
      } else {
        byPin.set(pinId, {
          id: pinId,
          strength: peer.strength,
          complement,
          recorded: peer.recorded,
        });
      }
    }
    for (const placeId of networkPlaceIds) {
      const place = placeById.get(placeId)!;
      const id = placeKey(placeId);
      positions.set(id, [place.location.lng, place.location.lat]);
      byPin.set(id, { id, strength: 4, complement: false, recorded: true });
    }
    return connectionFeatures({
      focus: focusOrigin,
      peers: [...byPin.values()],
      positions,
    });
  }, [
    focusOrigin,
    focusActive,
    networkPeers,
    networkPlaceIds,
    placeById,
    shopById,
    groupIdByShopId,
  ]);
  const hasRecordedArc = connectionsGeojson.features.some(
    (f) => f.properties.recorded,
  );
  const hasInferredArc = connectionsGeojson.features.some(
    (f) => !f.properties.recorded,
  );

  const placesGeojson = useMemo((): GeoJSON.FeatureCollection<
    GeoJSON.Point,
    PlaceFeatureProps
  > => {
    const focus = new Set(networkPlaceIds);
    return {
      type: "FeatureCollection",
      features: [...placeById.values()].map((place) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [place.location.lng, place.location.lat],
        },
        properties: {
          placeId: place.id,
          name: place.name,
          upcoming: place.upcoming,
          selected: place.id === selectedPlace?.id,
          focus: place.id === selectedPlace?.id || focus.has(place.id),
        },
      })),
    };
  }, [placeById, networkPlaceIds, selectedPlace]);

  const layers = useMemo(
    () =>
      buildLayers(
        theme,
        selectedGroupId,
        sectors,
        coverage || suspended,
        focusActive,
      ),
    [theme, selectedGroupId, sectors, coverage, suspended, focusActive],
  );
  // The ships-to map narrows to the selected shop, located or not.
  const coverageShop = useMemo(
    () =>
      coverage && selectedShopId
        ? (shops.find((s) => s.id === selectedShopId) ?? null)
        : null,
    [coverage, selectedShopId, shops],
  );

  const duration = useCallback(
    (ms: number) => (reducedMotion ? 0 : ms),
    [reducedMotion],
  );

  // --- Insets: the docked card and the phone's sheet -------------------------

  /** The part of a `bottomInset` sheet that covers this map, in px. */
  const sheetOverlapFor = useCallback(
    (el: HTMLElement) =>
      bottomInset > 0
        ? Math.max(
            0,
            Math.round(
              bottomInset -
                (window.innerHeight - el.getBoundingClientRect().bottom),
            ),
          )
        : 0,
    [bottomInset],
  );

  // Lifts the attribution above the sheet.
  const [sheetOverlap, setSheetOverlap] = useState(0);
  useLayoutEffect(() => {
    const el = mapRef.current?.getContainer();
    setSheetOverlap(el ? sheetOverlapFor(el) : 0);
  }, [sheetOverlapFor, mapReady]);

  /**
   * Room the docked panels and the sheet take, never the whole map. Measured
   * when called, so a fly in the same commit as the sheet opening sees it.
   */
  const getInsets = useCallback(() => {
    const el = mapRef.current?.getContainer();
    if (!el) return { left: 0, right: 0, bottom: 0 };
    const right = Math.min(
      rightInset,
      Math.max(0, el.clientWidth - MIN_VISIBLE_WIDTH),
    );
    return {
      left: Math.min(
        leftInset,
        Math.max(0, el.clientWidth - MIN_VISIBLE_WIDTH - right),
      ),
      right,
      bottom: Math.min(
        sheetOverlapFor(el),
        Math.max(0, el.clientHeight - MIN_VISIBLE_WIDTH),
      ),
    };
  }, [rightInset, leftInset, sheetOverlapFor]);

  // --- Feature-state sync (hover / selected) -------------------------------

  const syncFeatureState = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map?.getSource(SOURCE_ID)) return;
    // Online-only parcels live in their own source, keyed by shop id, and a
    // selected shop's connections in theirs.
    const sources = [SOURCE_ID, ONLINE_SOURCE_ID, NETWORK_SOURCE_ID].filter(
      (id) => !!map.getSource(id),
    );
    for (const source of sources) map.removeFeatureState({ source });
    // Feature ids are group ids; any member shop maps to its group's pin.
    const toGroupId = (shopId: string) => groupIdByShopId.get(shopId) ?? shopId;
    const setState = (shopId: string, state: Record<string, boolean>) => {
      for (const source of sources) {
        map.setFeatureState({ source, id: toGroupId(shopId) }, state);
      }
    };
    if (selectedShopId) setState(selectedShopId, { selected: true });
    for (const shopId of new Set([
      hoveredShopId,
      localHoverId,
      highlightedPeerId,
    ])) {
      if (shopId) setState(shopId, { hover: true });
    }

    const hoveredPlaces = new Set(
      [hoveredPlaceId, localHoverPlaceId].filter((id): id is string => !!id),
    );
    if (map.getSource(PLACES_SOURCE_ID)) {
      map.removeFeatureState({ source: PLACES_SOURCE_ID });
      for (const id of hoveredPlaces) {
        map.setFeatureState({ source: PLACES_SOURCE_ID, id }, { hover: true });
      }
    }

    // Arcs are keyed by the peer's pin, so hovering any shop on it (or the
    // pin itself) highlights the one arc they share.
    if (!map.getSource(CONNECTIONS_SOURCE_ID)) return;
    map.removeFeatureState({ source: CONNECTIONS_SOURCE_ID });
    const arcIds = new Set<string>();
    for (const id of [hoveredShopId, localHoverId, highlightedPeerId]) {
      if (id) arcIds.add(toGroupId(id));
    }
    for (const id of hoveredPlaces) arcIds.add(placeKey(id));
    for (const id of arcIds) {
      map.setFeatureState(
        { source: CONNECTIONS_SOURCE_ID, id },
        { hover: true },
      );
    }
  }, [
    selectedShopId,
    hoveredShopId,
    localHoverId,
    highlightedPeerId,
    hoveredPlaceId,
    localHoverPlaceId,
    groupIdByShopId,
  ]);

  const syncRef = useRef(syncFeatureState);
  useEffect(() => {
    syncRef.current = syncFeatureState;
    if (mapReady) syncFeatureState();
  }, [
    syncFeatureState,
    mapReady,
    geojson,
    onlineGeojson,
    networkGeojson,
    connectionsGeojson,
    placesGeojson,
    mapStyle,
  ]);

  // Re-apply after the source is (re)created, e.g. following a theme swap.
  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    const onSourceData = (e: {
      sourceId?: string;
      sourceDataType?: string;
    }) => {
      if (
        e.sourceId &&
        STATEFUL_SOURCES.has(e.sourceId) &&
        e.sourceDataType === "metadata"
      ) {
        syncRef.current();
      }
    };
    map.on("sourcedata", onSourceData);
    return () => {
      map.off("sourcedata", onSourceData);
    };
  }, [mapReady]);

  // --- Camera: the ships-to map --------------------------------------------

  /** The shops the camera last framed; null before the first fit. */
  const fittedKeyRef = useRef<string | null>(null);
  /** The camera from before the ships-to map, put back on leaving it. */
  const savedCameraRef = useRef<{
    center: [number, number];
    zoom: number;
  } | null>(null);
  const coverageShownRef = useRef(false);

  // Declared before the fit and fly effects, which run after it in the same
  // commit: on leaving, the restored camera must win over both.
  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current;
    if (!map) return;
    if (coverage && !coverageShownRef.current) {
      coverageShownRef.current = true;
      const center = map.getCenter();
      savedCameraRef.current = {
        center: [center.lng, center.lat],
        zoom: map.getZoom(),
      };
      map.fitBounds(COVERAGE_BOUNDS, {
        padding: COVERAGE_PADDING,
        duration: duration(800),
      });
    } else if (!coverage && coverageShownRef.current) {
      coverageShownRef.current = false;
      const saved = savedCameraRef.current;
      savedCameraRef.current = null;
      // Opened straight into shipping (a shared link): there's no camera of
      // the user's to go back to, so the first fit runs instead.
      if (fittedKeyRef.current === null && !openingViewport) return;
      // Results that changed meanwhile don't refit over the restored camera.
      fittedKeyRef.current = idsKey;
      if (saved) map.flyTo({ ...saved, duration: duration(800) });
    }
  }, [coverage, mapReady, duration, idsKey, openingViewport]);

  // --- Camera: fit to the visible set of shops ------------------------------

  /** Frames the shops the map draws; also the "Fit map to results" button. */
  const fitToResults = useCallback(
    (animate: boolean) => {
      const map = mapRef.current;
      if (!map) return;
      const ms = animate ? duration(800) : 0;
      if (coverage) {
        map.fitBounds(COVERAGE_BOUNDS, {
          padding: COVERAGE_PADDING,
          duration: ms,
        });
        return;
      }
      const insets = getInsets();
      const padding = {
        top: FIT_PADDING,
        bottom: FIT_PADDING + insets.bottom,
        left: FIT_PADDING + insets.left,
        right: FIT_PADDING + insets.right,
      };
      if (located.length === 0) {
        map.fitBounds(DETROIT_BOUNDS, { padding, duration: ms });
        return;
      }
      // One pin (possibly several co-located shops): zero-area bounds would
      // make fitBounds compute a NaN camera, so centre on it instead.
      if (groups.pins.length + onlineShops.length === 1) {
        const only = groups.pins[0]?.first ?? onlineShops[0]!;
        map.flyTo({
          center: [only.location.lng, only.location.lat],
          zoom: FIT_MAX_ZOOM,
          duration: ms,
        });
        return;
      }
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;
      for (const s of located) {
        minLng = Math.min(minLng, s.location.lng);
        minLat = Math.min(minLat, s.location.lat);
        maxLng = Math.max(maxLng, s.location.lng);
        maxLat = Math.max(maxLat, s.location.lat);
      }
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding, maxZoom: FIT_MAX_ZOOM, duration: ms },
      );
    },
    [coverage, getInsets, located, groups, onlineShops, duration],
  );

  /** Frames the results if they changed since the last fit. */
  const fitIfStale = useCallback(
    (animate: boolean) => {
      if (coverage) return;
      if (fittedKeyRef.current === idsKey) return;
      const isFirstFit = fittedKeyRef.current === null;
      fittedKeyRef.current = idsKey;
      // A shared camera (from the URL) replaces the first fit.
      if (isFirstFit && openingViewport) return;
      // No pins to frame (e.g. the results are all online-only or not yet
      // geocoded): land on Detroit the first time, and otherwise keep the
      // camera where the user left it instead of zooming out to the US.
      if (located.length === 0 && !isFirstFit) return;

      // The first fit is instant, so its moveend fires synchronously inside
      // the fit and is muted: an untouched map keeps a camera-free URL.
      silentMoveRef.current = isFirstFit;
      try {
        fitToResults(animate && !isFirstFit);
      } finally {
        silentMoveRef.current = false;
      }
    },
    [coverage, idsKey, openingViewport, located.length, fitToResults],
  );

  // Suspended, the map waits for `fitToResults()` from its API instead.
  useEffect(() => {
    if (mapReady && !suspended) fitIfStale(true);
  }, [mapReady, suspended, fitIfStale]);

  const fitIfStaleRef = useRef(fitIfStale);
  useEffect(() => {
    fitIfStaleRef.current = fitIfStale;
  });

  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current;
    if (!map) return;
    const report = onMapApiRef.current;
    report?.({
      project: ({ lng, lat }) => {
        const point = map.project([lng, lat]);
        return { x: point.x, y: point.y };
      },
      fitToResults: () => fitIfStaleRef.current(false),
    });
    return () => report?.(null);
  }, [mapReady]);

  // --- Camera: fly to the selected shop ------------------------------------

  // The selected shop's pin, or the selected place's marker.
  const flyKey = selectedPinShop
    ? selectedPinShop.id
    : selectedPlace
      ? placeKey(selectedPlace.id)
      : null;
  const flyLocation = (selectedPinShop ?? selectedPlace)?.location ?? null;
  const flyLng = flyLocation?.lng ?? null;
  const flyLat = flyLocation?.lat ?? null;
  const lastFlownRef = useRef<string | null>(null);
  useEffect(() => {
    if (!mapReady) return;
    // Only the first run after load can skip: a shared URL with both a
    // camera and `shop` keeps that camera instead of flying to the shop.
    const skipFly = skipFirstFlyRef.current;
    skipFirstFlyRef.current = false;
    // The ships-to map keeps its own camera, and a suspended map stays put.
    // A shop picked meanwhile counts as flown to, so leaving doesn't fly.
    if (coverage || suspended) {
      lastFlownRef.current = flyKey;
      return;
    }
    if (!flyKey || flyLng === null || flyLat === null) {
      lastFlownRef.current = null;
      return;
    }
    // Keyed on the group so cycling co-located shops doesn't re-fly.
    if (lastFlownRef.current === flyKey) return;
    lastFlownRef.current = flyKey;
    if (skipFly) return;
    const map = mapRef.current;
    if (!map) return;
    // Centre the pin in the map the card or sheet leaves visible.
    const insets = getInsets();
    map.flyTo({
      center: [flyLng, flyLat],
      zoom: Math.max(map.getZoom(), SELECT_MIN_ZOOM),
      offset: [(insets.left - insets.right) / 2, -insets.bottom / 2],
      duration: duration(900),
      essential: false,
    });
  }, [
    flyKey,
    flyLng,
    flyLat,
    mapReady,
    getInsets,
    duration,
    coverage,
    suspended,
  ]);

  // --- Pointer interaction --------------------------------------------------

  const setHover = useCallback((id: string | null) => {
    if (localHoverRef.current === id) return;
    localHoverRef.current = id;
    setLocalHoverId(id);
    onHoverRef.current?.(id);
  }, []);

  const setPlaceHover = useCallback((id: string | null) => {
    if (localHoverPlaceRef.current === id) return;
    localHoverPlaceRef.current = id;
    setLocalHoverPlaceId(id);
    onHoverPlaceRef.current?.(id);
  }, []);

  const handleMouseMove = useCallback(
    (e: MapLayerMouseEvent) => {
      if (pointerTypeRef.current !== "mouse") return;
      const features = e.features ?? [];
      setCursor(features.length > 0 ? "pointer" : "");
      const top = features[0];
      const id =
        top && PIN_LAYERS.has(top.layer.id)
          ? String((top.properties as Partial<ShopFeatureProps>).shopId ?? "")
          : "";
      const placeId =
        top?.layer.id === PLACE_PIN_LAYER_ID
          ? String((top.properties as Partial<PlaceFeatureProps>).placeId ?? "")
          : "";
      setHover(id || null);
      setPlaceHover(placeId || null);
    },
    [setHover, setPlaceHover],
  );

  const handleMouseLeave = useCallback(() => {
    setCursor("");
    setHover(null);
    setPlaceHover(null);
  }, [setHover, setPlaceHover]);

  // A shop hovered with a mouse or focused from the keyboard previews its
  // service circle, after a beat so sweeping across rows doesn't flicker.
  // It goes as soon as the hover does. Map view only.
  const previewCandidate =
    coverage || suspended ? null : (hoveredShopId ?? localHoverId);
  const [previewId, setPreviewId] = useState<string | null>(null);
  useEffect(() => {
    if (!previewCandidate) return;
    const timer = window.setTimeout(
      () => setPreviewId(previewCandidate),
      SERVICE_PREVIEW_DELAY_MS,
    );
    return () => {
      window.clearTimeout(timer);
      setPreviewId(null);
    };
  }, [previewCandidate]);
  const previewShop =
    previewId && previewId === previewCandidate && previewId !== selectedShopId
      ? (shopById.get(previewId) ?? null)
      : null;

  // Covered by another view: a pin hovered just before shouldn't stay lit.
  useEffect(() => {
    if (suspended) handleMouseLeave();
  }, [suspended, handleMouseLeave]);

  const handleClick = useCallback(
    (e: MapLayerMouseEvent) => {
      // The ships-to map has nothing to pick; keep its selection.
      if (coverageRef.current) return;
      // Ignore clicks that originate from popups / markers / controls.
      const target = e.originalEvent?.target;
      if (
        target instanceof Element &&
        !target.classList.contains("maplibregl-canvas")
      ) {
        return;
      }
      // Query at the click point rather than trusting `e.features`, which
      // react-map-gl fills from the last mousemove (stale on touch taps).
      const map = mapRef.current?.getMap();
      if (!map) return;
      const feature = map.queryRenderedFeatures(e.point, {
        layers: INTERACTIVE_LAYER_IDS.filter((id) => !!map.getLayer(id)),
      })[0];
      if (!feature) {
        onSelectRef.current(null);
        return;
      }
      if (feature.layer.id === CLUSTER_LAYER_ID) {
        const source = map.getSource<GeoJSONSource>(SOURCE_ID);
        const clusterId = Number(
          (feature.properties as { cluster_id?: number }).cluster_id,
        );
        if (!source || !Number.isFinite(clusterId)) return;
        const geometry = feature.geometry;
        if (geometry.type !== "Point") return;
        const [lng, lat] = geometry.coordinates as [number, number];
        void source
          .getClusterExpansionZoom(clusterId)
          .then((zoom) => {
            map.easeTo({
              center: [lng, lat],
              zoom: Math.min(zoom, map.getMaxZoom()),
              duration: duration(500),
            });
          })
          .catch(() => {
            map.easeTo({
              center: [lng, lat],
              zoom: map.getZoom() + 2,
              duration: duration(500),
            });
          });
        return;
      }
      if (feature.layer.id === PLACE_PIN_LAYER_ID) {
        const placeId = (feature.properties as Partial<PlaceFeatureProps>)
          .placeId;
        if (placeId) onSelectPlaceRef.current?.(String(placeId));
        return;
      }
      const shopId = (feature.properties as Partial<ShopFeatureProps>).shopId;
      if (!shopId) return;
      // Already showing a shop at this pin: leave it, the card's pager cycles.
      const selectedId = selectedIdRef.current;
      const group = groupsRef.current.get(String(shopId));
      if (selectedId && group?.some((s) => s.id === selectedId)) return;
      onSelectRef.current(String(shopId));
    },
    [duration],
  );

  // --- Viewport reporting --------------------------------------------------

  const handleMoveEnd = useCallback((e: ViewStateChangeEvent) => {
    if (silentMoveRef.current) return;
    const { longitude, latitude, zoom } = e.viewState;
    onViewportRef.current?.({ longitude, latitude, zoom });
  }, []);

  // --- Near me --------------------------------------------------------------

  const handleNearMe = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Location isn't available in this browser.");
      return;
    }
    setLocating(true);
    // The position moves the map and is handed to the parent for client-side
    // distance sorting. It is never sent to the server.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(next);
        onUserLocationRef.current?.(next);
        mapRef.current?.flyTo({
          center: [next.lng, next.lat],
          zoom: NEAR_ME_ZOOM,
          duration: duration(1200),
        });
      },
      (err) => {
        setLocating(false);
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? "Location access was denied. Enable it in your browser to find artisans near you."
            : "We couldn't determine your location. Please try again.",
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }, [duration]);

  // --- Boundary overlay -----------------------------------------------------

  const boundary = useBoundaryData(boundaryLayer);

  const handleBoundaryLayerChange = useCallback(
    (next: BoundaryLayerId | null) => {
      onBoundaryLayerRef.current?.(next);
      const map = mapRef.current;
      if (!next || !map) return;
      // The overlays only cover Detroit: bring it into view if it isn't.
      const view = map.getBounds();
      const viewBounds: LngLatBoundsTuple = [
        [view.getWest(), view.getSouth()],
        [view.getEast(), view.getNorth()],
      ];
      if (isOffDetroit(viewBounds, map.getZoom())) {
        map.fitBounds(DETROIT_BOUNDS, {
          padding: FIT_PADDING,
          duration: duration(800),
        });
      }
    },
    [duration],
  );

  // Service areas are wider than the city view, which would leave the map
  // sitting inside one tinted circle: frame them all when the layer turns on.
  const handleServiceAreasChange = useCallback(
    (on: boolean) => {
      onServiceAreasChange?.(on);
      const map = mapRef.current;
      if (!on || !map) return;
      const bounds = serviceAreaBounds(shops);
      if (bounds) {
        map.fitBounds(bounds, {
          padding: FIT_PADDING,
          duration: duration(800),
        });
      }
    },
    [onServiceAreasChange, shops, duration],
  );

  // --- Map key ----------------------------------------------------------------

  /** What is drawn in view, read while the Layers popover is open. */
  const [inView, setInView] = useState<InView>(NOTHING_IN_VIEW);
  const [keyOpen, setKeyOpen] = useState(false);

  const readInView = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    const layers = IN_VIEW_LAYER_IDS.filter((id) => !!map.getLayer(id));
    const next = { ...NOTHING_IN_VIEW };
    for (const feature of map.queryRenderedFeatures({ layers })) {
      const layerId = feature.layer.id;
      if (layerId === CLUSTER_LAYER_ID) {
        next.clusters = true;
      } else if (layerId === PLACE_PIN_LAYER_ID) {
        const { upcoming } = feature.properties as Partial<PlaceFeatureProps>;
        if (upcoming) next.upcoming = true;
        else next.places = true;
      } else {
        const props = feature.properties as Partial<ShopFeatureProps>;
        if (props.onlineOnly) next.parcels = true;
        else if (props.precision === "exact") next.exact = true;
        else next.approximate = true;
        if ((props.count ?? 1) > 1) next.shared = true;
      }
    }
    setInView((prev) =>
      (Object.keys(next) as (keyof InView)[]).every(
        (key) => prev[key] === next[key],
      )
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    if (!keyOpen || !mapReady) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    readInView();
    map.on("idle", readInView);
    return () => {
      map.off("idle", readInView);
    };
  }, [keyOpen, mapReady, readInView]);

  const keyFlags: MapKeyFlags = {
    coverage,
    exactPins: inView.exact,
    approximatePins: inView.approximate,
    parcels: inView.parcels,
    clusters: inView.clusters,
    sharedPins: inView.shared,
    places: inView.places,
    upcomingPlaces: inView.upcoming,
    serviceAreas: serviceAreas && !coverage,
    selected: !coverage && !!selectedPinShop,
    connections: hasInferredArc,
    recorded: hasRecordedArc,
    userLocation: !!userLocation,
  };

  // --- Render ---------------------------------------------------------------

  if (!mapStyle) {
    return (
      <div className={cn("relative h-full w-full", className)}>
        <Skeleton className="absolute inset-0 rounded-none" />
      </div>
    );
  }

  return (
    <div
      className={cn("artisan-map relative h-full w-full", className)}
      inert={suspended}
      aria-hidden={suspended || undefined}
      onPointerDownCapture={(e) => {
        pointerTypeRef.current = e.pointerType;
      }}
      onPointerMoveCapture={(e) => {
        pointerTypeRef.current = e.pointerType;
      }}
      style={
        {
          "--artisan-map-user-color": colors.userLocation,
          "--artisan-map-bottom-inset": `${sheetOverlap}px`,
        } as CSSProperties
      }
    >
      <MapGL
        ref={mapRef}
        initialViewState={openingViewport ?? HOME_VIEW}
        mapStyle={mapStyle}
        style={{ width: "100%", height: "100%" }}
        attributionControl={false}
        workerUrl={MAPLIBRE_WORKER_URL}
        dragRotate={false}
        pitchWithRotate={false}
        touchPitch={false}
        maxPitch={0}
        interactiveLayerIds={INTERACTIVE_LAYER_IDS}
        cursor={cursor}
        onLoad={() => setMapReady(true)}
        onMoveEnd={handleMoveEnd}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onMouseOut={handleMouseLeave}
      >
        <PinImageRegistrar />

        <Source
          id={SOURCE_ID}
          type="geojson"
          data={geojson}
          promoteId="groupId"
          cluster
          clusterRadius={50}
          clusterMaxZoom={13}
          clusterProperties={{ shopCount: ["+", ["get", "count"]] }}
        >
          <Layer {...layers.areaRing} />
          <Layer {...layers.cluster} />
          <Layer {...layers.clusterCount} />
          <Layer {...layers.pinShadow} />
          <Layer {...layers.pins} />
          <Layer {...layers.pinBadge} />
          <Layer {...layers.pinBadgeCount} />
          <Layer {...layers.pinLabel} />
        </Source>

        <Source
          id={ONLINE_SOURCE_ID}
          type="geojson"
          data={onlineGeojson}
          promoteId="groupId"
        >
          <Layer {...layers.onlinePins} />
          <Layer {...layers.onlineLabel} />
        </Source>

        {/* Always mounted (empty when idle) so the arcs' beforeId exists. */}
        <Source
          id={NETWORK_SOURCE_ID}
          type="geojson"
          data={networkGeojson}
          promoteId="groupId"
        >
          <Layer {...layers.networkShadow} />
          <Layer {...layers.networkPins} />
          <Layer {...layers.networkBadge} />
          <Layer {...layers.networkBadgeCount} />
          <Layer {...layers.networkLabel} />
        </Source>

        {/* Above the dimmed pins, under the connected ones. */}
        <Source
          id={CONNECTIONS_SOURCE_ID}
          type="geojson"
          data={connectionsGeojson}
          promoteId="peerId"
        >
          <Layer {...layers.connections} beforeId={NETWORK_PIN_IDS.shadow} />
        </Source>

        <Source
          id={PLACES_SOURCE_ID}
          type="geojson"
          data={placesGeojson}
          promoteId="placeId"
        >
          <Layer {...layers.placeRing} />
          <Layer {...layers.placePins} />
          <Layer {...layers.placeLabel} />
        </Source>

        <Source
          id={SELECTED_SOURCE_ID}
          type="geojson"
          data={selectedGeojson}
          promoteId="groupId"
        >
          <Layer {...layers.selectedRing} />
          <Layer {...layers.selectedShadow} />
          <Layer {...layers.selectedPin} />
          <Layer {...layers.selectedBadge} />
          <Layer {...layers.selectedBadgeCount} />
          <Layer {...layers.selectedLabel} />
        </Source>

        {/* After the shop sources, so the ring layer exists to sit under. */}
        {boundaryLayer && boundary.data && (
          <BoundaryOverlay
            layer={boundaryLayer}
            data={boundary.data}
            theme={theme}
            beforeId={AREA_RING_LAYER_ID}
          />
        )}

        {coverage ? (
          <CoverageOverlay
            shops={shops}
            selectedShop={coverageShop}
            theme={theme}
            beforeId={AREA_RING_LAYER_ID}
          />
        ) : (
          <ServiceAreaOverlay
            shops={shops}
            visible={serviceAreas}
            selectedShop={selectedShop}
            previewShop={previewShop}
            theme={theme}
            sectors={sectors}
            beforeId={AREA_RING_LAYER_ID}
          />
        )}

        {userLocation && (
          <Marker
            longitude={userLocation.lng}
            latitude={userLocation.lat}
            anchor="center"
          >
            <div
              className="artisan-map-user-dot"
              role="img"
              aria-label="Your location"
            />
          </Marker>
        )}

        <AttributionControl position="bottom-right" compact />
      </MapGL>

      {/* The right rail: zoom, Near me, Show all, then Layers and the key. */}
      {!controlsHidden && (
        <div
          className={cn(
            "absolute top-3 right-3 z-10 flex flex-col items-end gap-2",
            suspended && "hidden",
          )}
        >
          <div
            role="group"
            aria-label="Zoom"
            className="bg-card flex flex-col rounded-md border shadow-sm"
          >
            <MapIconButton
              label="Zoom in"
              onClick={() =>
                mapRef.current?.zoomIn({ duration: duration(300) })
              }
              className="rounded-b-none border-0 shadow-none"
            >
              <Plus className="size-4" aria-hidden />
            </MapIconButton>
            <span aria-hidden className="bg-border h-px" />
            <MapIconButton
              label="Zoom out"
              onClick={() =>
                mapRef.current?.zoomOut({ duration: duration(300) })
              }
              className="rounded-t-none border-0 shadow-none"
            >
              <Minus className="size-4" aria-hidden />
            </MapIconButton>
          </div>

          <MapIconButton
            label="Show artisans near me"
            onClick={handleNearMe}
            disabled={locating}
          >
            {locating ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <LocateFixed className="size-4" aria-hidden />
            )}
          </MapIconButton>

          <Button
            type="button"
            variant="secondary"
            onClick={() => fitToResults(true)}
            className={SHOW_ALL_CLASS}
          >
            Show all
          </Button>

          {onBoundaryLayerChange && (
            <MapLayersControl
              value={boundaryLayer}
              onChange={handleBoundaryLayerChange}
              status={boundary.status}
              serviceAreas={serviceAreas}
              onServiceAreasChange={
                onServiceAreasChange ? handleServiceAreasChange : undefined
              }
              onOpenChange={setKeyOpen}
              mapKey={<MapKey colors={colors} flags={keyFlags} />}
            />
          )}
        </div>
      )}
    </div>
  );
}

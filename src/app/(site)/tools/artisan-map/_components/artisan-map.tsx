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
import type { CSSProperties, ReactNode } from "react";
import type {
  LayerProps,
  MapLayerMouseEvent,
  MapRef,
  PopupProps,
  ViewStateChangeEvent,
} from "react-map-gl/maplibre";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Loader2, LocateFixed } from "lucide-react";
import MapGL, {
  AttributionControl,
  Layer,
  Marker,
  NavigationControl,
  Popup,
  Source,
  useMap,
} from "react-map-gl/maplibre";
import { toast } from "sonner";

import type { BoundaryLayerId, LngLatBoundsTuple } from "../_lib/boundaries";
import type { OnlineView } from "../_lib/reach";
import type { MapShop } from "../_lib/types";
import type { MapViewport } from "../_lib/url-state";
import type { MapTheme } from "./map-style";
import type { DisplaySector } from "~/lib/constants/shop-sectors";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";

import { DETROIT_BOUNDS, isOffDetroit } from "../_lib/boundaries";
import { groupCoLocatedShops } from "../_lib/co-located";
import { COVERAGE_BOUNDS } from "../_lib/coverage";
import { DEFAULT_ONLINE_VIEW } from "../_lib/reach";
import { serviceAreaBounds } from "../_lib/service-areas";
import { BoundaryOverlay, useBoundaryData } from "./boundary-overlay";
import { CoverageOverlay } from "./coverage-overlay";
import { MapLayersControl } from "./map-layers-control";
import { MapLegend } from "./map-legend";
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
  PARCEL_IMAGE_ID,
  PIN_IMAGE_ID,
  PIN_PIXEL_RATIO,
  PIN_TIP_INSET,
  PIN_VISUAL_HEIGHT,
} from "./pin-image";
import { ServiceAreaOverlay } from "./service-area-overlay";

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
/** Online-only shops (the "Map icon" view): parcels, never clustered. */
const ONLINE_SOURCE_ID = "artisan-online-shops";
const SELECTED_SOURCE_ID = "artisan-selected-shop";
const ONLINE_PIN_LAYER_ID = "artisan-online-pins";
const AREA_RING_LAYER_ID = "artisan-area-rings";
const CLUSTER_LAYER_ID = "artisan-clusters";
const CLUSTER_COUNT_LAYER_ID = "artisan-cluster-count";
const PIN_SHADOW_LAYER_ID = "artisan-pin-shadow";
const PIN_LAYER_ID = "artisan-pins";
const SELECTED_RING_LAYER_ID = "artisan-selected-ring";
const SELECTED_SHADOW_LAYER_ID = "artisan-selected-shadow";
const SELECTED_PIN_LAYER_ID = "artisan-selected-pin";
const PIN_BADGE_LAYER_ID = "artisan-pin-badge";
const PIN_BADGE_COUNT_LAYER_ID = "artisan-pin-badge-count";
const SELECTED_BADGE_LAYER_ID = "artisan-selected-badge";
const SELECTED_BADGE_COUNT_LAYER_ID = "artisan-selected-badge-count";

const INTERACTIVE_LAYER_IDS = [
  SELECTED_PIN_LAYER_ID,
  ONLINE_PIN_LAYER_ID,
  PIN_LAYER_ID,
  CLUSTER_LAYER_ID,
];
const PIN_LAYERS = new Set([
  PIN_LAYER_ID,
  ONLINE_PIN_LAYER_ID,
  SELECTED_PIN_LAYER_ID,
]);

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
/** Room for the top-left view switch when framing the ships-to map. */
const COVERAGE_PADDING = { top: 72, right: 56, bottom: 24, left: 24 };

/** Popup offset per anchor so it clears the (enlarged) selected pin. */
const PIN_TOP = Math.round(PIN_VISUAL_HEIGHT * SELECTED_PIN_SCALE) + 6;
const PIN_MID = Math.round(PIN_VISUAL_HEIGHT * SELECTED_PIN_SCALE * 0.68);
const POPUP_OFFSET: NonNullable<PopupProps["offset"]> = {
  center: [0, -PIN_MID],
  top: [0, 6],
  "top-left": [8, 6],
  "top-right": [-8, 6],
  bottom: [0, -PIN_TOP],
  "bottom-left": [8, -PIN_TOP + 6],
  "bottom-right": [-8, -PIN_TOP + 6],
  left: [18, -PIN_MID],
  right: [-18, -PIN_MID],
};
/** A selected parcel is centred on its point, so the popup clears it all round. */
const PARCEL_CLEAR = Math.round(12 * SELECTED_PIN_SCALE) + 6;
const PARCEL_POPUP_OFFSET: NonNullable<PopupProps["offset"]> = {
  center: [0, 0],
  top: [0, PARCEL_CLEAR],
  "top-left": [8, PARCEL_CLEAR - 4],
  "top-right": [-8, PARCEL_CLEAR - 4],
  bottom: [0, -PARCEL_CLEAR],
  "bottom-left": [8, -PARCEL_CLEAR + 4],
  "bottom-right": [-8, -PARCEL_CLEAR + 4],
  left: [PARCEL_CLEAR + 4, 0],
  right: [-PARCEL_CLEAR - 4, 0],
};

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
  /** When provided (and the selected shop has a location), rendered inside a map popup. */
  renderPopup?: (shop: MapShop) => ReactNode;
  /** False on mobile, where the parent shows a bottom sheet instead. Default true. */
  showPopup?: boolean;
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
   * How online-only shops show: parcels on the map ("pins"), off the map
   * ("panel", listed elsewhere), or the ships-to map ("coverage"), which
   * replaces the pins with shaded regions.
   */
  onlineView?: OnlineView;
  /** Draw every shop's service-area circle. */
  serviceAreas?: boolean;
  /** Adds the "Service areas" checkbox to the Layers control. */
  onServiceAreasChange?: (on: boolean) => void;
  /** Pixels covered by a panel along the map's right edge, kept clear when framing shops. */
  rightInset?: number;
  className?: string;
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

// ---------------------------------------------------------------------------
// Hooks / helpers
// ---------------------------------------------------------------------------

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(cb: () => void) {
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

function isLocated(shop: MapShop): shop is LocatedShop {
  return (
    shop.location !== null &&
    Number.isFinite(shop.location.lat) &&
    Number.isFinite(shop.location.lng)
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
) {
  const colors = MAP_BRAND_COLORS[theme];
  const sectorColor = sectorColorExpr(theme, sectors);

  const notSelected: FilterSpecification = [
    "all",
    ["!", ["has", "point_count"]],
    ["!=", ["get", "groupId"], selectedGroupId ?? ""],
  ];

  const isShared: FilterSpecification = [">", ["get", "count"], 1];
  const isOnline: ExpressionSpecification = [
    "boolean",
    ["get", "onlineOnly"],
    false,
  ];
  const isPin: FilterSpecification = ["!", isOnline];

  const pinLayout: SymbolLayerSpecification["layout"] = {
    "icon-image": PIN_IMAGE_ID,
    "icon-anchor": "bottom",
    "icon-offset": [0, PIN_TIP_INSET],
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
  };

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
        0.08,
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
        0.35,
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
      "circle-stroke-width": 3,
      "circle-stroke-color": colors.clusterStroke,
      "circle-stroke-opacity": 0.95,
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
    paint: { "text-color": colors.clusterText },
  };

  const pinShadow: LayerProps = {
    id: PIN_SHADOW_LAYER_ID,
    type: "circle",
    filter: notSelected,
    paint: shadowPaint,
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

  const pins: LayerProps = {
    id: PIN_LAYER_ID,
    type: "symbol",
    filter: notSelected,
    layout: pinLayout,
    paint: pinPaint,
  };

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
    paint: pinPaint,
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

  // A parcel when the selected shop is online-only, else the pin.
  const selectedPin: LayerProps = {
    id: SELECTED_PIN_LAYER_ID,
    type: "symbol",
    layout: {
      ...pinLayout,
      "icon-image": ["case", isOnline, PARCEL_IMAGE_ID, PIN_IMAGE_ID],
      "icon-anchor": ["case", isOnline, "center", "bottom"],
      "icon-offset": [
        "case",
        isOnline,
        ["literal", [0, 0]],
        ["literal", [0, PIN_TIP_INSET]],
      ],
      "icon-size": SELECTED_PIN_SCALE,
    },
    paint: {
      "icon-color": sectorColor,
      "icon-halo-color": colors.ink,
      "icon-halo-width": SELECTED_HALO_WIDTH,
    },
  };

  // Count badges for shared pins. Purely decorative: the pin underneath
  // takes the click, so these are never interactive.
  const badgeCircle = (scale: number) =>
    ({
      type: "circle",
      paint: {
        "circle-radius": BADGE_RADIUS * scale,
        "circle-color": colors.cluster,
        "circle-stroke-width": 1.5,
        "circle-stroke-color": colors.clusterStroke,
        "circle-translate": badgeTranslate(scale),
        "circle-translate-anchor": "viewport",
      },
    }) satisfies Partial<LayerProps>;

  const badgeText = (scale: number) =>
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
        "text-translate": badgeTranslate(scale),
        "text-translate-anchor": "viewport",
      },
    }) satisfies Partial<LayerProps>;

  const pinBadge: LayerProps = {
    id: PIN_BADGE_LAYER_ID,
    filter: ["all", notSelected, isShared],
    ...badgeCircle(1),
  };

  const pinBadgeCount: LayerProps = {
    id: PIN_BADGE_COUNT_LAYER_ID,
    filter: ["all", notSelected, isShared],
    ...badgeText(1),
  };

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

  const layers = {
    areaRing,
    cluster,
    clusterCount,
    pinShadow,
    pins,
    pinBadge,
    pinBadgeCount,
    onlinePins,
    selectedRing,
    selectedShadow,
    selectedPin,
    selectedBadge,
    selectedBadgeCount,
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
  renderPopup,
  showPopup = true,
  onUserLocationChange,
  initialViewport,
  onViewportChange,
  boundaryLayer = null,
  onBoundaryLayerChange,
  onlineView = DEFAULT_ONLINE_VIEW,
  serviceAreas = false,
  onServiceAreasChange,
  rightInset = 0,
  className,
}: ArtisanMapProps) {
  const coverage = onlineView === "coverage";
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
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);

  // Keep latest callbacks in refs so map event handlers stay stable.
  const onSelectRef = useRef(onSelectShop);
  const onHoverRef = useRef(onHoverShop);
  const onUserLocationRef = useRef(onUserLocationChange);
  const onViewportRef = useRef(onViewportChange);
  const onBoundaryLayerRef = useRef(onBoundaryLayerChange);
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
    selectedIdRef.current = selectedShopId;
  });

  // Only the mount-time value matters (it's the camera the map opens on).
  const [openingViewport] = useState(() => initialViewport ?? null);
  /** Set while the automatic first fit runs, so it isn't reported. */
  const silentMoveRef = useRef(false);
  /** A shared camera wins over flying to the shared selection, once. */
  const skipFirstFlyRef = useRef(openingViewport !== null);

  // The side-panel view lists online-only shops instead of drawing them.
  const mapShops = useMemo(
    () => (onlineView === "panel" ? shops.filter((s) => !s.onlineOnly) : shops),
    [shops, onlineView],
  );
  const located = useMemo(() => mapShops.filter(isLocated), [mapShops]);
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
  const geojson = useMemo(() => toFeatureCollection(groups.pins), [groups]);
  const onlineGeojson = useMemo(
    () =>
      toFeatureCollection(onlineShops.map((first) => ({ first, count: 1 }))),
    [onlineShops],
  );
  // From the results, not what this view draws, so switching between the
  // online views doesn't refit the camera.
  const idsKey = useMemo(
    () =>
      shops
        .filter(isLocated)
        .map((s) => s.id)
        .sort()
        .join("|"),
    [shops],
  );

  const selectedShop = selectedShopId
    ? (shopById.get(selectedShopId) ?? null)
    : null;
  // The selected shop is drawn (and its popup anchored) at its group's pin,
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

  const layers = useMemo(
    () => buildLayers(theme, selectedGroupId, sectors, coverage),
    [theme, selectedGroupId, sectors, coverage],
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

  // --- Feature-state sync (hover / selected) -------------------------------

  const syncFeatureState = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map?.getSource(SOURCE_ID)) return;
    // Online-only parcels live in their own source, keyed by shop id.
    const sources = [SOURCE_ID, ONLINE_SOURCE_ID].filter(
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
    for (const shopId of new Set([hoveredShopId, localHoverId])) {
      if (shopId) setState(shopId, { hover: true });
    }
  }, [selectedShopId, hoveredShopId, localHoverId, groupIdByShopId]);

  const syncRef = useRef(syncFeatureState);
  useEffect(() => {
    syncRef.current = syncFeatureState;
    if (mapReady) syncFeatureState();
  }, [syncFeatureState, mapReady, geojson, onlineGeojson, mapStyle]);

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
        (e.sourceId === SOURCE_ID || e.sourceId === ONLINE_SOURCE_ID) &&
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
      // Results that changed meanwhile don't refit over the restored camera.
      fittedKeyRef.current = idsKey;
      if (saved) map.flyTo({ ...saved, duration: duration(800) });
    }
  }, [coverage, mapReady, duration, idsKey]);

  // --- Camera: fit to the visible set of shops ------------------------------

  useEffect(() => {
    if (!mapReady || coverage) return;
    const map = mapRef.current;
    if (!map) return;
    if (fittedKeyRef.current === idsKey) return;
    const isFirstFit = fittedKeyRef.current === null;
    fittedKeyRef.current = idsKey;
    // A shared camera (from the URL) replaces the first fit.
    if (isFirstFit && openingViewport) return;

    const padding = {
      top: FIT_PADDING,
      bottom: FIT_PADDING,
      left: FIT_PADDING,
      right: FIT_PADDING + rightInset,
    };
    const fit = () => {
      const animate = isFirstFit ? 0 : duration(800);
      // No pins to frame (e.g. the results are all online-only or not yet
      // geocoded): land on Detroit the first time, and otherwise keep the
      // camera where the user left it instead of zooming out to the US.
      if (located.length === 0) {
        if (isFirstFit) {
          map.fitBounds(DETROIT_BOUNDS, { padding, duration: 0 });
        }
        return;
      }
      // One pin (possibly several co-located shops): zero-area bounds would
      // make fitBounds compute a NaN camera, so centre on it instead.
      if (groups.pins.length + onlineShops.length === 1) {
        const only = groups.pins[0]?.first ?? onlineShops[0]!;
        map.flyTo({
          center: [only.location.lng, only.location.lat],
          zoom: FIT_MAX_ZOOM,
          duration: animate,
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
        { padding, maxZoom: FIT_MAX_ZOOM, duration: animate },
      );
    };

    // The first fit is instant, so its moveend fires synchronously inside
    // `fit()` and is muted: an untouched map keeps a camera-free URL.
    silentMoveRef.current = isFirstFit;
    try {
      fit();
    } finally {
      silentMoveRef.current = false;
    }
  }, [
    idsKey,
    located,
    groups,
    onlineShops,
    mapReady,
    duration,
    openingViewport,
    coverage,
    rightInset,
  ]);

  // --- Camera: fly to the selected shop ------------------------------------

  const popupVisible =
    showPopup && !!renderPopup && !!selectedShop && !coverage;
  const lastFlownRef = useRef<string | null>(null);
  useEffect(() => {
    if (!mapReady) return;
    // Only the first run after load can skip: a shared URL with both a
    // camera and `shop` keeps that camera instead of flying to the shop.
    const skipFly = skipFirstFlyRef.current;
    skipFirstFlyRef.current = false;
    // The ships-to map keeps its own camera. A shop picked meanwhile counts
    // as flown to, so leaving restores the old camera instead of flying.
    if (coverage) {
      lastFlownRef.current = selectedPinShop?.id ?? null;
      return;
    }
    if (!selectedPinShop) {
      lastFlownRef.current = null;
      return;
    }
    // Keyed on the group so cycling co-located shops doesn't re-fly.
    if (lastFlownRef.current === selectedPinShop.id) return;
    lastFlownRef.current = selectedPinShop.id;
    if (skipFly) return;
    const map = mapRef.current;
    if (!map) return;
    const height = map.getContainer().clientHeight;
    // Push the pin below centre so the popup above it has room.
    const offsetY = popupVisible ? Math.min(Math.round(height * 0.22), 150) : 0;
    map.flyTo({
      center: [selectedPinShop.location.lng, selectedPinShop.location.lat],
      zoom: Math.max(map.getZoom(), SELECT_MIN_ZOOM),
      offset: [0, offsetY],
      duration: duration(900),
      essential: false,
    });
  }, [selectedPinShop, mapReady, popupVisible, duration, coverage]);

  // --- Pointer interaction --------------------------------------------------

  const setHover = useCallback((id: string | null) => {
    if (localHoverRef.current === id) return;
    localHoverRef.current = id;
    setLocalHoverId(id);
    onHoverRef.current?.(id);
  }, []);

  const handleMouseMove = useCallback(
    (e: MapLayerMouseEvent) => {
      const features = e.features ?? [];
      setCursor(features.length > 0 ? "pointer" : "");
      const top = features[0];
      const id =
        top && PIN_LAYERS.has(top.layer.id)
          ? String((top.properties as Partial<ShopFeatureProps>).shopId ?? "")
          : "";
      setHover(id || null);
    },
    [setHover],
  );

  const handleMouseLeave = useCallback(() => {
    setCursor("");
    setHover(null);
  }, [setHover]);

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
      const bounds = serviceAreaBounds(mapShops);
      if (bounds) {
        map.fitBounds(bounds, {
          padding: FIT_PADDING,
          duration: duration(800),
        });
      }
    },
    [onServiceAreasChange, mapShops, duration],
  );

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
      style={
        {
          "--artisan-map-user-color": colors.userLocation,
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
        </Source>

        <Source
          id={ONLINE_SOURCE_ID}
          type="geojson"
          data={onlineGeojson}
          promoteId="groupId"
        >
          <Layer {...layers.onlinePins} />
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
            shops={mapShops}
            visible={serviceAreas}
            selectedShop={selectedShop}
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

        {popupVisible && selectedShop && selectedPinShop && renderPopup && (
          <Popup
            longitude={selectedPinShop.location.lng}
            latitude={selectedPinShop.location.lat}
            className="artisan-map-popup"
            closeButton={false}
            closeOnClick={false}
            maxWidth="320px"
            offset={
              selectedPinShop.onlineOnly ? PARCEL_POPUP_OFFSET : POPUP_OFFSET
            }
            focusAfterOpen={false}
            onClose={() => onSelectRef.current(null)}
          >
            {renderPopup(selectedShop)}
          </Popup>
        )}

        <NavigationControl position="top-right" showCompass={false} />
        <AttributionControl position="bottom-right" compact />
      </MapGL>

      <MapLegend
        colors={colors}
        showUserLocation={!!userLocation}
        onlineView={onlineView}
        showServiceAreas={serviceAreas && !coverage}
        showParcels={onlineView === "pins" && onlineShops.length > 0}
      />

      <Button
        type="button"
        variant="secondary"
        size="icon"
        aria-label="Show artisans near me"
        title="Show artisans near me"
        onClick={handleNearMe}
        disabled={locating}
        className="border-border bg-card text-foreground hover:bg-secondary absolute top-[82px] right-[10px] z-10 size-[31px] rounded-[4px] border shadow-xs"
      >
        {locating ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <LocateFixed className="size-4" aria-hidden />
        )}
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
          className="absolute top-[121px] right-[10px] z-10"
        />
      )}
    </div>
  );
}

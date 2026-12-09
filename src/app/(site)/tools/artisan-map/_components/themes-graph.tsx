"use client";

import type { KeyboardEvent, ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { RelatedEdge, Relatedness } from "../_lib/related";
import type { LayoutPadding } from "../_lib/themes-layout";
import type { MapShop } from "../_lib/types";
import type { MapPlacePin } from "~/lib/constants/shop-connections";
import { findSector } from "~/lib/constants/shop-sectors";
import { cn } from "~/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { placeLabels } from "../_lib/label-placement";
import { edgesAmong, placeKey, RELATED_WEIGHTS } from "../_lib/related";
import { computeThemesLayout } from "../_lib/themes-layout";
import { useMapSectors } from "./map-sectors-context";
import { MAP_BRAND_COLORS, useMapTheme } from "./map-style";
import { RecordedUnavailableNote } from "./shop-connections";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TWEEN_MS = 900;
/** Background opacity once the graph covers the map. */
const COVER_OPACITY = 0.9;
/** Opacity of nodes outside the hovered or selected shop's network. */
const DIM_OPACITY = 0.14;
const LABEL_FONT_SIZE = 12;
const LABEL_FONT_WEIGHT = 500;
const LABEL_HEIGHT = 16;
const LABEL_MAX_CHARS = 28;
/** Labels stay this far inside the overlay so none are clipped. */
const LABEL_EDGE_GAP = 4;
/** Bottom edge of the Arrange-by control; nothing is drawn or labelled above it. */
const ARRANGE_CONTROL_CLEARANCE = 64;
/** Docked card: 300px wide plus its 12px inset and a small gap. */
const DOCKED_CARD_CLEARANCE = 320;

const STRENGTH_OPTIONS = [
  { value: 1, label: "Any" },
  { value: 2, label: "2+" },
  { value: 3, label: "3+" },
  { value: 4, label: "4" },
] as const;

// ---------------------------------------------------------------------------
// Types / helpers
// ---------------------------------------------------------------------------

export type ThemesPhase = "entering" | "shown" | "exiting";

type Point = { x: number; y: number };

/** What's drawn at one instant: node positions and opacities, and the cover. */
type Frame = {
  pos: Map<string, Point>;
  alpha: Map<string, number>;
  bg: number;
};

type Tween = {
  from: Frame;
  to: Frame;
  kind: "enter" | "exit" | "move";
  start: number | null;
  onDone?: () => void;
};

export type ThemesGraphProps = {
  /** Already filtered; every one is a node, located or not. */
  shops: MapShop[];
  relatedness: Relatedness;
  selectedShopId: string | null;
  hoveredShopId: string | null;
  onSelectShop: (id: string | null) => void;
  onHoverShop: (id: string | null) => void;
  /** Places; each one tied to a shown shop is a node, linked to its shops. */
  places?: MapPlacePin[];
  selectedPlaceId?: string | null;
  hoveredPlaceId?: string | null;
  onSelectPlace?: (id: string | null) => void;
  onHoverPlace?: (id: string | null) => void;
  /** Weakest link drawn when nothing is focused (1-4). */
  minStrength: number;
  onMinStrengthChange: (strength: number) => void;
  /** Where each shop's pin sits on the map, in this overlay's pixels. */
  getGeoPositions: () => Map<string, Point> | null;
  reducedMotion: boolean;
  phase: ThemesPhase;
  /** The exit animation finished; the map can take over. */
  onExited: () => void;
  /** The selected shop's card, docked top-right (desktop only). */
  renderCard?: (shop: MapShop) => ReactNode;
  /** The selected place's card, docked the same way. */
  renderPlaceCard?: (place: MapPlacePin) => ReactNode;
  /** The confirmed ties failed to load; only shared-interest links show. */
  recordedUnavailable?: boolean;
  onRetryRecorded?: () => void;
};

const NO_PLACES: MapPlacePin[] = [];

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/**
 * Room around the graph: the Arrange-by control sits top-left, the strength
 * card bottom-left (higher on mobile, above the List button), and the sides
 * leave space for a label beside an outermost node.
 */
function layoutPadding(width: number): LayoutPadding {
  const side = Math.min(120, width * 0.12);
  return {
    top: ARRANGE_CONTROL_CLEARANCE + 16,
    right: side,
    bottom: width >= 768 ? 130 : 210,
    left: side,
  };
}

const nodeRadius = (degree: number) => 6 + Math.sqrt(degree) * 3.2;

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

const truncate = (name: string) =>
  name.length > LABEL_MAX_CHARS
    ? `${name.slice(0, LABEL_MAX_CHARS - 1).trimEnd()}…`
    : name;

function lerpFrame(from: Frame, to: Frame, t: number): Frame {
  const pos = new Map<string, Point>();
  const alpha = new Map<string, number>();
  for (const [id, end] of to.pos) {
    const start = from.pos.get(id) ?? end;
    pos.set(id, {
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
    const a0 = from.alpha.get(id) ?? 0;
    const a1 = to.alpha.get(id) ?? 1;
    alpha.set(id, a0 + (a1 - a0) * t);
  }
  return { pos, alpha, bg: from.bg + (to.bg - from.bg) * t };
}

/** Quadratic arc between two nodes, bent to one side by id order. */
function arcPath(a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return `M${a.x},${a.y}`;
  const bend = Math.min(60, dist * 0.18);
  const cx = (a.x + b.x) / 2 - (dy / dist) * bend;
  const cy = (a.y + b.y) / 2 + (dx / dist) * bend;
  return `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`;
}

let measureCanvas: HTMLCanvasElement | null = null;

function measureLabels(
  names: string[],
  fontFamily: string,
  /** Only re-runs the measurement once fonts load. */
  _fontsReady: boolean,
) {
  measureCanvas ??= document.createElement("canvas");
  const ctx = measureCanvas.getContext("2d");
  const widths = new Map<string, number>();
  if (ctx) {
    ctx.font = `${LABEL_FONT_WEIGHT} ${LABEL_FONT_SIZE}px ${fontFamily}`;
  }
  for (const name of names) {
    widths.set(
      name,
      ctx ? ctx.measureText(name).width : name.length * LABEL_FONT_SIZE * 0.55,
    );
  }
  return widths;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ThemesGraph({
  shops,
  relatedness,
  selectedShopId,
  hoveredShopId,
  onSelectShop,
  onHoverShop,
  places = NO_PLACES,
  selectedPlaceId = null,
  hoveredPlaceId = null,
  onSelectPlace,
  onHoverPlace,
  minStrength,
  onMinStrengthChange,
  getGeoPositions,
  reducedMotion,
  phase,
  onExited,
  renderCard,
  renderPlaceCard,
  recordedUnavailable = false,
  onRetryRecorded,
}: ThemesGraphProps) {
  const theme = useMapTheme();
  const sectors = useMapSectors();
  const accent = MAP_BRAND_COLORS[theme].accentActive;
  const recordedColor = MAP_BRAND_COLORS[theme].accent;
  const placeFill = MAP_BRAND_COLORS[theme].legendPin;
  const strengthLabelId = useId();

  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [fontFamily, setFontFamily] = useState("sans-serif");
  const [fontsReady, setFontsReady] = useState(false);

  const getGeoRef = useRef(getGeoPositions);
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    getGeoRef.current = getGeoPositions;
    onExitedRef.current = onExited;
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () =>
      setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    setFontFamily(getComputedStyle(el).fontFamily || "sans-serif");
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Labels are measured again once the web font has loaded.
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) setFontsReady(true);
    });
    return () => {
      live = false;
      observer.disconnect();
    };
  }, []);

  // --- Graph ----------------------------------------------------------------

  const shopsById = useMemo(
    () => new Map(shops.map((shop) => [shop.id, shop])),
    [shops],
  );
  // Keyed on the ids, so a new array with the same shops doesn't re-run
  // the layout.
  const idsKey = useMemo(
    () =>
      shops
        .map((s) => s.id)
        .sort()
        .join("|"),
    [shops],
  );
  const visibleIds = useMemo(
    () => new Set(idsKey ? idsKey.split("|") : []),
    [idsKey],
  );

  // A place is a node while it's tied to a shown shop, keyed by `placeKey`.
  const { placeByNode, placeEdges } = useMemo(() => {
    const placeByNode = new Map<string, MapPlacePin>();
    const placeEdges: RelatedEdge[] = [];
    for (const place of places) {
      const node = placeKey(place.id);
      const linked = new Set<string>();
      for (const link of relatedness.shopsByPlace.get(place.id) ?? []) {
        if (!visibleIds.has(link.shop) || linked.has(link.shop)) continue;
        linked.add(link.shop);
        placeEdges.push({
          a: link.shop,
          b: node,
          score: RELATED_WEIGHTS.recorded,
          strength: 4,
          complement: false,
          recorded: true,
        });
      }
      if (linked.size > 0) placeByNode.set(node, place);
    }
    return { placeByNode, placeEdges };
  }, [places, relatedness, visibleIds]);
  const nodeIds = useMemo(
    () =>
      placeByNode.size === 0
        ? visibleIds
        : new Set([...visibleIds, ...placeByNode.keys()]),
    [visibleIds, placeByNode],
  );
  const nameOf = useCallback(
    (id: string) => shopsById.get(id)?.name ?? placeByNode.get(id)?.name ?? "",
    [shopsById, placeByNode],
  );

  // Every link shapes the layout; the strength toggle only filters what's
  // drawn, so moving it never reshuffles the nodes.
  const allEdges = useMemo(() => {
    const shopEdges = edgesAmong(relatedness, visibleIds, 1);
    return placeEdges.length === 0 ? shopEdges : [...shopEdges, ...placeEdges];
  }, [relatedness, visibleIds, placeEdges]);
  const { degree, neighbors } = useMemo(() => {
    const degree = new Map<string, number>();
    const neighbors = new Map<string, Set<string>>();
    for (const id of nodeIds) {
      degree.set(id, 0);
      neighbors.set(id, new Set());
    }
    for (const e of allEdges) {
      degree.set(e.a, (degree.get(e.a) ?? 0) + 1);
      degree.set(e.b, (degree.get(e.b) ?? 0) + 1);
      neighbors.get(e.a)?.add(e.b);
      neighbors.get(e.b)?.add(e.a);
    }
    return { degree, neighbors };
  }, [nodeIds, allEdges]);

  /** The last layout, so a filter change starts from where nodes are. */
  const prevLayoutRef = useRef<Map<string, Point> | null>(null);
  const layout = useMemo(() => {
    if (size.width === 0 || size.height === 0) return null;
    const nodes = [...nodeIds].map((id) => ({
      id,
      r: nodeRadius(degree.get(id) ?? 0),
    }));
    return computeThemesLayout(nodes, allEdges, {
      width: size.width,
      height: size.height,
      padding: layoutPadding(size.width),
      seedPositions: prevLayoutRef.current ?? getGeoRef.current() ?? undefined,
    });
  }, [nodeIds, allEdges, degree, size.width, size.height]);
  useEffect(() => {
    if (layout) prevLayoutRef.current = layout;
  }, [layout]);

  // --- Animation ------------------------------------------------------------

  const [frame, setFrame] = useState<Frame | null>(null);
  const frameRef = useRef<Frame | null>(null);
  const [tweenKind, setTweenKind] = useState<Tween["kind"] | null>(null);
  const tweenRef = useRef<Tween | null>(null);
  const plannedRef = useRef<{
    layout: Map<string, Point>;
    phase: ThemesPhase;
  } | null>(null);

  const commit = useCallback((next: Frame) => {
    frameRef.current = next;
    setFrame(next);
  }, []);

  useEffect(() => {
    if (!layout) {
      // Never measured, so nothing to animate back.
      if (phase === "exiting") onExitedRef.current();
      return;
    }
    const planned = plannedRef.current;
    // Re-runs for the same target (Strict Mode, a reduced-motion change)
    // resume the tween already under way.
    if (planned?.layout !== layout || planned.phase !== phase) {
      plannedRef.current = { layout, phase };
      const prevPhase = planned?.phase ?? null;
      const current = frameRef.current;
      const center = { x: size.width / 2, y: size.height / 2 };
      const settled: Frame = {
        pos: layout,
        alpha: new Map([...layout.keys()].map((id) => [id, 1])),
        bg: COVER_OPACITY,
      };

      if (phase === "exiting") {
        if (prevPhase !== "exiting") {
          // Back to each shop's pin; shops the map doesn't draw fade out.
          const from = current ?? settled;
          const geo = getGeoRef.current();
          const pos = new Map<string, Point>();
          const alpha = new Map<string, number>();
          for (const [id, p] of from.pos) {
            const target = geo?.get(id);
            pos.set(id, target ?? p);
            alpha.set(id, target ? 1 : 0);
          }
          tweenRef.current = {
            from,
            to: { pos, alpha, bg: 0 },
            kind: "exit",
            start: null,
            onDone: () => onExitedRef.current(),
          };
        }
      } else if (!current && phase === "shown") {
        // Opened straight into this view: no animation.
        tweenRef.current = null;
        commit(settled);
      } else if (!current || prevPhase === "exiting") {
        // Out of the map: from each shop's pin, unpinned shops fade in
        // from the middle.
        const geo = current ? null : getGeoRef.current();
        const pos = new Map<string, Point>();
        const alpha = new Map<string, number>();
        for (const id of layout.keys()) {
          const p = current?.pos.get(id) ?? geo?.get(id);
          pos.set(id, p ?? center);
          alpha.set(id, p ? (current?.alpha.get(id) ?? 1) : 0);
        }
        const from = { pos, alpha, bg: current?.bg ?? 0 };
        commit(from);
        tweenRef.current = { from, to: settled, kind: "enter", start: null };
      } else {
        // Filters or size changed: glide to the new layout. New nodes fade
        // in where they land.
        tweenRef.current = {
          from: current,
          to: settled,
          kind: "move",
          start: null,
        };
      }
    }

    const tween = tweenRef.current;
    if (!tween) return;
    const ms = reducedMotion ? 0 : TWEEN_MS;
    const finish = () => {
      tweenRef.current = null;
      commit(tween.to);
      setTweenKind(null);
      tween.onDone?.();
    };
    if (ms === 0) {
      finish();
      return;
    }
    setTweenKind(tween.kind);
    let raf = requestAnimationFrame(function step(now) {
      tween.start ??= now;
      const t = Math.min(1, (now - tween.start) / ms);
      if (t >= 1) {
        finish();
        return;
      }
      commit(lerpFrame(tween.from, tween.to, easeInOutCubic(t)));
      raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [layout, phase, reducedMotion, size.width, size.height, commit]);

  // --- Focus ----------------------------------------------------------------

  const placeNode = (id: string | null) =>
    id && placeByNode.has(placeKey(id)) ? placeKey(id) : null;
  const selectedId =
    selectedShopId && visibleIds.has(selectedShopId)
      ? selectedShopId
      : placeNode(selectedPlaceId);
  const hoveredId =
    hoveredShopId && visibleIds.has(hoveredShopId)
      ? hoveredShopId
      : placeNode(hoveredPlaceId);
  const focusId = hoveredId ?? selectedId;
  const focusNeighbors = focusId ? neighbors.get(focusId) : undefined;

  const drawnEdges = useMemo<RelatedEdge[]>(
    () =>
      focusId
        ? allEdges.filter((e) => e.a === focusId || e.b === focusId)
        : allEdges.filter((e) => e.strength >= minStrength),
    [allEdges, focusId, minStrength],
  );

  const isDimmed = (id: string) =>
    !!focusId && id !== focusId && !focusNeighbors?.has(id);

  // --- Labels ---------------------------------------------------------------

  const cardDocked =
    !!selectedId &&
    (placeByNode.has(selectedId) ? !!renderPlaceCard : !!renderCard) &&
    phase !== "exiting" &&
    size.width >= 640;

  const labelWidths = useMemo(
    () =>
      measureLabels(
        [...shops, ...placeByNode.values()].map((s) => truncate(s.name)),
        fontFamily,
        fontsReady,
      ),
    [shops, placeByNode, fontFamily, fontsReady],
  );

  const animating = tweenKind !== null;
  const labels = useMemo(() => {
    if (!frame || animating) return null;
    const selectedPeers = selectedId ? neighbors.get(selectedId) : undefined;
    const hoveredPeers = hoveredId ? neighbors.get(hoveredId) : undefined;
    const items = [];
    for (const [id, p] of frame.pos) {
      const name = nameOf(id);
      if (!name) continue;
      if (focusId && id !== focusId && !focusNeighbors?.has(id)) continue;
      const deg = degree.get(id) ?? 0;
      const priority =
        id === selectedId
          ? 5e6
          : selectedPeers?.has(id)
            ? 4e6 + deg
            : id === hoveredId
              ? 3e6
              : hoveredPeers?.has(id)
                ? 2e6 + deg
                : deg;
      const measured = labelWidths.get(truncate(name)) ?? 0;
      // Selected labels are bolder, so leave room; a diamond's corners
      // reach past its nominal radius.
      const width = measured * (id === selectedId ? 1.1 : 1.03) + 4;
      const radius = nodeRadius(deg) * (placeByNode.has(id) ? 1.25 : 1);
      items.push({
        id,
        x: p.x,
        y: p.y,
        r: radius,
        width,
        height: LABEL_HEIGHT,
        priority,
        required:
          id === selectedId ||
          !!selectedPeers?.has(id) ||
          id === hoveredId ||
          !!hoveredPeers?.has(id),
      });
    }
    return placeLabels(items, {
      x0: LABEL_EDGE_GAP,
      y0: ARRANGE_CONTROL_CLEARANCE,
      // Keep labels out from under the docked card.
      x1: size.width - (cardDocked ? DOCKED_CARD_CLEARANCE : LABEL_EDGE_GAP),
      y1: size.height - LABEL_EDGE_GAP,
    });
  }, [
    frame,
    animating,
    nameOf,
    selectedId,
    hoveredId,
    focusId,
    focusNeighbors,
    neighbors,
    degree,
    placeByNode,
    labelWidths,
    size.width,
    size.height,
    cardDocked,
  ]);

  // --- Keyboard -------------------------------------------------------------

  const order = useMemo(
    () => [...nodeIds].sort((a, b) => byName(nameOf(a), nameOf(b))),
    [nodeIds, nameOf],
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const tabStop =
    activeId && nodeIds.has(activeId) ? activeId : (selectedId ?? order[0]);

  /** Selects a shop or place node; null clears either. */
  const selectNode = (id: string | null) => {
    const place = id ? placeByNode.get(id) : undefined;
    if (place) onSelectPlace?.(place.id);
    else onSelectShop(id);
  };
  const hoverNode = (id: string | null) => {
    const place = id ? placeByNode.get(id) : undefined;
    if (place) onHoverPlace?.(place.id);
    else {
      onHoverShop(id);
      if (!id) onHoverPlace?.(null);
    }
  };
  const nodeRefs = useRef(new Map<string, SVGGElement>());

  const focusNode = (id: string | undefined) => {
    if (!id) return;
    setActiveId(id);
    nodeRefs.current.get(id)?.focus();
  };

  const handleNodeKeyDown = (e: KeyboardEvent<SVGGElement>, id: string) => {
    const index = order.indexOf(id);
    const n = order.length;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        focusNode(order[(index + 1) % n]);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        focusNode(order[(index - 1 + n) % n]);
        break;
      case "Home":
        focusNode(order[0]);
        break;
      case "End":
        focusNode(order[n - 1]);
        break;
      case "Enter":
      case " ":
        selectNode(id === selectedId ? null : id);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // --- Copy -----------------------------------------------------------------

  const focusName = focusId ? nameOf(focusId) : "";
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  const status = focusName
    ? `${focusName}: ${plural(drawnEdges.length, "connection")}`
    : `${plural(drawnEdges.length, "connection")} among ${plural(
        visibleIds.size,
        "artisan",
      )}${placeByNode.size > 0 ? ` and ${plural(placeByNode.size, "place")}` : ""}${
        minStrength > 1 ? ` (${minStrength}+ in common)` : ""
      }`;
  const hasRecorded = allEdges.some((e) => e.recorded);

  const selectedShop = selectedId ? shopsById.get(selectedId) : undefined;
  const selectedPlace = selectedId ? placeByNode.get(selectedId) : undefined;
  const edgesShown = !animating || tweenKind === "move";
  const fade = reducedMotion ? "none" : "opacity 300ms ease";
  const bg = frame?.bg ?? (phase === "shown" ? COVER_OPACITY : 0);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-[5] overflow-hidden"
      style={{
        backgroundColor: `color-mix(in oklab, var(--background) ${Math.round(
          bg * 100,
        )}%, transparent)`,
      }}
    >
      {frame && size.width > 0 && (
        <svg
          width={size.width}
          height={size.height}
          role="group"
          aria-label="Artisans arranged by what they share"
          className="absolute inset-0 block"
        >
          <rect
            width={size.width}
            height={size.height}
            fill="transparent"
            onClick={() => selectNode(null)}
          />

          <g
            aria-hidden
            className="pointer-events-none"
            style={{ opacity: edgesShown ? 1 : 0, transition: fade }}
          >
            {drawnEdges.map((e) => {
              const a = frame.pos.get(e.a);
              const b = frame.pos.get(e.b);
              if (!a || !b) return null;
              const opacity = e.recorded
                ? focusId
                  ? 1
                  : 0.85
                : focusId
                  ? Math.min(1, 0.4 + e.strength * 0.15)
                  : 0.25 + e.strength * 0.14;
              return (
                <path
                  key={`${e.a}|${e.b}`}
                  d={arcPath(a, b)}
                  fill="none"
                  stroke={
                    e.recorded
                      ? recordedColor
                      : e.complement
                        ? accent
                        : "var(--muted-foreground)"
                  }
                  strokeWidth={e.recorded ? 3.5 : 1 + e.strength * 1.3}
                  strokeLinecap="round"
                  opacity={opacity}
                />
              );
            })}
          </g>

          <g>
            {order.map((id) => {
              const shop = shopsById.get(id);
              const place = shop ? undefined : placeByNode.get(id);
              const p = frame.pos.get(id);
              if ((!shop && !place) || !p) return null;
              const sector = shop ? findSector(sectors, shop.sector) : null;
              const deg = degree.get(id) ?? 0;
              const r = nodeRadius(deg);
              const selected = id === selectedId;
              const hovered = id === hoveredId;
              const alpha =
                (frame.alpha.get(id) ?? 1) * (isDimmed(id) ? DIM_OPACITY : 1);
              const fill = sector ? sector.color[theme] : placeFill;
              const stroke =
                selected || hovered ? "var(--foreground)" : "var(--background)";
              const strokeWidth = selected || hovered ? 2.5 : 1.5;
              const label = place
                ? `${place.name}, place${place.upcoming ? ", opening soon" : ""}, ${plural(deg, "connection")}`
                : `${shop!.name}, ${sector!.name}, ${plural(deg, "connection")}`;
              // A diamond whose corners reach about as far as a circle's edge.
              const half = r * 0.85;
              return (
                <g
                  key={id}
                  ref={(el) => {
                    if (el) nodeRefs.current.set(id, el);
                    else nodeRefs.current.delete(id);
                  }}
                  role="button"
                  tabIndex={id === tabStop ? 0 : -1}
                  aria-pressed={selected}
                  aria-label={label}
                  transform={`translate(${p.x},${p.y})`}
                  opacity={alpha}
                  className="group cursor-pointer outline-none"
                  onClick={() => selectNode(selected ? null : id)}
                  onKeyDown={(e) => handleNodeKeyDown(e, id)}
                  // Hover is a mouse thing: a tap must never leave a node "hovered".
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") hoverNode(id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === "mouse") hoverNode(null);
                  }}
                  onFocus={(e) => {
                    setActiveId(id);
                    if (e.currentTarget.matches(":focus-visible"))
                      hoverNode(id);
                  }}
                  onBlur={() => hoverNode(null)}
                >
                  <circle
                    r={r + 7}
                    fill="none"
                    stroke="var(--foreground)"
                    strokeWidth={2}
                    className="opacity-0 group-focus-visible:opacity-100"
                  />
                  {selected && (
                    <circle
                      r={r + 4}
                      fill="none"
                      stroke="var(--foreground)"
                      strokeWidth={1.5}
                    />
                  )}
                  {place ? (
                    <rect
                      x={-half}
                      y={-half}
                      width={half * 2}
                      height={half * 2}
                      rx={half * 0.2}
                      transform="rotate(45)"
                      fill={fill}
                      fillOpacity={place.upcoming ? 0.35 : 1}
                      stroke={
                        place.upcoming && !selected && !hovered ? fill : stroke
                      }
                      strokeWidth={place.upcoming ? 2 : strokeWidth}
                      strokeDasharray={place.upcoming ? "3 2.5" : undefined}
                    />
                  ) : shop!.onlineOnly ? (
                    <rect
                      x={-r * 0.9}
                      y={-r * 0.9}
                      width={r * 1.8}
                      height={r * 1.8}
                      rx={r * 0.35}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                  ) : (
                    <circle
                      r={r}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                  )}
                </g>
              );
            })}
          </g>

          <g
            aria-hidden
            className="pointer-events-none"
            style={{ opacity: labels ? 1 : 0, transition: fade }}
          >
            {labels &&
              [...labels].map(([id, spot]) => {
                const name = nameOf(id);
                if (!spot || !name) return null;
                return (
                  <text
                    key={id}
                    x={spot.x}
                    y={spot.y}
                    textAnchor={spot.anchor}
                    dominantBaseline="central"
                    fontSize={LABEL_FONT_SIZE}
                    fontWeight={id === selectedId ? 700 : LABEL_FONT_WEIGHT}
                    style={{
                      fill: "var(--foreground)",
                      paintOrder: "stroke",
                      stroke: "var(--background)",
                      strokeWidth: 3.5,
                      strokeLinejoin: "round",
                    }}
                  >
                    {truncate(name)}
                  </text>
                );
              })}
          </g>
        </svg>
      )}

      {/* Bottom-left: link strength, legend and a live summary. On phones it
          sits above the List button and steps aside for the shop card. */}
      <div
        className={cn(
          "bg-card text-card-foreground absolute bottom-[5.25rem] left-3 z-10 flex w-[min(19rem,calc(100%-1.5rem))] flex-col gap-2 rounded-lg border p-2.5 shadow-md transition-opacity md:bottom-3",
          (selectedShop ?? selectedPlace) && "max-md:hidden",
          phase === "exiting" && "pointer-events-none opacity-0",
        )}
      >
        <span id={strengthLabelId} className="text-sm font-medium">
          Things in common
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-labelledby={strengthLabelId}
          value={String(minStrength)}
          // Radix sends "" when the active item is clicked again; keep it.
          onValueChange={(next) => {
            const value = Number(next);
            if (value >= 1 && value <= 4) onMinStrengthChange(value);
          }}
          className="bg-background"
        >
          {STRENGTH_OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={String(option.value)}
              className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground focus-visible:outline-foreground h-8 px-3 text-xs focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {recordedUnavailable && (
          <RecordedUnavailableNote onRetry={onRetryRecorded} />
        )}
        <p aria-live="polite" className="text-muted-foreground text-xs">
          {status}
        </p>
        <ul
          aria-label="Graph legend"
          className="text-muted-foreground hidden grid-cols-2 gap-x-3 gap-y-1 text-xs md:grid"
        >
          <li className="flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden className="shrink-0">
              {sectors.slice(0, 3).map((s, i) => (
                <circle
                  key={s.slug}
                  cx={4 + i * 7}
                  cy={5}
                  r={3.5}
                  fill={s.color[theme]}
                />
              ))}
            </svg>
            Color = sector
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="12" aria-hidden className="shrink-0">
              <circle cx={4} cy={6} r={3} fill="var(--muted-foreground)" />
              <circle cx={15} cy={6} r={5.5} fill="var(--muted-foreground)" />
            </svg>
            Size = connections
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="12" aria-hidden className="shrink-0">
              <path
                d="M1 3h20"
                stroke="var(--muted-foreground)"
                strokeWidth={1.3}
              />
              <path
                d="M1 9h20"
                stroke="var(--muted-foreground)"
                strokeWidth={4}
              />
            </svg>
            Thicker = more in common
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="12" aria-hidden className="shrink-0">
              <path
                d="M1 6h20"
                stroke={accent}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            </svg>
            Offer ↔ need
          </li>
          {hasRecorded && (
            <li className="flex items-center gap-1.5">
              <svg width="22" height="12" aria-hidden className="shrink-0">
                <path
                  d="M1 6h20"
                  stroke={recordedColor}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                />
              </svg>
              Confirmed link
            </li>
          )}
          {placeByNode.size > 0 && (
            <li className="flex items-center gap-1.5">
              <svg width="22" height="12" aria-hidden className="shrink-0">
                <rect
                  x={7}
                  y={2}
                  width={8}
                  height={8}
                  rx={1}
                  transform="rotate(45 11 6)"
                  fill={placeFill}
                />
              </svg>
              Place
            </li>
          )}
        </ul>
      </div>

      {renderCard && selectedShop && phase !== "exiting" && (
        <div className="absolute top-3 right-3 z-10 max-h-[calc(100%-1.5rem)] w-[300px] overflow-auto overscroll-contain rounded-xl">
          {renderCard(selectedShop)}
        </div>
      )}
      {renderPlaceCard && selectedPlace && phase !== "exiting" && (
        <div className="absolute top-3 right-3 z-10 max-h-[calc(100%-1.5rem)] w-[300px] overflow-auto overscroll-contain rounded-xl">
          {renderPlaceCard(selectedPlace)}
        </div>
      )}
    </div>
  );
}

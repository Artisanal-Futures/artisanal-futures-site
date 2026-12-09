"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useState } from "react";
import { Info, X } from "lucide-react";

import type { OnlineView } from "../_lib/reach";
import type { MapBrandColors } from "./map-style";
import { cn } from "~/lib/utils";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STORAGE_KEY = "artisan-map:legend-open";
/** Matches Tailwind's `md`; the legend starts open at and above this width. */
const DESKTOP_QUERY = "(min-width: 768px)";

// ---------------------------------------------------------------------------
// Swatches
// ---------------------------------------------------------------------------

/**
 * The map pin, drawn with the same 30x40 geometry as `pin-image.ts`. Always
 * the neutral `legendPin` fill: the legend explains shapes, and the sector
 * chips explain colours.
 */
function PinGlyph({
  colors,
  outline = colors.pinStroke,
  className,
}: {
  colors: MapBrandColors;
  outline?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 30 40"
      className={cn("h-[22px] w-[16.5px] shrink-0", className)}
      aria-hidden
    >
      <path
        d="M15 37 L5.66 18.79 A10.5 10.5 0 1 1 24.34 18.79 Z"
        fill={colors.legendPin}
        stroke={outline}
        strokeWidth={outline === colors.pinStroke ? 1.5 : 2.5}
        strokeLinejoin="round"
      />
      <circle cx={15} cy={14} r={4} fill={colors.pinStroke} />
    </svg>
  );
}

/** The online-only parcel, drawn like `createParcelImage` in `pin-image.ts`. */
function ParcelGlyph({ colors }: { colors: MapBrandColors }) {
  return (
    <svg viewBox="0 0 30 30" className="size-5 shrink-0" aria-hidden>
      <rect
        x={4.5}
        y={5.5}
        width={21}
        height={19}
        rx={2.5}
        fill={colors.legendPin}
        stroke={colors.pinStroke}
        strokeWidth={1.5}
      />
      <path d="M4.5 12 H25.5" stroke={colors.pinStroke} strokeWidth={1.7} />
      <rect x={13.4} y={5.5} width={3.2} height={6.5} fill={colors.pinStroke} />
    </svg>
  );
}

/** Outline of the place marker, as `createPlaceImage` draws it (30x36). */
const PLACE_PATH =
  "M8.5 3 H21.5 A3.5 3.5 0 0 1 25 6.5 V19.5 A3.5 3.5 0 0 1 21.5 23 H20 L15 32 L10 23 H8.5 A3.5 3.5 0 0 1 5 19.5 V6.5 A3.5 3.5 0 0 1 8.5 3 Z";

/** A place: ink fill, or a dashed outline while it isn't open yet. */
function PlaceGlyph({
  colors,
  upcoming = false,
}: {
  colors: MapBrandColors;
  upcoming?: boolean;
}) {
  return (
    <svg viewBox="0 0 30 36" className="h-[22px] w-[18px] shrink-0" aria-hidden>
      {upcoming ? (
        <>
          <path
            d={PLACE_PATH}
            fill="none"
            stroke={colors.ink}
            strokeWidth={2.6}
            strokeDasharray="5 3.5"
            strokeOpacity={0.8}
          />
          <rect
            x={11.8}
            y={9.8}
            width={6.4}
            height={6.4}
            rx={0.8}
            fill={colors.ink}
            fillOpacity={0.8}
          />
        </>
      ) : (
        <>
          <path
            d={PLACE_PATH}
            fill={colors.ink}
            stroke={colors.pinStroke}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <rect
            x={11.8}
            y={9.8}
            width={6.4}
            height={6.4}
            rx={0.8}
            fill={colors.pinStroke}
          />
        </>
      )}
    </svg>
  );
}

/** A connection arc, drawn like the `artisan-connection-lines` layer. */
function ArcGlyph({ color, width }: { color: string; width: number }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path
        d="M3 17 Q12 5 21 17"
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeOpacity={0.8}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Fixed 24x24 box so every row's label lines up. */
function Swatch({ children }: { children: ReactNode }) {
  return (
    <span
      className="relative grid size-6 shrink-0 place-items-center"
      aria-hidden
    >
      {children}
    </span>
  );
}

function LegendRow({
  swatch,
  children,
}: {
  swatch: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <Swatch>{swatch}</Swatch>
      <span className="text-foreground leading-snug">{children}</span>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MapLegend({
  colors,
  showUserLocation = false,
  onlineView = "pins",
  showServiceAreas = false,
  showParcels = false,
  showConnections = false,
  showRecorded = false,
  showPlaces = false,
  showUpcomingPlaces = false,
  className,
}: {
  colors: MapBrandColors;
  /** Adds the "You" row once the viewer has used "Near me". */
  showUserLocation?: boolean;
  /** The ships-to map ("coverage") swaps the pin rows for its shading scale. */
  onlineView?: OnlineView;
  /** Adds the service-area row while that layer is on. */
  showServiceAreas?: boolean;
  /** Adds the parcel row while online-only shops are on the map. */
  showParcels?: boolean;
  /** Adds the connection rows while a selected shop's arcs are drawn. */
  showConnections?: boolean;
  /** Adds the recorded-connection row while one of those arcs is drawn. */
  showRecorded?: boolean;
  /** Adds the place row while places are on the map. */
  showPlaces?: boolean;
  /** Adds the "Opening soon" row while an upcoming place is on the map. */
  showUpcomingPlaces?: boolean;
  className?: string;
}) {
  const coverage = onlineView === "coverage";
  const panelId = useId();
  const [open, setOpen] = useState(false);

  // Read after mount so server and client markup agree. Small screens always
  // start collapsed (the card would cover the map); on desktop a saved choice
  // wins, otherwise it opens.
  useEffect(() => {
    let initial = false;
    try {
      if (window.matchMedia(DESKTOP_QUERY).matches) {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        initial = saved !== "false";
      }
    } catch {
      // Storage blocked: fall back to the viewport default.
    }
    setOpen(initial);
  }, []);

  const toggle = (next: boolean) => {
    setOpen(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Not persisted; the legend still works for this visit.
    }
  };

  // On mobile, line up with the centred "List" button instead of the edge.
  const position = cn("absolute bottom-9 left-3 z-10 md:bottom-3", className);

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Map legend"
        title="Map legend"
        aria-expanded={false}
        aria-controls={panelId}
        onClick={() => toggle(true)}
        className={cn(
          position,
          "border-border bg-card text-foreground hover:bg-secondary focus-visible:ring-ring/50 focus-visible:border-ring flex size-[31px] items-center justify-center rounded-md border shadow-xs outline-none focus-visible:ring-[3px]",
        )}
      >
        <Info className="size-4" aria-hidden />
      </button>
    );
  }

  return (
    <section
      id={panelId}
      aria-label="Map legend"
      className={cn(
        position,
        // Expanded on mobile, sit above the "List" button rather than over it.
        "bottom-24",
        "bg-card/95 text-muted-foreground w-max max-w-[min(15rem,calc(100%-1.5rem))] rounded-lg border p-3 text-xs shadow-md backdrop-blur",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-foreground text-xs font-semibold">Legend</h2>
        <button
          type="button"
          aria-label="Close map legend"
          aria-expanded
          aria-controls={panelId}
          onClick={() => toggle(false)}
          className="text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-ring/50 -mr-1 flex size-5 items-center justify-center rounded-sm outline-none focus-visible:ring-[3px]"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      {coverage && (
        <div className="mb-2 flex flex-col gap-1">
          <p className="text-foreground leading-snug">
            Shaded by how many shops in your results ship there
          </p>
          <span
            aria-hidden
            className="h-2.5 w-full rounded-full border"
            style={{
              borderColor: `color-mix(in oklab, ${colors.accent} 60%, transparent)`,
              backgroundImage: `linear-gradient(to right, color-mix(in oklab, ${colors.accent} 10%, transparent), color-mix(in oklab, ${colors.accent} 50%, transparent))`,
            }}
          />
          <span className="flex justify-between">
            <span>Fewer</span>
            <span>More</span>
          </span>
        </div>
      )}

      <ul className="space-y-1.5">
        {!coverage && (
          <>
            <LegendRow swatch={<PinGlyph colors={colors} />}>
              Storefront (exact address)
            </LegendRow>

            <LegendRow
              swatch={
                <>
                  {/* Mirrors the `areaRing` layer: faint fill, thin stroke. */}
                  <span
                    className="absolute inset-0 rounded-full border"
                    style={{
                      backgroundColor: `color-mix(in oklab, ${colors.legendPin} 12%, transparent)`,
                      borderColor: `color-mix(in oklab, ${colors.legendPin} 40%, transparent)`,
                    }}
                  />
                  <PinGlyph colors={colors} className="relative" />
                </>
              }
            >
              General area, not an address (home-based or comes to you)
            </LegendRow>

            {showParcels && (
              <LegendRow swatch={<ParcelGlyph colors={colors} />}>
                Ships / online only: general area, not a place to visit
              </LegendRow>
            )}

            {showPlaces && (
              <LegendRow swatch={<PlaceGlyph colors={colors} />}>
                Place (co-op, market, venue)
              </LegendRow>
            )}

            {showUpcomingPlaces && (
              <LegendRow swatch={<PlaceGlyph colors={colors} upcoming />}>
                Opening soon
              </LegendRow>
            )}

            {showServiceAreas && (
              <LegendRow
                swatch={
                  // Mirrors the service-area layers: sector fill, thin outline.
                  <span
                    className="size-5 rounded-full border"
                    style={{
                      backgroundColor: `color-mix(in oklab, ${colors.legendPin} 15%, transparent)`,
                      borderColor: `color-mix(in oklab, ${colors.legendPin} 55%, transparent)`,
                    }}
                  />
                }
              >
                Area a shop serves (darker where several overlap)
              </LegendRow>
            )}

            <LegendRow
              swatch={
                <>
                  {/* Mirrors the selected layers: ground ring + ink outline. */}
                  <span
                    className="absolute bottom-[3px] left-1/2 h-2.5 w-4 -translate-x-1/2 translate-y-1/2 rounded-[50%] border-2"
                    style={{
                      borderColor: colors.ink,
                      backgroundColor: `color-mix(in oklab, ${colors.ink} 12%, transparent)`,
                    }}
                  />
                  <PinGlyph
                    colors={colors}
                    outline={colors.ink}
                    className="relative"
                  />
                </>
              }
            >
              Selected artisan
            </LegendRow>

            {showConnections && (
              <>
                <LegendRow
                  swatch={
                    <span className="relative size-6">
                      <span className="absolute inset-0 -translate-y-1">
                        <ArcGlyph color={colors.ink} width={1.5} />
                      </span>
                      <span className="absolute inset-0 translate-y-1">
                        <ArcGlyph color={colors.ink} width={4} />
                      </span>
                    </span>
                  }
                >
                  Connection (thicker = more in common)
                </LegendRow>
                <LegendRow
                  swatch={<ArcGlyph color={colors.accentActive} width={2.5} />}
                >
                  Can help each other (offer ↔ need)
                </LegendRow>
              </>
            )}

            {showRecorded && (
              <LegendRow
                swatch={<ArcGlyph color={colors.accent} width={3.5} />}
              >
                Recorded connection
              </LegendRow>
            )}

            <LegendRow
              swatch={
                <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
                  <circle
                    cx={12}
                    cy={12}
                    r={10}
                    fill={colors.cluster}
                    stroke={colors.clusterStroke}
                    strokeWidth={2.5}
                    strokeOpacity={0.95}
                  />
                  <text
                    x={12}
                    y={12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={colors.clusterText}
                    fontSize={9}
                    fontWeight={700}
                  >
                    12
                  </text>
                </svg>
              }
            >
              Group of artisans. Click to zoom.
            </LegendRow>

            <LegendRow
              swatch={
                <>
                  <PinGlyph colors={colors} />
                  <span
                    className="absolute top-0 right-0 flex size-3.5 items-center justify-center rounded-full border-[1.5px] text-[8px] leading-none font-bold"
                    style={{
                      backgroundColor: colors.cluster,
                      borderColor: colors.clusterStroke,
                      color: colors.clusterText,
                    }}
                  >
                    3
                  </span>
                </>
              }
            >
              Several shops at one storefront
            </LegendRow>
          </>
        )}

        {showUserLocation && (
          <LegendRow
            swatch={
              <span
                className="size-3.5 rounded-full border-2 border-white shadow-sm"
                style={{
                  backgroundColor: colors.userLocation,
                  boxShadow: `0 0 0 3px color-mix(in oklab, ${colors.userLocation} 25%, transparent)`,
                }}
              />
            }
          >
            You
          </LegendRow>
        )}
      </ul>
    </section>
  );
}

"use client";

import type { ReactNode } from "react";

import type { MapBrandColors } from "./map-style";
import { cn } from "~/lib/utils";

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
      <span className="leading-snug">{children}</span>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/** What is on the map right now; the key lists a row for each. */
export type MapKeyFlags = {
  /** The shipping view: its shading scale replaces the pin rows. */
  coverage: boolean;
  /** Storefront pins (exact address) in view. */
  exactPins: boolean;
  /** General-area pins in view. */
  approximatePins: boolean;
  /** Online-only parcels in view. */
  parcels: boolean;
  /** Clusters in view. */
  clusters: boolean;
  /** A pin shared by several storefronts in view. */
  sharedPins: boolean;
  places: boolean;
  upcomingPlaces: boolean;
  serviceAreas: boolean;
  /** A selected artisan's pin is drawn. */
  selected: boolean;
  /** Shared-interest arcs are drawn. */
  connections: boolean;
  /** Confirmed (admin-recorded) arcs are drawn. */
  recorded: boolean;
  /** The viewer's "Near me" dot. */
  userLocation: boolean;
};

/**
 * The map key, shown inside the Layers popover: one row per kind of mark
 * currently on the map, so it never explains things that aren't there.
 */
export function MapKey({
  colors,
  flags,
  className,
}: {
  colors: MapBrandColors;
  flags: MapKeyFlags;
  className?: string;
}) {
  const { coverage } = flags;
  const rows: ReactNode[] = [];

  if (!coverage) {
    if (flags.exactPins) {
      rows.push(
        <LegendRow key="exact" swatch={<PinGlyph colors={colors} />}>
          Storefront (exact address)
        </LegendRow>,
      );
    }
    if (flags.approximatePins) {
      rows.push(
        <LegendRow
          key="approximate"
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
        </LegendRow>,
      );
    }
    if (flags.parcels) {
      rows.push(
        <LegendRow key="parcels" swatch={<ParcelGlyph colors={colors} />}>
          Ships or sells online: general area, not a place to visit
        </LegendRow>,
      );
    }
    if (flags.places) {
      rows.push(
        <LegendRow key="places" swatch={<PlaceGlyph colors={colors} />}>
          Place (co-op, market, venue)
        </LegendRow>,
      );
    }
    if (flags.upcomingPlaces) {
      rows.push(
        <LegendRow
          key="upcoming"
          swatch={<PlaceGlyph colors={colors} upcoming />}
        >
          Opening soon
        </LegendRow>,
      );
    }
    if (flags.serviceAreas) {
      rows.push(
        <LegendRow
          key="areas"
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
        </LegendRow>,
      );
    }
    if (flags.selected) {
      rows.push(
        <LegendRow
          key="selected"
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
        </LegendRow>,
      );
    }
    if (flags.connections) {
      rows.push(
        <LegendRow
          key="connections"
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
          Connection (thicker means more in common)
        </LegendRow>,
        <LegendRow
          key="complement"
          swatch={<ArcGlyph color={colors.accentActive} width={2.5} />}
        >
          Can help each other (offer ↔ need)
        </LegendRow>,
      );
    }
    if (flags.recorded) {
      rows.push(
        <LegendRow
          key="recorded"
          swatch={<ArcGlyph color={colors.accent} width={3.5} />}
        >
          Confirmed connection
        </LegendRow>,
      );
    }
    if (flags.clusters) {
      rows.push(
        <LegendRow
          key="clusters"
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
          Group of artisans. Select it to zoom in.
        </LegendRow>,
      );
    }
    if (flags.sharedPins) {
      rows.push(
        <LegendRow
          key="shared"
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
        </LegendRow>,
      );
    }
  }

  if (flags.userLocation) {
    rows.push(
      <LegendRow
        key="you"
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
      </LegendRow>,
    );
  }

  return (
    <div className={cn("flex flex-col gap-2 text-sm", className)}>
      {coverage && (
        <div className="flex flex-col gap-1">
          <p className="leading-snug">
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
          <span className="text-muted-foreground flex justify-between text-xs">
            <span>Fewer</span>
            <span>More</span>
          </span>
        </div>
      )}
      {rows.length > 0 ? (
        <ul className="space-y-1.5">{rows}</ul>
      ) : (
        !coverage && (
          <p className="text-muted-foreground">
            Nothing on the map in this view. Zoom out or select Show all.
          </p>
        )
      )}
    </div>
  );
}

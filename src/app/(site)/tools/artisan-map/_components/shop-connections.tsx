"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import type { PlaceLink, RelatedPeer, Strength } from "../_lib/related";
import type { MapShop } from "../_lib/types";
import type { MapPlacePin } from "~/lib/constants/shop-connections";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";

import { connectionLabel, describeReasons } from "../_lib/related";
import { SectorDot } from "./sector-chips";

/** Peers shown before "Show all". */
const INITIAL_LIMIT = 5;

const STRENGTH_LEVELS: readonly Strength[] = [1, 2, 3, 4];

function StrengthMeter({ strength }: { strength: Strength }) {
  return (
    <>
      <span aria-hidden className="flex shrink-0 items-center gap-0.5">
        {STRENGTH_LEVELS.map((level) => (
          <span
            key={level}
            className={cn(
              "size-1.5 rounded-[1px]",
              level <= strength ? "bg-primary" : "bg-muted-foreground/25",
            )}
          />
        ))}
      </span>
      <span className="sr-only">{strength} of 4 in common</span>
    </>
  );
}

/** Set apart from inferred links: someone confirmed this one. */
function ConfirmedMarker() {
  return (
    <span
      title="Confirmed by Artisanal Futures, not inferred from their listings"
      className="text-muted-foreground shrink-0 rounded-sm border px-1 py-0.5 text-xs leading-none font-medium"
    >
      Confirmed
    </span>
  );
}

/** The place marker in miniature: solid, or dashed while not open yet. */
export function PlaceDot({ upcoming }: { upcoming: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-[2px]",
        upcoming
          ? "border-foreground/80 border-[1.5px] border-dashed"
          : "bg-foreground",
      )}
    />
  );
}

/** Confirmed ties and their notes first, then what the two share. */
export function ReasonLines({ peer }: { peer: RelatedPeer }) {
  const { recorded, notes, offers, needs, shared } = describeReasons(
    peer.reasons,
  );
  const lines = [
    offers.length > 0 && `Offers: ${offers.join(", ")}`,
    needs.length > 0 && `Looking for: ${needs.join(", ")}`,
    shared.length > 0 && `Both: ${shared.join(", ")}`,
  ].filter((line): line is string => !!line);
  return (
    <>
      {recorded.length > 0 && (
        <span className="text-foreground block text-xs font-medium">
          {recorded.join(" · ")}
        </span>
      )}
      {notes.map((note) => (
        <span
          key={note}
          className="text-muted-foreground line-clamp-2 block text-xs"
        >
          {note}
        </span>
      ))}
      {lines.map((line) => (
        <span
          key={line}
          className="text-muted-foreground line-clamp-2 block text-xs"
        >
          {line}
        </span>
      ))}
    </>
  );
}

/** One row in a connections list: selects the shop or place it names. */
export function ConnectionRow({
  marker,
  title,
  aside,
  children,
  onSelect,
  onHover,
}: {
  marker: ReactNode;
  title: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
  onSelect: () => void;
  onHover?: (on: boolean) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        // Hover is a mouse thing: a tap must never leave a row "hovered".
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") onHover?.(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") onHover?.(false);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) onHover?.(true);
        }}
        onBlur={() => onHover?.(false)}
        className="hover:bg-accent hover:[&_.text-muted-foreground]:text-foreground/80 focus-visible:outline-foreground flex w-full items-start gap-2 rounded-md px-1.5 py-1.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:min-h-11"
      >
        <span className="mt-1.5 flex">{marker}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium wrap-break-word">{title}</span>
          {children}
        </span>
        {aside && <span className="mt-1.5 flex">{aside}</span>}
      </button>
    </li>
  );
}

/** A shop's recorded place, with the place it names. */
export type ShopPlaceRow = PlaceLink & { place: MapPlacePin };

export type ShopConnectionsProps = {
  peers: RelatedPeer[];
  /** Peers hidden by the current filters. */
  hidden: number;
  shopsById: Map<string, MapShop>;
  onSelectShop: (id: string) => void;
  onHoverShop?: (id: string | null) => void;
  /** Places this shop is recorded at: "Sold at", "Runs". */
  places?: ShopPlaceRow[];
  onSelectPlace?: (id: string) => void;
  onHoverPlace?: (id: string | null) => void;
  /** The confirmed ties failed to load; only shared-interest links show. */
  recordedUnavailable?: boolean;
  onRetryRecorded?: () => void;
};

/** Inline note for when confirmed ties couldn't load. */
export function RecordedUnavailableNote({
  onRetry,
  className,
}: {
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-muted/50 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-3 py-2 text-xs",
        className,
      )}
    >
      <p className="text-foreground/80">
        Confirmed ties couldn&apos;t load. Shared-interest links still show.
      </p>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 pointer-coarse:h-11"
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </div>
  );
}

/** Other shops this one could work with, recorded ties then strongest first. */
export function ShopConnections({
  peers,
  hidden,
  shopsById,
  onSelectShop,
  onHoverShop,
  places = [],
  onSelectPlace,
  onHoverPlace,
  recordedUnavailable = false,
  onRetryRecorded,
}: ShopConnectionsProps) {
  const [expanded, setExpanded] = useState(false);
  const rows = peers.filter((peer) => shopsById.has(peer.id));
  const placeRows = onSelectPlace ? places : [];
  if (
    rows.length === 0 &&
    hidden === 0 &&
    placeRows.length === 0 &&
    !recordedUnavailable
  ) {
    return null;
  }

  const shown = expanded ? rows : rows.slice(0, INITIAL_LIMIT);
  const anyRecorded = rows.some((peer) => peer.recorded);

  return (
    <>
      {recordedUnavailable && (
        <RecordedUnavailableNote onRetry={onRetryRecorded} />
      )}
      {placeRows.length > 0 && (
        <section aria-label="Places" className="flex flex-col gap-1.5">
          <h4 className="text-sm font-semibold">Places</h4>
          <ul className="flex flex-col">
            {placeRows.map((row) => (
              <ConnectionRow
                key={`${row.place.id}|${row.kind}`}
                marker={<PlaceDot upcoming={row.place.upcoming} />}
                title={
                  <>
                    <span className="text-muted-foreground font-normal">
                      {connectionLabel(row.kind, row.direction)} ·{" "}
                    </span>
                    {row.place.name}
                  </>
                }
                onSelect={() => onSelectPlace?.(row.place.id)}
                onHover={(on) => onHoverPlace?.(on ? row.place.id : null)}
              >
                {row.place.upcoming && (
                  <span className="text-muted-foreground mt-0.5 w-fit rounded-sm border border-dashed px-1 py-0.5 text-xs leading-none font-medium">
                    Opening soon
                  </span>
                )}
                {row.note && (
                  <span className="text-muted-foreground line-clamp-2 block text-xs">
                    {row.note}
                  </span>
                )}
              </ConnectionRow>
            ))}
          </ul>
        </section>
      )}
      {(rows.length > 0 || hidden > 0) && (
        <section
          aria-label="Connected artisans"
          className="flex flex-col gap-1.5"
        >
          <div>
            <h4 className="text-sm font-semibold">Connected artisans</h4>
            <p className="text-muted-foreground text-xs">
              {anyRecorded
                ? "Known ties first, then what they offer, need, or make"
                : "Shares what they offer, need, or make"}
            </p>
          </div>
          {shown.length > 0 && (
            <ul className="flex flex-col">
              {shown.map((peer) => {
                const peerShop = shopsById.get(peer.id)!;
                return (
                  <ConnectionRow
                    key={peer.id}
                    marker={<SectorDot sector={peerShop.sector} />}
                    title={peerShop.name}
                    aside={
                      peer.recorded ? (
                        <ConfirmedMarker />
                      ) : (
                        <StrengthMeter strength={peer.strength} />
                      )
                    }
                    onSelect={() => onSelectShop(peer.id)}
                    onHover={(on) => onHoverShop?.(on ? peer.id : null)}
                  >
                    <ReasonLines peer={peer} />
                  </ConnectionRow>
                );
              })}
            </ul>
          )}
          {!expanded && rows.length > INITIAL_LIMIT && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start pointer-coarse:h-11"
              onClick={() => setExpanded(true)}
            >
              Show all {rows.length}
            </Button>
          )}
          {hidden > 0 && (
            <p className="text-muted-foreground text-xs">
              {hidden} more hidden by filters
            </p>
          )}
        </section>
      )}
    </>
  );
}

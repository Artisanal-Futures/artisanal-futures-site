"use client";

import { ExternalLink, Link2, MapPin, X } from "lucide-react";
import { toast } from "sonner";

import type { RelatedPeer } from "../_lib/related";
import type { MapShop } from "../_lib/types";
import type { MapPlacePin } from "~/lib/constants/shop-connections";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { OutboundLink } from "~/components/outbound-link";

import { SectorDot } from "./sector-chips";
import { ConnectionRow, PlaceDot, ReasonLines } from "./shop-connections";
import { normalizeWebsite } from "./shop-map-card";

type PlaceMapCardProps = {
  place: MapPlacePin;
  /** The place's recorded shops that pass the filters (see `placePeers`). */
  peers: RelatedPeer[];
  /** Connected shops hidden by the current filters. */
  hidden: number;
  shopsById: Map<string, MapShop>;
  onSelectShop: (id: string) => void;
  onHoverShop?: (id: string | null) => void;
  onClose?: () => void;
  /** "docked" is a floating card over the map; "sheet" sits in a bottom sheet that supplies the chrome. */
  variant?: "docked" | "sheet";
  /** Adds "No map location listed" near the address. */
  notOnMapNote?: boolean;
  className?: string;
};

/** A co-op, market or venue on the map, and the artisans tied to it. */
export function PlaceMapCard({
  place,
  peers,
  hidden,
  shopsById,
  onSelectShop,
  onHoverShop,
  onClose,
  variant = "docked",
  notOnMapNote = false,
  className,
}: PlaceMapCardProps) {
  const website = normalizeWebsite(place.website);
  const rows = peers.filter((peer) => shopsById.has(peer.id));

  const copyLink = async () => {
    const url = `${window.location.origin}/tools/artisan-map?place=${encodeURIComponent(place.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <article
      aria-label={place.name}
      className={cn(
        "bg-card text-card-foreground relative flex w-full flex-col gap-3 p-4 text-left",
        variant === "docked" && "rounded-xl border shadow-lg",
        className,
      )}
    >
      <header className={cn("flex min-w-0 flex-col gap-1", onClose && "pr-8")}>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <PlaceDot upcoming={place.upcoming} />
          Place
        </p>
        <h3 className="line-clamp-2 text-base leading-snug font-semibold text-balance">
          {place.name}
        </h3>
        {place.upcoming && (
          <Badge variant="outline" className="self-start border-dashed">
            Opening soon
          </Badge>
        )}
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Close"
            onClick={onClose}
            className="text-muted-foreground absolute top-1 right-1 size-9 pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
      </header>

      {place.description && (
        <p className="text-muted-foreground line-clamp-4 text-sm">
          {place.description}
        </p>
      )}

      {(place.streetAddress ?? place.locality) && (
        <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            {place.streetAddress && (
              <span className="block truncate">{place.streetAddress}</span>
            )}
            {place.locality && (
              <span className="block truncate">{place.locality}</span>
            )}
          </span>
        </p>
      )}

      {notOnMapNote && (
        <p className="text-muted-foreground text-sm">No map location listed</p>
      )}

      <div className="flex items-center gap-2">
        {website && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="flex-1 pointer-coarse:h-11"
          >
            <OutboundLink href={website} track={null}>
              Website
              <ExternalLink aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </OutboundLink>
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Copy link to ${place.name} on the map`}
          title="Copy link"
          onClick={() => void copyLink()}
          className={cn("pointer-coarse:size-11", !website && "ml-auto")}
        >
          <Link2 aria-hidden />
        </Button>
      </div>

      {(rows.length > 0 || hidden > 0) && (
        <section
          aria-label="Connected artisans"
          className="flex flex-col gap-1.5"
        >
          <h4 className="text-sm font-semibold">Connected artisans</h4>
          {rows.length > 0 && (
            <ul className="flex flex-col">
              {rows.map((peer) => {
                const shop = shopsById.get(peer.id)!;
                return (
                  <ConnectionRow
                    key={peer.id}
                    marker={<SectorDot sector={shop.sector} />}
                    title={shop.name}
                    onSelect={() => onSelectShop(peer.id)}
                    onHover={(on) => onHoverShop?.(on ? peer.id : null)}
                  >
                    <ReasonLines peer={peer} />
                  </ConnectionRow>
                );
              })}
            </ul>
          )}
          {hidden > 0 && (
            <p className="text-muted-foreground text-xs">
              {hidden} more hidden by filters
            </p>
          )}
        </section>
      )}
    </article>
  );
}

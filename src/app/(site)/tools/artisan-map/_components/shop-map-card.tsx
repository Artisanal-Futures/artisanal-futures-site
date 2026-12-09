"use client";

import type { LucideIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Handshake,
  Link2,
  Mail,
  MapPin,
  Package,
  Phone,
  Store,
  X,
} from "lucide-react";
import { toast } from "sonner";

import type { MapShop } from "../_lib/types";
import type { OpenMatchedItem } from "./matched-items";
import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import type { LatLng } from "~/lib/geo/distance";
import type { MapShopMatch } from "~/lib/search/map-listing-types";
import { shopPath } from "~/lib/seo/paths";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { OutboundLink } from "~/components/outbound-link";

import { formatShipsTo } from "../_lib/reach";
import { MatchedItems } from "./matched-items";
import { SectorBadge } from "./sector-chips";
import { ServiceAreaSummary } from "./service-area-summary";
import { ShopAvatar } from "./shop-avatar";

/** Prefix bare domains with https://; drop anything that isn't http(s). */
export function normalizeWebsite(raw: string | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  // Refuse other schemes (javascript:, data:, ...); bare `host:port` is fine.
  if (/^(javascript|data|vbscript|file):/i.test(value)) return null;
  return `https://${value}`;
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed;
}

/** Tags shown per side of a collaboration listing before "+N". */
const COLLAB_TAG_LIMIT = 3;

/** Toggles for the card's clickable chips; the explorer owns the state. */
export type ShopMapCardChipFilters = {
  attributes: readonly string[];
  onToggleAttribute: (tag: string) => void;
  offers: readonly CollaborationTag[];
  onToggleOffer: (tag: CollaborationTag) => void;
  needs: readonly CollaborationTag[];
  onToggleNeed: (tag: CollaborationTag) => void;
};

const chipFocus =
  "focus-visible:outline-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:px-3";

/** "Can offer" / "Looking for" tags, capped, with the rest as "+N". */
function CollabTags({
  label,
  tags,
  active,
  onToggle,
  hint,
}: {
  label: string;
  tags: CollaborationTag[];
  /** Set with `onToggle` to make the tags filter buttons. */
  active?: readonly CollaborationTag[];
  onToggle?: (tag: CollaborationTag) => void;
  hint?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (tags.length === 0) return null;
  const interactive = !!onToggle;
  const shown = expanded ? tags : tags.slice(0, COLLAB_TAG_LIMIT);
  const more = tags.length - shown.length;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <ul className="flex flex-wrap gap-1" aria-label={label}>
        {shown.map((tag) => {
          const isActive = active?.includes(tag) ?? false;
          const className = "rounded-full px-2 py-0 text-xs font-normal";
          return (
            <li key={tag}>
              {interactive ? (
                <Badge
                  asChild
                  variant={isActive ? "default" : "outline"}
                  className={cn(className, chipFocus)}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    title={`${hint ?? "Show artisans with"} ${tag}`}
                    onClick={() => onToggle(tag)}
                  >
                    {tag}
                  </button>
                </Badge>
              ) : (
                <Badge variant="outline" className={className}>
                  {tag}
                </Badge>
              )}
            </li>
          );
        })}
        {more > 0 && (
          <li>
            {interactive ? (
              <Badge
                asChild
                variant="outline"
                className={cn(
                  "text-muted-foreground rounded-full px-2 py-0 text-xs font-normal",
                  chipFocus,
                )}
              >
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setExpanded(true)}
                >
                  +{more} more
                </button>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-muted-foreground rounded-full px-2 py-0 text-xs font-normal"
              >
                +{more} more
              </Badge>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}

function AttributeChip({
  tag,
  active,
  onToggle,
}: {
  tag: string;
  active: boolean;
  onToggle: (tag: string) => void;
}) {
  return (
    <Badge
      asChild
      variant={active ? "default" : "secondary"}
      className={chipFocus}
    >
      <button
        type="button"
        aria-pressed={active}
        title={`Show artisans that are ${tag}`}
        onClick={() => onToggle(tag)}
      >
        {tag}
      </button>
    </Badge>
  );
}

/**
 * How a customer gets the shop's work, beyond visiting its address. The
 * service radius gets its own fuller line (`ServiceAreaSummary`).
 */
function reachLines(reach: MapShop["reach"]) {
  const lines: { icon: LucideIcon; text: string }[] = [];
  const shipsTo = formatShipsTo(reach.shipsTo);
  if (shipsTo) lines.push({ icon: Package, text: shipsTo });
  if (reach.sellsOnline) lines.push({ icon: Globe, text: "Sells online" });
  return lines;
}

function phoneHref(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  return digits.replace(/\+/g, "").length > 0 ? `tel:${digits}` : null;
}

/** Cycles through the shops that share one map pin. `index` is zero-based. */
export type ShopMapCardPager = {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
};

type ShopMapCardProps = {
  shop: MapShop;
  onClose?: () => void;
  /** Set when other shops share this pin; adds a "1 of N" strip at the bottom. */
  pager?: ShopMapCardPager;
  /** What this shop matched in the current search. */
  match?: MapShopMatch;
  /** The category being browsed, when there is no text search. */
  browseCategory?: string | null;
  onOpenItem?: OpenMatchedItem;
  /** Makes attribute and collaboration chips filter toggles. */
  chipFilters?: ShopMapCardChipFilters;
  /** Rendered after the collaboration section, before contact links. */
  connections?: ReactNode;
  /** "docked" is a floating card over the map; "sheet" sits in a bottom sheet that supplies the chrome. */
  variant?: "docked" | "sheet";
  /** Adds "No map location listed" near the address. */
  notOnMapNote?: boolean;
  /** The viewer's position from "Near me"; adds whether they're in the service area. */
  userLocation?: LatLng | null;
  className?: string;
};

export function ShopMapCard({
  shop,
  onClose,
  pager,
  match,
  browseCategory = null,
  onOpenItem,
  chipFilters,
  connections,
  variant = "docked",
  notOnMapNote = false,
  userLocation = null,
  className,
}: ShopMapCardProps) {
  const website = normalizeWebsite(shop.website);
  const email = blankToNull(shop.email);
  const phone = blankToNull(shop.phone);
  const telHref = phone ? phoneHref(phone) : null;
  const reach = reachLines(shop.reach);
  const radius = shop.reach.serviceRadiusMiles;
  const showOwner =
    !!shop.ownerName &&
    shop.ownerName.trim().toLowerCase() !== shop.name.trim().toLowerCase();

  const copyLink = async () => {
    const url = `${window.location.origin}/tools/artisan-map?shop=${encodeURIComponent(shop.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  const handlePagerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!pager) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      pager.onPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      pager.onNext();
    }
  };

  return (
    <article
      aria-label={shop.name}
      className={cn(
        "bg-card text-card-foreground relative flex w-full flex-col gap-3 p-4 text-left",
        variant === "docked" && "rounded-xl border shadow-lg",
        className,
      )}
    >
      <header className="flex items-center gap-3">
        <ShopAvatar shop={shop} size={56} />
        <div className={cn("flex min-w-0 flex-1 flex-col", onClose && "pr-8")}>
          <h3 className="line-clamp-2 text-base leading-snug font-semibold text-balance">
            {shop.name}
          </h3>
          {showOwner && (
            <p className="text-muted-foreground truncate text-sm">
              {shop.ownerName}
            </p>
          )}
        </div>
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

      <SectorBadge sector={shop.sector} />

      {shop.about && (
        <p className="text-muted-foreground line-clamp-3 text-sm">
          {shop.about}
        </p>
      )}

      {shop.precision === "exact" && shop.streetAddress ? (
        // Storefronts are public places, pinned at their street address.
        <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate">{shop.streetAddress}</span>
            {shop.locality && (
              <span className="block truncate">{shop.locality}</span>
            )}
          </span>
        </p>
      ) : (
        shop.locality && (
          <p
            className="text-muted-foreground flex items-center gap-1.5 text-sm"
            title="The pin marks the general area, never a home address."
          >
            <MapPin className="size-4 shrink-0" aria-hidden />
            <span className="truncate">
              <span>
                {shop.onlineOnly ? "Based near" : "Approximate area"} ·{" "}
              </span>
              <span className="text-foreground">{shop.locality}</span>
            </span>
          </p>
        )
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
            <OutboundLink
              href={website}
              track={{
                shopId: shop.id,
                target: "WEBSITE",
                source: "ARTISAN_MAP",
              }}
            >
              Website
              <ExternalLink aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </OutboundLink>
          </Button>
        )}
        <Button asChild size="sm" className="flex-1 pointer-coarse:h-11">
          <Link href={shopPath(shop)}>View profile</Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={`Copy link to ${shop.name} on the map`}
          title="Copy link"
          onClick={() => void copyLink()}
        >
          <Link2 aria-hidden />
        </Button>
      </div>

      {(radius !== null || reach.length > 0) && (
        <ul
          aria-label="How to get their work"
          className="text-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm"
        >
          {radius !== null && (
            <li className="flex basis-full items-start gap-1.5">
              <Car
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                aria-hidden
              />
              <ServiceAreaSummary
                shop={shop}
                radiusMiles={radius}
                userLocation={userLocation}
              />
            </li>
          )}
          {reach.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-1.5">
              <Icon
                className="text-muted-foreground size-4 shrink-0"
                aria-hidden
              />
              {text}
            </li>
          ))}
        </ul>
      )}

      {shop.attributeTags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Attributes">
          {shop.attributeTags.map((tag) => (
            <li key={tag}>
              {chipFilters ? (
                <AttributeChip
                  tag={tag}
                  active={chipFilters.attributes.includes(tag)}
                  onToggle={chipFilters.onToggleAttribute}
                />
              ) : (
                <Badge variant="secondary">{tag}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}

      {match && onOpenItem && (
        <MatchedItems
          shop={shop}
          match={match}
          browseCategory={browseCategory}
          onOpenItem={onOpenItem}
        />
      )}

      {shop.collab && (
        <section
          aria-label="Open to collaborate"
          className="flex flex-col gap-2 rounded-lg border border-dashed p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary" className="gap-1">
              <Handshake aria-hidden />
              Open to collaborate
            </Badge>
            <Link
              href={`${shopPath(shop)}#collaborate`}
              className="text-muted-foreground hover:text-foreground focus-visible:outline-foreground inline-flex shrink-0 items-center rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
            >
              Details
              <span className="sr-only">
                {" "}
                about collaborating with {shop.name}
              </span>
            </Link>
          </div>
          <CollabTags
            label="Can offer"
            tags={shop.collab.offerTags}
            active={chipFilters?.offers}
            onToggle={chipFilters?.onToggleOffer}
            hint="Show artisans that can offer"
          />
          <CollabTags
            label="Looking for"
            tags={shop.collab.needTags}
            active={chipFilters?.needs}
            onToggle={chipFilters?.onToggleNeed}
            hint="Show artisans looking for"
          />
        </section>
      )}

      {connections}

      {(email ?? phone) && (
        <div className="flex flex-col gap-1.5 text-sm">
          {email && (
            <a
              href={`mailto:${email}`}
              className="text-foreground hover:text-primary focus-visible:outline-foreground flex min-w-0 items-center gap-1.5 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
            >
              <Mail
                className="text-muted-foreground size-4 shrink-0"
                aria-hidden
              />
              <span className="truncate">{email}</span>
            </a>
          )}
          {phone &&
            (telHref ? (
              <a
                href={telHref}
                className="text-foreground hover:text-primary focus-visible:outline-foreground flex min-w-0 items-center gap-1.5 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
              >
                <Phone
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden
                />
                <span className="truncate">{phone}</span>
              </a>
            ) : (
              <span className="flex min-w-0 items-center gap-1.5">
                <Phone
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden
                />
                <span className="truncate">{phone}</span>
              </span>
            ))}
        </div>
      )}

      {pager && (
        // Footer, not header: the popup sits above the pin and the mobile
        // sheet at the screen bottom, so the card's bottom edge stays put
        // while its height changes from shop to shop and the arrows don't
        // move under the pointer. Negative margins bleed it to the card edge.
        <div
          role="group"
          aria-label="Shops at this location"
          onKeyDown={handlePagerKeyDown}
          className="bg-card sticky -bottom-4 -mx-4 -mb-4 flex items-center gap-1 border-t py-1.5 pr-2 pl-4"
        >
          <p className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1.5 text-xs">
            <Store className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {pager.total} shops at this location
            </span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="pointer-coarse:size-11"
            aria-label="Previous shop at this location"
            onClick={pager.onPrev}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span
            aria-live="polite"
            className="text-muted-foreground text-xs tabular-nums"
          >
            {pager.index + 1} of {pager.total}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="pointer-coarse:size-11"
            aria-label="Next shop at this location"
            onClick={pager.onNext}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </article>
  );
}

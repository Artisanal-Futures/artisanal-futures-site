"use client";

import type { ReactNode, Ref } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Globe, Package, X } from "lucide-react";

import type { MapShop } from "../_lib/types";
import { findSector } from "~/lib/constants/shop-sectors";
import { shopPath } from "~/lib/seo/paths";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { toggleVariants } from "~/components/ui/toggle";
import { OutboundLink } from "~/components/outbound-link";

import { formatShipsTo } from "../_lib/reach";
import { useMapSectors } from "./map-sectors-context";
import { MAP_PANEL_CLASS } from "./map-view-control";
import { SectorDot } from "./sector-chips";
import { ShopAvatar } from "./shop-avatar";
import { normalizeWebsite } from "./shop-map-card";

/** The panel (the toggle's `aria-controls`), its heading and its back button. */
export const ONLINE_PANEL_ID = "map-online-shops";
export const ONLINE_HEADING_ID = "map-online-shops-heading";
export const ONLINE_BACK_ID = "map-online-shops-back";

/** Width of the panel docked over the map's left side. */
export const ONLINE_PANEL_WIDTH = 340;

/** The row of `shopId` in the open panel, for moving focus back to it. */
export function findOnlineRow(shopId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `#${ONLINE_PANEL_ID} [data-online-row="${CSS.escape(shopId)}"]`,
  );
}

// ---------------------------------------------------------------------------
// Toggle
// ---------------------------------------------------------------------------

/**
 * The ring that shows where the panel went after it closes. Remounts (and so
 * plays once) whenever `flash` changes to a new non-zero id.
 */
function ToggleRing({ flash }: { flash: number }) {
  return flash ? (
    <span key={flash} aria-hidden className="artisan-map-toggle-ring" />
  ) : null;
}

type OnlineShopsToggleProps = {
  ref?: Ref<HTMLButtonElement>;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  /** Non-zero: play the one-time ring; a new value plays it again. */
  flash: number;
  className?: string;
};

/**
 * "Online shops (N)" beside the view switch (tablet and up), in the same
 * framed surface, pressed while the panel is open.
 */
export function OnlineShopsToggle({
  ref,
  count,
  expanded,
  onToggle,
  flash,
  className,
}: OnlineShopsToggleProps) {
  return (
    <div className={cn(MAP_PANEL_CLASS, "relative flex p-1", className)}>
      <button
        ref={ref}
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? ONLINE_PANEL_ID : undefined}
        onClick={onToggle}
        className={cn(
          toggleVariants({ variant: "outline", size: "sm" }),
          "bg-background aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-primary-foreground aria-expanded:hover:bg-primary/90 aria-expanded:hover:text-primary-foreground h-8 cursor-pointer px-2.5 text-xs sm:text-sm pointer-coarse:h-11 pointer-coarse:px-3",
        )}
      >
        <Globe aria-hidden />
        Online shops ({count})
      </button>
      <ToggleRing flash={flash} />
    </div>
  );
}

/** The phone's "Online shops (N)", beside "List (N)" in the thumb zone. */
export function OnlineShopsPhoneToggle({
  ref,
  count,
  expanded,
  onToggle,
  flash,
  className,
}: OnlineShopsToggleProps) {
  return (
    <Button
      ref={ref}
      type="button"
      variant="secondary"
      aria-expanded={expanded}
      aria-controls={expanded ? ONLINE_PANEL_ID : undefined}
      onClick={onToggle}
      className={cn("relative h-11 rounded-full border shadow-md", className)}
    >
      <Globe aria-hidden />
      Online shops ({count})
      <ToggleRing flash={flash} />
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

/** "Ships across the US · Sells online", or just one of them. */
function howTheySell(reach: MapShop["reach"]) {
  const shipsTo = formatShipsTo(reach.shipsTo);
  const parts = [shipsTo, reach.sellsOnline ? "Sells online" : null].filter(
    (part): part is string => part !== null,
  );
  return {
    icon: shipsTo ? Package : Globe,
    text: parts.length > 0 ? parts.join(" · ") : "Sells online",
  };
}

function OnlineShopRow({
  shop,
  selected,
  onSelect,
  onHover,
}: {
  shop: MapShop;
  selected: boolean;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const sector = findSector(useMapSectors(), shop.sector);
  const website = normalizeWebsite(shop.website);
  const sell = howTheySell(shop.reach);
  const SellIcon = sell.icon;
  const showOwner =
    !!shop.ownerName &&
    shop.ownerName.trim().toLowerCase() !== shop.name.trim().toLowerCase();

  return (
    <li
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onHover(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") onHover(false);
      }}
      className={cn(
        "flex flex-col gap-2 rounded-lg p-2 transition-colors",
        selected
          ? "bg-accent ring-foreground/40 [&_.text-muted-foreground]:text-foreground/80 ring-1"
          : "hover:bg-accent/60 hover:[&_.text-muted-foreground]:text-foreground/80",
      )}
    >
      <button
        type="button"
        data-online-row={shop.id}
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className="group focus-visible:outline-foreground flex w-full cursor-pointer items-center gap-3 rounded-md p-0.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ShopAvatar shop={shop} size={48} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 text-sm leading-snug font-semibold text-balance group-hover:underline group-hover:underline-offset-2">
            {shop.name}
          </span>
          {showOwner && (
            <span className="text-muted-foreground truncate text-xs">
              {shop.ownerName}
            </span>
          )}
          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
            <span className="grid size-3 shrink-0 place-items-center">
              <SectorDot sector={shop.sector} />
            </span>
            <span className="truncate">{sector.name}</span>
          </span>
          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
            <SellIcon className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{sell.text}</span>
          </span>
        </span>
      </button>

      {shop.about && (
        <p className="text-muted-foreground line-clamp-2 px-0.5 text-sm">
          {shop.about}
        </p>
      )}

      <div className="flex gap-2 px-0.5">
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
              Visit website
              <span className="sr-only">
                {" "}
                of {shop.name} (opens in a new tab)
              </span>
              <ExternalLink aria-hidden />
            </OutboundLink>
          </Button>
        )}
        <Button
          asChild
          variant="secondary"
          size="sm"
          className="flex-1 pointer-coarse:h-11"
        >
          <Link href={shopPath(shop)}>
            View profile
            <span className="sr-only"> of {shop.name}</span>
          </Link>
        </Button>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

type OnlineShopsPanelProps = {
  /** "docked" floats over the map; "sheet" sits in the phone's bottom sheet. */
  variant: "docked" | "sheet";
  /** Online-only shops under every filter but "How to shop", by name. */
  shops: MapShop[];
  selectedShopId: string | null;
  onSelectShop: (id: string) => void;
  onHoverShop: (id: string | null) => void;
  onClose: () => void;
  hasFilters: boolean;
  onClearFilters: () => void;
  /**
   * The selection's card, shown in place of the list where there's no room
   * for both (phones, and windows too narrow for two docked panels).
   */
  card?: ReactNode;
  /** "Back to online shops": closes `card`. */
  onBack: () => void;
  className?: string;
};

/**
 * "Online shops": businesses with no storefront or service area, which sell
 * online or ship. Their pins only mark a home area (or they have none), so
 * this lists them properly. Not a modal: the map stays usable beside it.
 */
export function OnlineShopsPanel({
  variant,
  shops,
  selectedShopId,
  onSelectShop,
  onHoverShop,
  onClose,
  hasFilters,
  onClearFilters,
  card,
  onBack,
  className,
}: OnlineShopsPanelProps) {
  const docked = variant === "docked";

  return (
    <div
      id={ONLINE_PANEL_ID}
      // The sheet is already a region with this name.
      role={docked ? "region" : undefined}
      aria-labelledby={docked ? ONLINE_HEADING_ID : undefined}
      className={cn(
        "text-card-foreground flex min-h-0 flex-col",
        docked && "bg-card rounded-xl border shadow-lg",
        className,
      )}
    >
      {card ? (
        <>
          <h2 id={ONLINE_HEADING_ID} tabIndex={-1} className="sr-only">
            Online shops
          </h2>
          <div className="shrink-0 border-b p-2">
            <Button
              id={ONLINE_BACK_ID}
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="pointer-coarse:h-11"
            >
              <ArrowLeft aria-hidden />
              Back to online shops
            </Button>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            {card}
          </div>
        </>
      ) : (
        <>
          <header className="flex shrink-0 items-start gap-2 border-b py-3 pr-2 pl-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
              <h2
                id={ONLINE_HEADING_ID}
                tabIndex={-1}
                className="text-base leading-tight font-semibold"
              >
                Online shops
              </h2>
              <p className="text-muted-foreground text-sm text-pretty">
                Businesses you can buy from online or that ship to you.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close online shops"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground shrink-0 pointer-coarse:size-11"
            >
              <X aria-hidden />
            </Button>
          </header>

          <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
            {shops.length > 0 ? (
              <ul aria-label="Online shops" className="flex flex-col gap-1">
                {shops.map((shop) => (
                  <OnlineShopRow
                    key={shop.id}
                    shop={shop}
                    selected={shop.id === selectedShopId}
                    onSelect={() => onSelectShop(shop.id)}
                    onHover={(hovered) => onHoverShop(hovered ? shop.id : null)}
                  />
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-start gap-3 px-2 py-6">
                <p className="text-sm font-medium">
                  {hasFilters
                    ? "No online shops match these filters"
                    : "No online shops are listed yet"}
                </p>
                {hasFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onClearFilters}
                    className="pointer-coarse:h-11"
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { useId, useState } from "react";
import { ChevronDown, ExternalLink, Globe, Package } from "lucide-react";

import type { MapShop } from "../_lib/types";
import { findSector } from "~/lib/constants/shop-sectors";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "~/components/ui/drawer";
import { OutboundLink } from "~/components/outbound-link";

import { formatShipsTo } from "../_lib/reach";
import { useMapSectors } from "./map-sectors-context";
import { SectorDot } from "./sector-chips";
import { ShopAvatar } from "./shop-avatar";
import { normalizeWebsite } from "./shop-map-card";

type OnlineOnlyPanelProps = {
  /** Online-only shops among the current results; at least one. */
  shops: MapShop[];
  isDesktop: boolean;
  selectedShopId: string | null;
  onSelectShop: (id: string) => void;
  /** "See where they ship": opens the ships-to map on this shop. */
  onShowShipping: (id: string) => void;
  className?: string;
};

const DESCRIPTION =
  "No place to visit: these artisans ship or sell online, so they aren't on the map.";

const countLabel = (count: number) =>
  `${count} ${count === 1 ? "ships" : "ship"} online`;

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

function OnlineShopCard({
  shop,
  selected,
  onSelect,
  onShowShipping,
}: {
  shop: MapShop;
  selected: boolean;
  onSelect: () => void;
  onShowShipping: () => void;
}) {
  const sector = findSector(useMapSectors(), shop.sector);
  const shipsTo = formatShipsTo(shop.reach.shipsTo);
  const website = normalizeWebsite(shop.website);

  return (
    <li
      className={cn(
        "flex gap-2.5 rounded-md p-2 transition-colors",
        selected ? "bg-accent ring-ring/40 ring-1" : "hover:bg-accent/60",
      )}
    >
      <ShopAvatar shop={shop} size={36} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <button
          type="button"
          aria-current={selected ? "true" : undefined}
          onClick={onSelect}
          className="focus-visible:ring-ring/50 truncate rounded-sm text-left text-sm leading-tight font-medium outline-none hover:underline focus-visible:ring-[3px]"
        >
          {shop.name}
        </button>
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <SectorDot sector={shop.sector} />
          <span className="truncate">
            {[sector.shortName, shop.locality].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex flex-wrap gap-1">
          {shipsTo && (
            <span className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
              <Package className="size-3" aria-hidden />
              {shipsTo}
            </span>
          )}
          {shop.reach.sellsOnline && (
            <span className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
              <Globe className="size-3" aria-hidden />
              Sells online
            </span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs">
          {website && (
            <OutboundLink
              href={website}
              track={{
                shopId: shop.id,
                target: "WEBSITE",
                source: "ARTISAN_MAP",
              }}
              className="text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-[3px]"
            >
              Website
              <ExternalLink className="size-3" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </OutboundLink>
          )}
          <button
            type="button"
            disabled={!shipsTo}
            title={
              shipsTo ? undefined : "This shop hasn't listed where it ships"
            }
            onClick={onShowShipping}
            className="text-primary focus-visible:ring-ring/50 disabled:text-muted-foreground rounded-sm font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] disabled:no-underline disabled:opacity-70"
          >
            See where they ship
          </button>
        </span>
      </div>
    </li>
  );
}

function OnlineShopList({
  shops,
  selectedShopId,
  onSelectShop,
  onShowShipping,
  className,
}: Omit<OnlineOnlyPanelProps, "isDesktop">) {
  return (
    <ul className={cn("flex flex-col gap-0.5", className)}>
      {shops.map((shop) => (
        <OnlineShopCard
          key={shop.id}
          shop={shop}
          selected={shop.id === selectedShopId}
          onSelect={() => onSelectShop(shop.id)}
          onShowShipping={() => onShowShipping(shop.id)}
        />
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/**
 * The "Side panel" view of online-only shops: a collapsible card over the
 * map's top-left on desktop, a "N ship online" pill opening a drawer on
 * mobile. Rendered only when the results include online-only shops.
 */
export function OnlineOnlyPanel({
  shops,
  isDesktop,
  selectedShopId,
  onSelectShop,
  onShowShipping,
  className,
}: OnlineOnlyPanelProps) {
  const listId = useId();
  const [open, setOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!isDesktop) {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDrawerOpen(true)}
          className={cn(
            "bg-card/95 h-8 rounded-full shadow-md backdrop-blur",
            className,
          )}
        >
          <Package aria-hidden />
          {countLabel(shops.length)}
        </Button>
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DrawerContent className="max-h-[80dvh]">
            <DrawerHeader className="pb-2">
              <DrawerTitle>Ships / online only</DrawerTitle>
              <DrawerDescription>{DESCRIPTION}</DrawerDescription>
            </DrawerHeader>
            <div
              data-vaul-no-drag
              className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
            >
              <OnlineShopList
                shops={shops}
                selectedShopId={selectedShopId}
                onSelectShop={(id) => {
                  setDrawerOpen(false);
                  onSelectShop(id);
                }}
                onShowShipping={(id) => {
                  setDrawerOpen(false);
                  onShowShipping(id);
                }}
              />
            </div>
          </DrawerContent>
        </Drawer>
      </>
    );
  }

  return (
    <section
      aria-label="Ships / online only"
      className={cn(
        "bg-card/95 text-card-foreground flex max-h-[55%] min-h-0 w-[300px] max-w-full flex-col rounded-lg border shadow-md backdrop-blur",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="hover:bg-secondary/60 focus-visible:ring-ring/50 flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-[3px]"
      >
        <Package className="text-muted-foreground size-4" aria-hidden />
        <span className="flex-1 text-sm font-semibold">
          Ships / online only
          <span className="text-muted-foreground ml-1.5 font-normal tabular-nums">
            {shops.length}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "text-muted-foreground size-4 transition-transform",
            !open && "-rotate-90",
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div id={listId} className="flex min-h-0 flex-col border-t">
          <p className="text-muted-foreground px-3 pt-2 pb-1 text-xs">
            {DESCRIPTION}
          </p>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-1 pb-1.5">
            <OnlineShopList
              shops={shops}
              selectedShopId={selectedShopId}
              onSelectShop={onSelectShop}
              onShowShipping={onShowShipping}
            />
          </div>
        </div>
      )}
    </section>
  );
}

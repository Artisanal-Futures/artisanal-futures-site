"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import {
  ChevronDown,
  Handshake,
  MapPin,
  MapPinOff,
  Navigation,
  Package,
  SearchIcon,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useDebouncedCallback } from "use-debounce";

import type { HowToShop } from "../_lib/reach";
import type { MapShop } from "../_lib/types";
import type { CategoryFilterProps } from "./category-filter";
import type { CollabFilterProps } from "./collab-filter";
import type { OpenMatchedItem } from "./matched-items";
import type { ListingSearch } from "./use-listing-search";
import { findSector } from "~/lib/constants/shop-sectors";
import { STORE_ATTRIBUTES } from "~/lib/constants/store-attributes";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { FuzzyNotice } from "~/app/(site)/(shops-goods-services)/_components/search-results-status";

import { formatDistance } from "../_lib/map-stats";
import { formatShipsTo, HOW_TO_SHOP } from "../_lib/reach";
import { formatServiceRadius } from "../_lib/service-zips";
import { CategoryFilter } from "./category-filter";
import {
  activeCollabCount,
  CollabFilter,
  collabFilterChips,
} from "./collab-filter";
import { ActiveFilterChips, FilterChecklist } from "./filter-checklist";
import { HowToShopFilter } from "./how-to-shop-filter";
import { useMapSectors } from "./map-sectors-context";
import { MatchedItems } from "./matched-items";
import { SectorChips, SectorDot } from "./sector-chips";
import { ShopAvatar } from "./shop-avatar";

// ---------------------------------------------------------------------------
// Search box (300ms debounce, mirrors the shops directory filter)
// ---------------------------------------------------------------------------

type SearchBoxProps = {
  /** Committed query (from the URL). */
  value: string;
  onChange: (value: string) => void;
  /** Narrow screens need a shorter hint than the sidebar's. */
  placeholder?: string;
  /** For a visible `<label htmlFor>`; without one the input labels itself. */
  id?: string;
  /** "lg" is the sidebar's taller, primary search. */
  size?: "default" | "lg";
  className?: string;
};

export function SearchBox({
  value,
  onChange,
  placeholder = "Products, services, shop names, places…",
  id,
  size = "default",
  className,
}: SearchBoxProps) {
  const [text, setText] = useState(value);
  const lastCommitted = useRef(value);

  const commit = useDebouncedCallback((next: string) => {
    lastCommitted.current = next.trim();
    onChange(next.trim());
  }, 300);

  // Follow external changes (Clear filters, the other search box) but never
  // overwrite what the user is typing.
  useEffect(() => {
    if (value === lastCommitted.current) return;
    lastCommitted.current = value;
    commit.cancel();
    setText(value);
  }, [value, commit]);

  const clear = () => {
    commit.cancel();
    setText("");
    lastCommitted.current = "";
    onChange("");
  };

  return (
    <InputGroup
      className={cn(size === "lg" && "bg-background h-11", className)}
    >
      <InputGroupAddon>
        <SearchIcon
          className={cn(size === "lg" ? "size-5" : "size-4")}
          aria-hidden
        />
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        type="search"
        aria-label={
          id ? undefined : "Search products, services, shops, places, or tags"
        }
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          commit(e.target.value);
        }}
        className={cn(
          "[&::-webkit-search-cancel-button]:hidden",
          // Fill the 44px group so the whole box is the tap target.
          size === "lg" && "h-full text-base md:text-base",
        )}
      />
      {text && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            size="icon-xs"
            className="pointer-coarse:-mr-2 pointer-coarse:size-11"
            aria-label="Clear search"
            onClick={clear}
          >
            <X className="size-4" aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

// ---------------------------------------------------------------------------
// Attribute filter
// ---------------------------------------------------------------------------

type AttributeProps = {
  selected: string[];
  onToggle: (attribute: string, checked: boolean) => void;
  /** Matches per attribute under the other active filters. */
  counts?: Map<string, number>;
};

export function AttributeChecklist({
  selected,
  onToggle,
  counts,
}: AttributeProps) {
  return (
    <FilterChecklist
      options={STORE_ATTRIBUTES}
      selected={selected}
      onToggle={onToggle}
      counts={counts}
    />
  );
}

function AttributeFilter({ selected, onToggle, counts }: AttributeProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          aria-label={
            selected.length > 0
              ? `Filter by attribute, ${selected.length} selected`
              : "Filter by attribute"
          }
        >
          <SlidersHorizontal aria-hidden />
          Attributes
          {selected.length > 0 && (
            <Badge className="ml-0.5 h-5 min-w-5 px-1.5">
              {selected.length}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <p className="text-muted-foreground px-2 pt-1 pb-2 text-xs">
          Show artisans with any of these
        </p>
        <AttributeChecklist
          selected={selected}
          onToggle={onToggle}
          counts={counts}
        />
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

function SearchNotice({ children }: { children: string }) {
  return (
    <p className="bg-muted/50 text-muted-foreground rounded-md border px-3 py-2 text-xs">
      {children}
    </p>
  );
}

export type MapSidebarProps = CollabFilterProps & {
  /** Shops after search/sector/attribute filtering. */
  shops: MapShop[];
  totalCount: number;
  query: string;
  onQueryChange: (value: string) => void;
  attributes: string[];
  onToggleAttribute: AttributeProps["onToggle"];
  /** How-to-shop selection; `[]` means all. */
  how: HowToShop[];
  onHowChange: (next: HowToShop[]) => void;
  /** Per-option how-to-shop counts (ignoring the how filter itself). */
  howCounts: Record<HowToShop, number>;
  /** Per-attribute facet counts (ignoring the attribute filter itself). */
  attributeCounts?: Map<string, number>;
  /** Selected sectors; `[]` means all. */
  sectors: string[];
  onSectorsChange: (next: string[]) => void;
  /** Per-sector facet counts (ignoring the sector filter itself). */
  sectorCounts: Map<string, number>;
  /** Per-sector counts over every shop, to hide empty sectors. */
  sectorTotals: Map<string, number>;
  categoryFilter: CategoryFilterProps;
  search: ListingSearch;
  /** The category being browsed, when there is no text search. */
  browseCategory: string | null;
  onOpenItem: OpenMatchedItem;
  /** Miles from the user, keyed by shop id; null until "Near me" is used. */
  distances?: Map<string, number> | null;
  hasFilters: boolean;
  onClearFilters: () => void;
  selectedShopId: string | null;
  hoveredShopId: string | null;
  onSelectShop: (id: string | null) => void;
  onHoverShop: (id: string | null) => void;
  /** Hide the search box + attribute controls (mobile has its own). */
  hideControls?: boolean;
  /** @deprecated The selected shop's card is docked by the explorer now. */
  inlineCard?: boolean;
  /** @deprecated Unused: rows no longer expand a card. */
  hasPin?: (shop: MapShop) => boolean;
  /** Clicking the selected item again deselects it. */
  toggleSelected?: boolean;
  /** "Open as panel" on the "Ships / online only" group; hidden without it. */
  onOpenOnlinePanel?: () => void;
  /** The "Online shops" panel is open, so "Open as panel" hides. */
  onlinePanelOpen?: boolean;
  /** @deprecated Unused: the row only shows its selected state. */
  renderCard?: (shop: MapShop) => ReactNode;
  className?: string;
};

export function MapSidebar({
  shops,
  totalCount,
  query,
  onQueryChange,
  attributes,
  onToggleAttribute,
  how,
  onHowChange,
  howCounts,
  attributeCounts,
  sectors,
  onSectorsChange,
  sectorCounts,
  sectorTotals,
  categoryFilter,
  search,
  browseCategory,
  onOpenItem,
  collab,
  onCollabChange,
  collabCount,
  offers,
  onToggleOffer,
  offerCounts,
  needs,
  onToggleNeed,
  needCounts,
  distances,
  hasFilters,
  onClearFilters,
  selectedShopId,
  hoveredShopId,
  onSelectShop,
  onHoverShop,
  hideControls = false,
  toggleSelected = false,
  onOpenOnlinePanel,
  onlinePanelOpen = false,
  className,
}: MapSidebarProps) {
  const allSectors = useMapSectors();
  const searchId = useId();
  const rowId = useId();
  // Category, attributes and collaboration sit behind "More filters". It
  // starts open when one of them is already on (e.g. from a shared link), and
  // opens whenever another one turns on from elsewhere (the Breakdown chart),
  // so an active filter is never hidden. It never closes on its own.
  const moreCount =
    (categoryFilter.selected ? 1 : 0) +
    attributes.length +
    activeCollabCount({ collab, offers, needs });
  const [moreOpen, setMoreOpen] = useState(moreCount > 0);
  const [prevMoreCount, setPrevMoreCount] = useState(moreCount);
  if (moreCount !== prevMoreCount) {
    setPrevMoreCount(moreCount);
    if (moreCount > prevMoreCount) setMoreOpen(true);
  }

  const located = shops.filter((s) => s.location !== null && !s.onlineOnly);
  // Nearest-first once the user has shared their location.
  if (distances) {
    located.sort(
      (a, b) =>
        (distances.get(a.id) ?? Infinity) - (distances.get(b.id) ?? Infinity),
    );
  }
  const onlineOnly = shops.filter((s) => s.onlineOnly);
  const unlocated = shops.filter((s) => s.location === null && !s.onlineOnly);

  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    if (!selectedShopId) return;
    const el = itemRefs.current.get(selectedShopId);
    if (!el?.offsetParent) return; // not rendered (hidden copy)
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedShopId]);

  const renderItem = (shop: MapShop) => {
    const selected = shop.id === selectedShopId;
    const hovered = shop.id === hoveredShopId;
    const showOwner =
      !!shop.ownerName &&
      shop.ownerName.trim().toLowerCase() !== shop.name.trim().toLowerCase();
    const distance = distances?.get(shop.id);
    const meta = [
      shop.productCount > 0
        ? `${shop.productCount} ${shop.productCount === 1 ? "product" : "products"}`
        : null,
      shop.serviceCount > 0
        ? `${shop.serviceCount} ${shop.serviceCount === 1 ? "service" : "services"}`
        : null,
    ].filter(Boolean);
    const approximate = shop.precision === "approximate";
    const match = search.matches?.get(shop.id);
    const radius = shop.reach.serviceRadiusMiles;
    // Hovering or focusing the row previews the service circle on the map;
    // this is the same fact for anyone who can't see it.
    const radiusId = radius !== null ? `${rowId}-radius-${shop.id}` : undefined;
    return (
      <li
        key={shop.id}
        ref={(el) => {
          if (el) itemRefs.current.set(shop.id, el);
          else itemRefs.current.delete(shop.id);
        }}
      >
        {/* Hover and selection wrap the row and its matched items, which can't
            sit inside the row's button. */}
        <div
          // Hover is a mouse thing: a tap must never leave a shop "hovered".
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") onHoverShop(shop.id);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") onHoverShop(null);
          }}
          onFocus={(e) => {
            if (e.target.matches(":focus-visible")) onHoverShop(shop.id);
          }}
          onBlur={() => onHoverShop(null)}
          className={cn(
            "rounded-lg transition-colors",
            selected
              ? "bg-accent ring-foreground/40 [&_.text-muted-foreground]:text-foreground/80 ring-1"
              : hovered
                ? "bg-accent/60 [&_.text-muted-foreground]:text-foreground/80"
                : "hover:bg-accent/60 hover:[&_.text-muted-foreground]:text-foreground/80",
          )}
        >
          <button
            type="button"
            aria-current={selected ? "true" : undefined}
            aria-describedby={radiusId}
            onClick={() =>
              onSelectShop(selected && toggleSelected ? null : shop.id)
            }
            className="focus-visible:outline-foreground flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <ShopAvatar shop={shop} size={40} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm leading-tight font-medium">
                  {shop.name}
                </span>
                {shop.isNew && (
                  <Badge className="shrink-0 px-1.5 py-0 text-xs">New</Badge>
                )}
                {shop.collab && (
                  <Badge
                    variant="outline"
                    title="Open to collaborate"
                    className="text-muted-foreground shrink-0 px-1 py-0"
                  >
                    <Handshake className="size-3" aria-hidden />
                    <span className="sr-only">Open to collaborate</span>
                  </Badge>
                )}
              </span>
              {showOwner && (
                <span className="text-muted-foreground truncate text-xs">
                  {shop.ownerName}
                </span>
              )}
              <span className="text-muted-foreground flex items-center gap-1 text-xs">
                {shop.onlineOnly ? (
                  <>
                    <Package className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {[
                        formatShipsTo(shop.reach.shipsTo) ?? "Sells online",
                        shop.locality,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </>
                ) : (
                  <>
                    <MapPin className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {shop.locality ?? "Location not listed"}
                    </span>
                  </>
                )}
              </span>
              <span className="text-muted-foreground flex items-center gap-1 text-xs">
                <span className="grid size-3 shrink-0 place-items-center">
                  <SectorDot sector={shop.sector} />
                </span>
                <span className="truncate">
                  {[
                    findSector(allSectors, shop.sector).shortName,
                    ...meta,
                  ].join(" · ")}
                </span>
              </span>
              {shop.attributeTags.length > 0 && (
                <span className="mt-0.5 flex flex-wrap gap-1">
                  {shop.attributeTags.slice(0, 2).map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="max-w-40 px-1.5 py-0 text-xs font-normal"
                    >
                      <span className="truncate">{tag}</span>
                    </Badge>
                  ))}
                  {shop.attributeTags.length > 2 && (
                    <Badge
                      variant="outline"
                      className="px-1.5 py-0 text-xs font-normal"
                    >
                      +{shop.attributeTags.length - 2}
                    </Badge>
                  )}
                </span>
              )}
            </span>
            {distance !== undefined && (
              <span
                title={approximate ? "Approximate distance" : undefined}
                className="text-muted-foreground shrink-0 self-start text-xs tabular-nums"
              >
                {formatDistance(distance, approximate)}
              </span>
            )}
          </button>
          {radius !== null && (
            <span id={radiusId} hidden>
              {formatServiceRadius(radius, null)}
            </span>
          )}
          {match && (
            <MatchedItems
              shop={shop}
              match={match}
              browseCategory={browseCategory}
              onOpenItem={onOpenItem}
              // Lines up with the row's text, past the avatar.
              className="pr-2.5 pb-2 pl-[62px]"
            />
          )}
        </div>
      </li>
    );
  };

  const section = (
    title: string,
    list: MapShop[],
    icon: ReactNode,
    options?: { id?: string; action?: ReactNode },
  ) => {
    if (list.length === 0) return null;
    const heading = (
      <h2
        id={options?.id}
        tabIndex={options?.id ? -1 : undefined}
        className={cn(
          "text-foreground flex items-center gap-1.5 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid]",
          !options?.action && "px-2.5 pt-3 pb-1",
        )}
      >
        {icon}
        {title} ({list.length})
      </h2>
    );
    return (
      <section aria-label={title} className="flex flex-col gap-1">
        {options?.action ? (
          <div className="flex items-center justify-between gap-2 px-2.5 pt-3 pb-1 pointer-coarse:pt-1.5 pointer-coarse:pr-0.5 pointer-coarse:pb-0">
            {heading}
            {options.action}
          </div>
        ) : (
          heading
        )}
        <ul className="flex flex-col gap-0.5">{list.map(renderItem)}</ul>
      </section>
    );
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex shrink-0 flex-col gap-3 border-b p-3">
        {!hideControls && (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={searchId} className="text-sm font-semibold">
                Search the map
              </Label>
              <SearchBox
                id={searchId}
                size="lg"
                value={query}
                onChange={onQueryChange}
              />
            </div>
            <HowToShopFilter
              selected={how}
              onChange={onHowChange}
              counts={howCounts}
            />
            <SectorChips
              selected={sectors}
              onChange={onSectorsChange}
              counts={sectorCounts}
              totals={sectorTotals}
            />
            <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground -ml-2 h-7 gap-1 px-2 pointer-coarse:h-11"
                >
                  <ChevronDown
                    className={cn(
                      "transition-transform",
                      moreOpen ? "rotate-0" : "-rotate-90",
                    )}
                    aria-hidden
                  />
                  More filters
                  {moreCount > 0 && (
                    <span className="tabular-nums">({moreCount})</span>
                  )}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <CategoryFilter {...categoryFilter} />
                  <AttributeFilter
                    selected={attributes}
                    onToggle={onToggleAttribute}
                    counts={attributeCounts}
                  />
                  <CollabFilter
                    collab={collab}
                    onCollabChange={onCollabChange}
                    collabCount={collabCount}
                    offers={offers}
                    onToggleOffer={onToggleOffer}
                    offerCounts={offerCounts}
                    needs={needs}
                    onToggleNeed={onToggleNeed}
                    needCounts={needCounts}
                  />
                </div>
              </CollapsibleContent>
            </Collapsible>
            <ActiveFilterChips
              chips={[
                ...sectors.map((slug) => ({
                  key: `sector:${slug}`,
                  label: findSector(allSectors, slug).shortName,
                  onRemove: () =>
                    onSectorsChange(sectors.filter((s) => s !== slug)),
                })),
                ...HOW_TO_SHOP.filter((option) =>
                  how.includes(option.value),
                ).map((option) => ({
                  key: `how:${option.value}`,
                  label: option.label,
                  onRemove: () =>
                    onHowChange(how.filter((h) => h !== option.value)),
                })),
                ...(categoryFilter.selected
                  ? [
                      {
                        key: "category",
                        label: categoryFilter.selected,
                        onRemove: () => categoryFilter.onChange(null),
                      },
                    ]
                  : []),
                ...attributes.map((attribute) => ({
                  key: `attribute:${attribute}`,
                  label: attribute,
                  onRemove: () => onToggleAttribute(attribute, false),
                })),
                ...collabFilterChips({
                  collab,
                  onCollabChange,
                  offers,
                  onToggleOffer,
                  needs,
                  onToggleNeed,
                }),
              ]}
            />
          </>
        )}
        <div className="flex items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground" aria-live="polite">
            {search.isFetching
              ? "Searching…"
              : hasFilters
                ? `${shops.length} of ${totalCount} ${totalCount === 1 ? "artisan" : "artisans"}`
                : `${shops.length} ${shops.length === 1 ? "artisan" : "artisans"}`}
          </p>
          {hasFilters && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 pointer-coarse:min-h-11 pointer-coarse:px-2"
              onClick={onClearFilters}
            >
              Clear filters
            </Button>
          )}
        </div>
        {search.failed && query.trim() && (
          <SearchNotice>
            Product search is unavailable; showing matches by shop name, place,
            and tag.
          </SearchNotice>
        )}
        {search.isFuzzy && <FuzzyNotice query={search.appliedQuery} />}
        {search.truncated && (
          <SearchNotice>Only part of the catalog was searched.</SearchNotice>
        )}
      </div>

      <div
        data-vaul-no-drag
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-4"
      >
        {shops.length === 0 ? (
          <Empty className="px-3 py-10 md:px-3 md:py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MapPinOff aria-hidden />
              </EmptyMedia>
              <EmptyTitle>
                {totalCount === 0
                  ? "No artisans on the map yet"
                  : "No artisans match these filters"}
              </EmptyTitle>
              <EmptyDescription>
                {totalCount === 0
                  ? "Check back soon as more artisans join the network."
                  : "Try a different search, or show more sectors or attributes."}
              </EmptyDescription>
            </EmptyHeader>
            {totalCount > 0 && (
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClearFilters}
                >
                  Clear filters
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <div id="map-artisan-list">
            {section(
              distances ? "Nearest to you" : "On the map",
              located,
              distances ? (
                <Navigation className="size-3.5" aria-hidden />
              ) : (
                <MapPin className="size-3.5" aria-hidden />
              ),
            )}
            {section(
              "Ships / online only",
              onlineOnly,
              <Package className="size-3.5" aria-hidden />,
              {
                action: onOpenOnlinePanel && !onlinePanelOpen && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto shrink-0 p-0 pointer-coarse:min-h-11 pointer-coarse:px-2"
                    onClick={onOpenOnlinePanel}
                  >
                    Open as panel
                  </Button>
                ),
              },
            )}
            {section(
              "Location not listed",
              unlocated,
              <MapPinOff className="size-3.5" aria-hidden />,
              { id: "map-list-unlocated" },
            )}
          </div>
        )}
      </div>
    </div>
  );
}

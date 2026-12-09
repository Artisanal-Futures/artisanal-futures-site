"use client";

import "./artisan-map.css";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { List, SlidersHorizontal } from "lucide-react";
import { useDebouncedCallback } from "use-debounce";

import type { BoundaryLayerId } from "../_lib/boundaries";
import type { LatLng } from "../_lib/map-stats";
import type { HowToShop } from "../_lib/reach";
import type { RelatedPeer } from "../_lib/related";
import type { MapShop } from "../_lib/types";
import type { MapUrlUpdates, MapView, MapViewport } from "../_lib/url-state";
import type { ArtisanMapApi } from "./artisan-map";
import type { MapCategoryTree } from "./category-filter";
import type { SheetSnap } from "./map-bottom-sheet";
import type { MapListingTarget } from "./map-listing-dialog";
import type { OpenMatchedItem } from "./matched-items";
import type { ShopPlaceRow } from "./shop-connections";
import type { ShopMapCardChipFilters, ShopMapCardPager } from "./shop-map-card";
import type { ThemesPhase } from "./themes-graph-lazy";
import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import type {
  MapConnectionsPayload,
  MapPlacePin,
} from "~/lib/constants/shop-connections";
import { api } from "~/trpc/react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "~/components/ui/drawer";
import { Separator } from "~/components/ui/separator";
import { TooltipProvider } from "~/components/ui/tooltip";

import { groupCoLocatedShops } from "../_lib/co-located";
import {
  parseCollabTags,
  serializeCollabTags,
  toggleCollabTag,
} from "../_lib/collab";
import { shouldClearOnEscape } from "../_lib/escape";
import {
  countActiveFilters,
  filterMapShops,
  hasActiveFilters,
} from "../_lib/filter";
import {
  countCategories,
  mapCategoryContext,
  rankShopsByMatch,
} from "../_lib/listing-search";
import { computeMapStats, distanceMiles } from "../_lib/map-stats";
import { parseHow } from "../_lib/reach";
import {
  buildRelatedness,
  categoryParentsFromTree,
  placeKey,
  placePeers,
  visiblePeers,
} from "../_lib/related";
import {
  countSectors,
  nextSectors,
  parseSectors,
  serializeSectors,
  visibleSectorSlugs,
} from "../_lib/sectors";
import {
  applyUrlUpdates,
  clearFilterUpdates,
  howUpdates,
  minLinkStrengthUpdates,
  parseList,
  parseMapUrlState,
  selectionUpdates,
  viewportUpdates,
  viewUpdates,
} from "../_lib/url-state";
import { ArtisanMapLazy } from "./artisan-map-lazy";
import { CategoryList } from "./category-filter";
import { CollabFilterPanel } from "./collab-filter";
import { HowToShopFilter } from "./how-to-shop-filter";
import { MapAbout } from "./map-about";
import {
  MapBottomSheet,
  sheetHeightFor,
  useViewportHeight,
} from "./map-bottom-sheet";
import { MapListingDialog } from "./map-listing-dialog";
import { useMapSectors } from "./map-sectors-context";
import { AttributeChecklist, MapSidebar, SearchBox } from "./map-sidebar";
import { focusTarget, MapSkipLinks } from "./map-skip-links";
import { MapStatsBar } from "./map-stats-bar";
import {
  CoverageEmptyNote,
  CoverageFocusChip,
  MapViewControl,
} from "./map-view-control";
import { NotOnMapTray } from "./not-on-map-tray";
import { PlaceMapCard } from "./place-map-card";
import { SectorChips } from "./sector-chips";
import { ShopConnections } from "./shop-connections";
import { ShopMapCard } from "./shop-map-card";
import { ThemesGraphLazy } from "./themes-graph-lazy";
import { useListingSearch } from "./use-listing-search";
import { usePrefersReducedMotion } from "./use-reduced-motion";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DESKTOP_QUERY = "(min-width: 768px)";
const DOCK_QUERY = "(min-width: 1080px)";

/** Wait for the camera to settle before rewriting `lng`/`lat`/`zoom`. */
const VIEWPORT_URL_DEBOUNCE_MS = 400;

/** Width of the desktop card docked over the map. */
const DOCKED_CARD_WIDTH = 320;
/**
 * Map width the docked card covers: the card, the right rail beside it
 * (`right-[5.5rem]`, 88px: wide enough for the "Show all" button) and a gap.
 */
const DOCKED_CARD_INSET = DOCKED_CARD_WIDTH + 88 + 12;

/** Targets of the skip links, the tray and the list drawer. */
const MAP_AREA_ID = "artisan-map-area";
const LIST_ID = "map-artisan-list";
const UNLOCATED_ID = "map-list-unlocated";

/** Arcs drawn from the selected shop at most; its card lists the rest. */
const MAX_MAP_CONNECTIONS = 12;

const NO_PEERS: RelatedPeer[] = [];
const NO_PLACE_IDS: string[] = [];
const NO_CONNECTIONS: MapConnectionsPayload = { connections: [], places: [] };

function useMediaQuery(query: string, serverValue: boolean) {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** True at the `md` breakpoint and up. Server/hydration snapshot is `true`. */
const useIsDesktop = () => useMediaQuery(DESKTOP_QUERY, true);

/**
 * Wide enough to dock the card beside the map and still leave a usable map.
 * Narrower windows (tablets, small laptops) use the bottom sheet instead.
 */
const useCanDock = () => useMediaQuery(DOCK_QUERY, true);

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ArtisanMapExplorer({
  shops,
  categoryTree,
}: {
  shops: MapShop[];
  categoryTree: MapCategoryTree;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isDesktop = useIsDesktop();
  const canDock = useCanDock();
  const reducedMotion = usePrefersReducedMotion();

  const allSectors = useMapSectors();
  const sectorSlugs = useMemo(
    () => allSectors.map((sector) => sector.slug),
    [allSectors],
  );

  const urlState = parseMapUrlState(searchParams, sectorSlugs);
  const { query, collab, category, layer, areas, minLinkStrength } = urlState;
  // List params are re-parsed from their raw strings so their identity (and
  // the filtering below) only changes with them, not with `?shop=`.
  const howKey = urlState.how.join(",");
  const how = useMemo(() => parseHow(howKey), [howKey]);
  const attributeParam = searchParams.get("attributes");
  const sectorParam = searchParams.get("sectors");
  const attributes = useMemo(() => parseList(attributeParam), [attributeParam]);
  const sectors = useMemo(
    () => parseSectors(sectorParam, sectorSlugs),
    [sectorParam, sectorSlugs],
  );
  const offerParam = searchParams.get("offers");
  const needParam = searchParams.get("needs");
  const offers = useMemo(() => parseCollabTags(offerParam), [offerParam]);
  const needs = useMemo(() => parseCollabTags(needParam), [needParam]);

  // The camera is read once: after that the map owns it and writes it back.
  const [initialViewport] = useState(() => urlState.viewport);

  // Selection is held locally (instant) and mirrored into `?shop=`.
  const [selectedId, setSelectedId] = useState<string | null>(
    () => urlState.shop,
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(
    () => urlState.place,
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  /** A row in the card's connections list, highlighted on the map. */
  const [hoveredPeerId, setHoveredPeerId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("peek");
  const viewportHeight = useViewportHeight();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  // Kept after closing so the dialog can animate out with its content.
  const [listing, setListing] = useState<MapListingTarget | null>(null);
  const [listingOpen, setListingOpen] = useState(false);
  /**
   * The themes graph, while it's on screen (null: the map). It outlives
   * `?view=themes` by its exit animation, and the map stays suspended until
   * then.
   */
  const [themesPhase, setThemesPhase] = useState<ThemesPhase | null>(() =>
    urlState.view === "themes" ? "shown" : null,
  );
  const view: MapView =
    themesPhase === "entering" || themesPhase === "shown"
      ? "themes"
      : urlState.view === "shipping"
        ? "shipping"
        : "geo";
  /** Shipping, once the graph (if it was up) has gone. */
  const coverage = view === "shipping" && themesPhase === null;
  const mapApiRef = useRef<ArtisanMapApi | null>(null);

  /**
   * Rewrites the query string in place. `history.replaceState` is wired into
   * `useSearchParams` by Next, and unlike `router.replace` it does not
   * re-run the server page (and its database query) on every keystroke.
   */
  const updateUrl = useCallback(
    (updates: MapUrlUpdates) => {
      const qs = applyUrlUpdates(window.location.search, updates);
      // `null` state is what lets Next sync this into useSearchParams.
      window.history.replaceState(
        null,
        "",
        qs ? `${pathname}?${qs}` : pathname,
      );
    },
    [pathname],
  );

  const writeViewport = useDebouncedCallback(
    (viewport: MapViewport) => updateUrl(viewportUpdates(viewport)),
    VIEWPORT_URL_DEBOUNCE_MS,
  );

  /** The current URL, with any pending camera write applied first. */
  const getShareUrl = useCallback(() => {
    writeViewport.flush();
    return window.location.href;
  }, [writeViewport]);

  const search = useListingSearch(query, category);
  const { appliedQuery, matches } = search;

  const { categoryScope, categoryParents } = useMemo(
    () => mapCategoryContext(categoryTree, category),
    [categoryTree, category],
  );
  // The scope lists the selected name first, in the tree's spelling.
  const selectedCategory = (categoryScope && [...categoryScope][0]) ?? category;
  const browseCategory = appliedQuery.trim() ? null : selectedCategory;
  const filterContext = useMemo(
    () => ({ matches, categoryScope, categoryParents }),
    [matches, categoryScope, categoryParents],
  );

  // Every filter composes in `_lib/filter.ts`; each facet's counts ignore
  // that facet's own selection. `query` is the applied one, so local and
  // server matching always describe the same search.
  const filters = useMemo(
    () => ({
      query: appliedQuery,
      how,
      attributes,
      sectors,
      collab,
      offers,
      needs,
      category,
    }),
    [appliedQuery, how, attributes, sectors, collab, offers, needs, category],
  );
  const {
    shops: filtered,
    attributeCounts,
    sectorCounts,
    howCounts,
    collabCount,
    offerCounts,
    needCounts,
    categoryCounts,
  } = useMemo(
    () => filterMapShops(shops, filters, sectorSlugs, filterContext),
    [shops, filters, sectorSlugs, filterContext],
  );
  // Unfiltered, so a sector's chip doesn't vanish when a search excludes it.
  const sectorTotals = useMemo(
    () => countSectors(shops, sectorSlugs),
    [shops, sectorSlugs],
  );
  const categoryTotals = useMemo(
    () => countCategories(shops, categoryParents),
    [shops, categoryParents],
  );
  const stats = useMemo(() => computeMapStats(filtered), [filtered]);

  // Admin-recorded ties and places; until they load the map is as before.
  const recordedQuery = api.mapConnection.getForMap.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const { connections: recorded, places } =
    recordedQuery.data ?? NO_CONNECTIONS;
  // Shared-interest links still work without the recorded ones.
  const recordedUnavailable = recordedQuery.isError;
  const retryRecorded = () => {
    void recordedQuery.refetch();
  };
  const placesById = useMemo(
    () => new Map(places.map((place) => [place.id, place])),
    [places],
  );

  // Over every shop, so filters only hide peers and never rescore them.
  const relatedness = useMemo(
    () =>
      buildRelatedness(shops, {
        categoryParents: categoryParentsFromTree(categoryTree),
        recorded,
      }),
    [shops, categoryTree, recorded],
  );
  const shopsById = useMemo(
    () => new Map(shops.map((shop) => [shop.id, shop])),
    [shops],
  );
  const filteredIds = useMemo(
    () => new Set(filtered.map((shop) => shop.id)),
    [filtered],
  );

  // Sidebar only: `filtered` stays name-sorted because the first shop in a
  // co-located group sets that pin's id and colour.
  const sidebarShops = useMemo(
    () =>
      appliedQuery.trim() ? rankShopsByMatch(filtered, matches) : filtered,
    [appliedQuery, filtered, matches],
  );

  // Miles from the user to each located shop, once "Near me" has succeeded.
  const distances = useMemo(() => {
    if (!userLocation) return null;
    const map = new Map<string, number>();
    for (const shop of filtered) {
      if (shop.location) {
        map.set(shop.id, distanceMiles(userLocation, shop.location));
      }
    }
    return map;
  }, [filtered, userLocation]);

  // From the URL, not the applied query, so "Clear filters" shows at once.
  const hasFilters = hasActiveFilters({ ...filters, query });
  // One per chip the sidebar shows, so the badge and the chips agree.
  const activeFilterCount = countActiveFilters(filters);
  const selectedShop = useMemo(
    () => filtered.find((s) => s.id === selectedId) ?? null,
    [filtered, selectedId],
  );

  /** Whether the map draws `shop` (the shipping view draws no pins). */
  const hasPin = useCallback(
    (shop: MapShop) => shop.location !== null && !coverage,
    [coverage],
  );

  // The sidebar's "Location not listed" group, which the tray opens.
  const unlocatedCount = useMemo(
    () =>
      filtered.filter((shop) => shop.location === null && !shop.onlineOnly)
        .length,
    [filtered],
  );

  // Storefronts sharing one pin; the card pages through them.
  const coLocated = useMemo(() => groupCoLocatedShops(filtered), [filtered]);

  // Drop a selection that was filtered out (or never existed). Only a settled
  // search can say so: a shop may be missing just because results are pending.
  useEffect(() => {
    if (search.settled && selectedId && !selectedShop) {
      setSelectedId(null);
      updateUrl({ shop: null });
    }
  }, [search.settled, selectedId, selectedShop, updateUrl]);

  // Places aren't filtered; one is only missing once the places have loaded.
  const selectedPlace = selectedPlaceId
    ? (placesById.get(selectedPlaceId) ?? null)
    : null;
  const placesSettled = recordedQuery.isSuccess || recordedQuery.isError;
  useEffect(() => {
    if (placesSettled && selectedPlaceId && !selectedPlace) {
      setSelectedPlaceId(null);
      updateUrl({ place: null });
    }
  }, [placesSettled, selectedPlaceId, selectedPlace, updateUrl]);

  /** Selects a shop, or with null clears any selection, shop or place. */
  const selectShop = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      setSelectedPlaceId(null);
      // Hover belongs to the pointer before the selection; the hovered row
      // belongs to the card being replaced.
      setHoveredId(null);
      setHoveredPlaceId(null);
      setHoveredPeerId(null);
      if (!id) setSheetSnap("peek");
      updateUrl(selectionUpdates({ shop: id }));
    },
    [updateUrl],
  );

  const selectPlace = useCallback(
    (id: string | null) => {
      setSelectedPlaceId(id);
      setSelectedId(null);
      setHoveredId(null);
      setHoveredPeerId(null);
      setHoveredPlaceId(null);
      if (!id) setSheetSnap("peek");
      updateUrl(selectionUpdates({ place: id }));
    },
    [updateUrl],
  );

  const focusPeers = useMemo(
    () =>
      selectedShop
        ? visiblePeers(relatedness, selectedShop.id, filteredIds).peers.slice(
            0,
            MAX_MAP_CONNECTIONS,
          )
        : selectedPlace
          ? placePeers(relatedness, selectedPlace.id, filteredIds).peers
          : NO_PEERS,
    [selectedShop, selectedPlace, relatedness, filteredIds],
  );
  const focusPlaceIds = useMemo(
    () =>
      selectedShop
        ? (relatedness.placesByShop.get(selectedShop.id) ?? []).map(
            (link) => link.place,
          )
        : NO_PLACE_IDS,
    [selectedShop, relatedness],
  );

  const sidebarRef = useRef<HTMLElement>(null);

  // Escape closes the selected shop's (or place's) card. Focus inside the
  // card would be lost with it, so it moves to the shop's row in the list.
  const hasSelection = !!selectedId || !!selectedPlaceId;
  useEffect(() => {
    if (!hasSelection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldClearOnEscape(e, document)) return;
      const focused = document.activeElement;
      const row = sidebarRef.current?.querySelector<HTMLElement>(
        'button[aria-current="true"]',
      );
      selectShop(null);
      requestAnimationFrame(() => {
        if (focused && !focused.isConnected) row?.focus();
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasSelection, selectShop]);

  /** Pager props for a shop's card, or undefined when it has the pin to itself. */
  const pagerFor = (shop: MapShop): ShopMapCardPager | undefined => {
    const group = coLocated.get(shop.id);
    if (!group || group.length < 2) return undefined;
    const index = group.findIndex((s) => s.id === shop.id);
    const step = (delta: number) =>
      selectShop(group[(index + delta + group.length) % group.length]!.id);
    return {
      index,
      total: group.length,
      onPrev: () => step(-1),
      onNext: () => step(1),
    };
  };

  const setQuery = useCallback(
    (value: string) => updateUrl({ q: value || null }),
    [updateUrl],
  );

  const toggleAttribute = useCallback(
    (attribute: string, checked: boolean) => {
      const next = checked
        ? [...new Set([...attributes, attribute])]
        : attributes.filter((a) => a !== attribute);
      updateUrl({ attributes: next.length > 0 ? next.join(",") : null });
    },
    [attributes, updateUrl],
  );

  const setHow = useCallback(
    (next: HowToShop[]) => updateUrl(howUpdates(next)),
    [updateUrl],
  );

  const setView = useCallback(
    (next: MapView) => {
      if (next === "themes") {
        setThemesPhase("entering");
      } else if (themesPhase) {
        // Frame results filtered meanwhile first, so nodes return to the
        // pins as the map will show them.
        mapApiRef.current?.fitToResults();
        setThemesPhase("exiting");
      }
      updateUrl(viewUpdates(next));
    },
    [themesPhase, updateUrl],
  );

  const handleThemesExited = useCallback(
    () => setThemesPhase((phase) => (phase === "exiting" ? null : phase)),
    [],
  );

  const setMinLinkStrength = useCallback(
    (next: number) => updateUrl(minLinkStrengthUpdates(next)),
    [updateUrl],
  );

  const handleMapApiChange = useCallback((api: ArtisanMapApi | null) => {
    mapApiRef.current = api;
  }, []);

  /** Each drawn pin's screen position, where the graph's nodes start and end. */
  const getGeoPositions = useCallback(() => {
    const mapApi = mapApiRef.current;
    if (!mapApi) return null;
    const positions = new Map<string, { x: number; y: number }>();
    for (const shop of filtered) {
      if (shop.location && hasPin(shop)) {
        positions.set(shop.id, mapApi.project(shop.location));
      }
    }
    if (!coverage) {
      for (const place of places) {
        if (place.location) {
          positions.set(placeKey(place.id), mapApi.project(place.location));
        }
      }
    }
    return positions;
  }, [filtered, hasPin, coverage, places]);

  const setAreas = useCallback(
    (on: boolean) => updateUrl({ areas: on ? "1" : null }),
    [updateUrl],
  );

  const setCollab = useCallback(
    (on: boolean) => updateUrl({ collab: on ? "1" : null }),
    [updateUrl],
  );

  const toggleOffer = useCallback(
    (tag: CollaborationTag, checked: boolean) =>
      updateUrl({
        offers: serializeCollabTags(toggleCollabTag(offers, tag, checked)),
      }),
    [offers, updateUrl],
  );

  const toggleNeed = useCallback(
    (tag: CollaborationTag, checked: boolean) =>
      updateUrl({
        needs: serializeCollabTags(toggleCollabTag(needs, tag, checked)),
      }),
    [needs, updateUrl],
  );

  const setSectors = useCallback(
    (next: string[]) =>
      updateUrl({ sectors: serializeSectors(next, sectorSlugs) }),
    [sectorSlugs, updateUrl],
  );

  /** A breakdown bar acts like that sector's chip. */
  const pickSector = useCallback(
    (sector: string) => {
      const visible = visibleSectorSlugs(sectorTotals, sectors, sectorSlugs);
      setSectors(nextSectors(sectors, sector, sectorSlugs, visible));
    },
    [sectorSlugs, sectorTotals, sectors, setSectors],
  );

  const setCategory = useCallback(
    (next: string | null) => updateUrl({ category: next }),
    [updateUrl],
  );

  const setLayer = useCallback(
    (next: BoundaryLayerId | null) => updateUrl({ layer: next }),
    [updateUrl],
  );

  // Resets filters only; the selection, camera and layer survive.
  const clearFilters = useCallback(
    () => updateUrl(clearFilterUpdates()),
    [updateUrl],
  );

  const selectFromDrawer = useCallback(
    (id: string | null) => {
      selectShop(id);
      if (id) setListOpen(false);
    },
    [selectShop],
  );

  const listDrawerRef = useRef<HTMLDivElement>(null);
  /** Where focus lands when the phone's list drawer opens, if anywhere. */
  const listFocusRef = useRef<"list" | "unlocated" | null>(null);
  const openList = useCallback((focus: "list" | "unlocated" | null) => {
    listFocusRef.current = focus;
    setListOpen(true);
  }, []);

  /** The tray: the list's "Location not listed" group. */
  const showUnlocated = () => {
    if (isDesktop) {
      focusTarget(
        sidebarRef.current?.querySelector<HTMLElement>(`#${UNLOCATED_ID}`) ??
          null,
        true,
      );
    } else {
      openList("unlocated");
    }
  };

  const openItem = useCallback<OpenMatchedItem>((item, shop) => {
    setListing({ kind: item.kind, id: item.id, shop });
    setListingOpen(true);
  }, []);

  const chipFilters: ShopMapCardChipFilters = {
    attributes,
    onToggleAttribute: (tag) => toggleAttribute(tag, !attributes.includes(tag)),
    offers,
    onToggleOffer: (tag) => toggleOffer(tag, !offers.includes(tag)),
    needs,
    onToggleNeed: (tag) => toggleNeed(tag, !needs.includes(tag)),
  };

  type CardVariant = "docked" | "sheet";

  /** One card for the docked panel, the themes view and the phone sheet. */
  const renderShopCard = (shop: MapShop, variant: CardVariant) => {
    const { peers, hidden } = visiblePeers(relatedness, shop.id, filteredIds);
    const shopPlaces = (relatedness.placesByShop.get(shop.id) ?? []).flatMap(
      (link): ShopPlaceRow[] => {
        const place = placesById.get(link.place);
        return place ? [{ ...link, place }] : [];
      },
    );
    return (
      <ShopMapCard
        shop={shop}
        variant={variant}
        notOnMapNote={shop.location === null}
        userLocation={userLocation}
        onClose={() => selectShop(null)}
        pager={pagerFor(shop)}
        match={matches?.get(shop.id)}
        browseCategory={browseCategory}
        onOpenItem={openItem}
        chipFilters={chipFilters}
        connections={
          <ShopConnections
            key={shop.id}
            peers={peers}
            hidden={hidden}
            shopsById={shopsById}
            onSelectShop={selectShop}
            onHoverShop={setHoveredPeerId}
            places={shopPlaces}
            onSelectPlace={selectPlace}
            onHoverPlace={setHoveredPlaceId}
            recordedUnavailable={recordedUnavailable}
            onRetryRecorded={retryRecorded}
          />
        }
      />
    );
  };

  const renderPlaceCard = (place: MapPlacePin, variant: CardVariant) => {
    const { peers, hidden } = placePeers(relatedness, place.id, filteredIds);
    return (
      <PlaceMapCard
        key={place.id}
        place={place}
        variant={variant}
        notOnMapNote={place.location === null}
        peers={peers}
        hidden={hidden}
        shopsById={shopsById}
        onSelectShop={selectShop}
        onHoverShop={setHoveredPeerId}
        onClose={() => selectPlace(null)}
      />
    );
  };

  /** The selection's card, wherever it shows; null with nothing selected. */
  const renderSelectionCard = (variant: CardVariant) =>
    selectedShop
      ? renderShopCard(selectedShop, variant)
      : selectedPlace
        ? renderPlaceCard(selectedPlace, variant)
        : null;
  const selectionName = selectedShop?.name ?? selectedPlace?.name ?? null;

  // Wide windows dock the card over the map's right side (the themes graph docks
  // its own); phones, tablets and small laptops get a bottom sheet instead.
  const dockedOpen = canDock && view !== "themes" && selectionName !== null;
  const sheetOpen = !canDock && selectionName !== null;
  const sheetHeight = sheetOpen ? sheetHeightFor(sheetSnap, viewportHeight) : 0;

  // Only a choice between several sectors earns the phone's chip row.
  const sectorsWithShops = [...sectorTotals.values()].filter(
    (count) => count > 0,
  ).length;

  const categoryFilter = {
    tree: categoryTree,
    selected: selectedCategory,
    onChange: setCategory,
    counts: categoryCounts,
    totals: categoryTotals,
  };

  const collabProps = {
    collab,
    onCollabChange: setCollab,
    collabCount,
    offers,
    onToggleOffer: toggleOffer,
    offerCounts,
    needs,
    onToggleNeed: toggleNeed,
    needCounts,
  };

  const sidebarProps = {
    ...collabProps,
    shops: sidebarShops,
    totalCount: shops.length,
    query,
    onQueryChange: setQuery,
    attributes,
    onToggleAttribute: toggleAttribute,
    how,
    onHowChange: setHow,
    howCounts,
    attributeCounts,
    sectors,
    onSectorsChange: setSectors,
    sectorCounts,
    sectorTotals,
    categoryFilter,
    search,
    browseCategory,
    onOpenItem: openItem,
    distances,
    hasFilters,
    onClearFilters: clearFilters,
    selectedShopId: selectedShop?.id ?? null,
    hoveredShopId: hoveredId,
    onHoverShop: setHoveredId,
    hasPin,
  };
  // Every shop is a node in the themes view.
  const themesHasCard = useCallback(() => true, []);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="artisan-map-focus relative flex min-h-0 flex-1 flex-col">
        <MapSkipLinks
          mapTargetId={MAP_AREA_ID}
          listTargetId={LIST_ID}
          onSkipToList={isDesktop ? undefined : () => openList("list")}
        />

        <MapStatsBar
          stats={stats}
          sectorCounts={sectorCounts}
          selectedSectors={sectors}
          onPickSector={pickSector}
          attributeCounts={attributeCounts}
          selectedAttributes={attributes}
          onToggleAttribute={toggleAttribute}
          getShareUrl={getShareUrl}
          onOpenAbout={() => setAboutOpen(true)}
        />

        <MapAbout
          open={aboutOpen}
          onOpenChange={setAboutOpen}
          isDesktop={isDesktop}
          shops={shops}
          filteredShops={filtered}
          hasFilters={hasFilters}
        />

        {listing && (
          <MapListingDialog
            listing={listing}
            open={listingOpen}
            onOpenChange={setListingOpen}
          />
        )}

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Desktop sidebar; on phones the list lives in a drawer instead,
              so its ids stay unique. */}
          {isDesktop && (
            <aside
              ref={sidebarRef}
              aria-label="Artisan list and filters"
              className="bg-background hidden w-[380px] shrink-0 flex-col border-r md:flex"
            >
              <MapSidebar
                {...sidebarProps}
                onSelectShop={selectShop}
                hasPin={view === "themes" ? themesHasCard : hasPin}
                toggleSelected
              />
            </aside>
          )}

          {/* Phone: search and filters */}
          <div className="bg-background flex shrink-0 items-center gap-2 border-b p-2 md:hidden">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Products, services, shops…"
              className="flex-1 pointer-coarse:h-11"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setFiltersOpen(true)}
              aria-label={
                activeFilterCount > 0
                  ? `Filters, ${activeFilterCount} active`
                  : "Filters"
              }
              className="pointer-coarse:h-11"
            >
              <SlidersHorizontal aria-hidden />
              Filters
              {activeFilterCount > 0 && (
                <Badge className="h-5 min-w-5 px-1.5">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </div>

          {/* Phone: sector chips, one swipeable row, when there's a choice */}
          {sectorsWithShops >= 2 && (
            <div className="bg-background shrink-0 border-b px-2 py-1.5 md:hidden">
              <SectorChips
                layout="scroll"
                selected={sectors}
                onChange={setSectors}
                counts={sectorCounts}
                totals={sectorTotals}
              />
            </div>
          )}

          {/* Map area: view switch first, then the map and its rail, then
              the selection card and the tray, as they read on screen. */}
          <div
            id={MAP_AREA_ID}
            tabIndex={-1}
            aria-label="Map"
            role="region"
            className="@container relative min-h-0 min-w-0 flex-1"
          >
            {!sheetOpen && (
              <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-4.5rem)] flex-col items-start gap-2 pointer-coarse:max-w-[calc(100%-5.25rem)]">
                <MapViewControl
                  value={view}
                  onChange={setView}
                  className="pointer-events-auto max-w-full"
                />
                {coverage && selectedShop && (
                  <CoverageFocusChip
                    shop={selectedShop}
                    onShowAll={() => selectShop(null)}
                    className="pointer-events-auto"
                  />
                )}
                {coverage &&
                  !selectedShop &&
                  !filtered.some((s) => s.reach.shipsTo !== "NONE") && (
                    <CoverageEmptyNote className="pointer-events-auto" />
                  )}
              </div>
            )}

            <ArtisanMapLazy
              shops={filtered}
              selectedShopId={selectedShop?.id ?? null}
              hoveredShopId={hoveredId}
              onSelectShop={selectShop}
              onHoverShop={setHoveredId}
              onUserLocationChange={setUserLocation}
              initialViewport={initialViewport}
              onViewportChange={writeViewport}
              boundaryLayer={layer}
              onBoundaryLayerChange={setLayer}
              coverage={coverage}
              serviceAreas={areas}
              rightInset={dockedOpen ? DOCKED_CARD_INSET : 0}
              bottomInset={sheetHeight}
              controlsHidden={sheetOpen}
              onServiceAreasChange={setAreas}
              focusPeers={focusPeers}
              highlightedPeerId={hoveredPeerId}
              places={places}
              selectedPlaceId={selectedPlace?.id ?? null}
              hoveredPlaceId={hoveredPlaceId}
              onSelectPlace={selectPlace}
              onHoverPlace={setHoveredPlaceId}
              focusPlaceIds={focusPlaceIds}
              onMapApiChange={handleMapApiChange}
              suspended={themesPhase !== null}
            />

            {themesPhase && (
              <ThemesGraphLazy
                shops={filtered}
                relatedness={relatedness}
                selectedShopId={selectedShop?.id ?? null}
                hoveredShopId={hoveredId ?? hoveredPeerId}
                onSelectShop={selectShop}
                onHoverShop={setHoveredId}
                places={places}
                selectedPlaceId={selectedPlace?.id ?? null}
                hoveredPlaceId={hoveredPlaceId}
                onSelectPlace={selectPlace}
                onHoverPlace={setHoveredPlaceId}
                minStrength={minLinkStrength}
                onMinStrengthChange={setMinLinkStrength}
                getGeoPositions={getGeoPositions}
                reducedMotion={reducedMotion}
                phase={themesPhase}
                onExited={handleThemesExited}
                recordedUnavailable={recordedUnavailable}
                onRetryRecorded={retryRecorded}
                renderCard={
                  canDock ? (shop) => renderShopCard(shop, "docked") : undefined
                }
                renderPlaceCard={
                  canDock
                    ? (place) => renderPlaceCard(place, "docked")
                    : undefined
                }
              />
            )}

            {/* Desktop: the selection's card, docked beside the rail; below
                the view switch when the map is too narrow for both. */}
            {dockedOpen && (
              <div
                className="pointer-events-none absolute inset-y-3 right-[5.5rem] z-20 flex max-w-[calc(100%-6.5rem)] flex-col @max-[44rem]:top-[4.5rem] pointer-coarse:right-24"
                style={{ width: DOCKED_CARD_WIDTH }}
              >
                <div className="pointer-events-auto max-h-full overflow-y-auto overscroll-contain rounded-xl">
                  {renderSelectionCard("docked")}
                </div>
              </div>
            )}

            {/* Bottom-left: the phone's list button, and artisans the map
                can't show; on phones, clear of the attribution's first,
                expanded line. */}
            {!sheetOpen && (
              <div className="pointer-events-none absolute bottom-9 left-3 z-10 flex max-w-[calc(100%-4rem)] flex-wrap items-end gap-2 md:bottom-3">
                <Button
                  type="button"
                  onClick={() => openList(null)}
                  className="pointer-events-auto h-9 rounded-full shadow-md md:hidden pointer-coarse:h-11"
                >
                  <List aria-hidden />
                  List ({filtered.length})
                </Button>
                {view === "geo" && unlocatedCount > 0 && (
                  <NotOnMapTray
                    count={unlocatedCount}
                    onOpen={showUnlocated}
                    className="pointer-events-auto"
                  />
                )}
              </div>
            )}
          </div>

          {/* Phone: the selection's sheet, over any view. */}
          {sheetOpen && (
            <MapBottomSheet
              label={`${selectionName} details`}
              snap={sheetSnap}
              onSnapChange={setSheetSnap}
              onClose={() => selectShop(null)}
              viewportHeight={viewportHeight}
              reducedMotion={reducedMotion}
            >
              {renderSelectionCard("sheet")}
            </MapBottomSheet>
          )}

          {/* Phone: list drawer */}
          <Drawer open={listOpen} onOpenChange={setListOpen}>
            <DrawerContent
              ref={listDrawerRef}
              className="artisan-map-focus h-[80dvh] max-h-[80dvh]"
              onOpenAutoFocus={(e) => {
                const target = listFocusRef.current;
                listFocusRef.current = null;
                if (!target) return;
                e.preventDefault();
                focusTarget(
                  listDrawerRef.current?.querySelector<HTMLElement>(
                    `#${target === "unlocated" ? UNLOCATED_ID : LIST_ID}`,
                  ) ?? null,
                  target === "unlocated",
                );
              }}
            >
              <DrawerHeader className="pb-2">
                <DrawerTitle>Artisans</DrawerTitle>
                <DrawerDescription className="sr-only">
                  Browse artisans and select one to see it on the map.
                </DrawerDescription>
              </DrawerHeader>
              <MapSidebar
                {...sidebarProps}
                onSelectShop={selectFromDrawer}
                hideControls
              />
            </DrawerContent>
          </Drawer>

          {/* Phone: filters drawer */}
          <Drawer open={filtersOpen} onOpenChange={setFiltersOpen}>
            <DrawerContent className="artisan-map-focus">
              <DrawerHeader className="pb-2">
                <DrawerTitle>Filter artisans</DrawerTitle>
                <DrawerDescription>
                  Choose how to shop, categories, artisan attributes, and
                  collaborators.
                </DrawerDescription>
              </DrawerHeader>
              <div
                data-vaul-no-drag
                className="min-h-0 flex-1 overflow-y-auto px-2"
              >
                <HowToShopFilter
                  selected={how}
                  onChange={setHow}
                  counts={howCounts}
                  className="px-2 pb-2"
                />
                <Separator className="my-2" />
                <h3 className="px-2 pt-3 pb-1 text-sm font-medium">Category</h3>
                <CategoryList {...categoryFilter} />
                <Separator className="my-2" />
                <h3 className="px-2 pt-1 pb-1 text-sm font-medium">
                  Attributes
                </h3>
                <AttributeChecklist
                  selected={attributes}
                  onToggle={toggleAttribute}
                  counts={attributeCounts}
                />
                <Separator className="my-2" />
                <h3 className="px-2 pt-1 pb-1 text-sm font-medium">
                  Collaborate
                </h3>
                <CollabFilterPanel {...collabProps} />
              </div>
              <DrawerFooter className="flex-row gap-2">
                {hasFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 pointer-coarse:h-11"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                )}
                <DrawerClose asChild>
                  <Button type="button" className="flex-1 pointer-coarse:h-11">
                    Show {filtered.length}{" "}
                    {filtered.length === 1 ? "artisan" : "artisans"}
                  </Button>
                </DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>
        </div>
      </div>
    </TooltipProvider>
  );
}

"use client";

import { useMemo, useState } from "react";
import { BarChart3, Info, MoreHorizontal, Share2 } from "lucide-react";
import { toast } from "sonner";

import type { MapStats } from "../_lib/map-stats";
import { findSector } from "~/lib/constants/shop-sectors";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";

import { BreakdownChart, toBreakdownRows } from "./attribute-breakdown-chart";
import { useMapSectors } from "./map-sectors-context";
import { useMapTheme } from "./map-style";

type MapStatsBarProps = {
  stats: MapStats;
  sectorCounts: Map<string, number>;
  selectedSectors: string[];
  /** Picking a sector bar behaves like selecting its chip. */
  onPickSector: (sector: string) => void;
  attributeCounts: Map<string, number>;
  selectedAttributes: string[];
  onToggleAttribute: (attribute: string, checked: boolean) => void;
  /**
   * The link "Share this view" copies: camera, filters and selection. A
   * function so the caller can first flush a pending (debounced) URL write.
   */
  getShareUrl: () => string;
  /** Opens the "About & data" panel. */
  onOpenAbout: () => void;
  className?: string;
};

type Tile = {
  key: Extract<keyof MapStats, string>;
  singular: string;
  plural: string;
};

const TILES: Tile[] = [
  { key: "artisans", singular: "Artisan", plural: "Artisans" },
  { key: "cities", singular: "City", plural: "Cities" },
  { key: "storefronts", singular: "Storefront", plural: "Storefronts" },
  { key: "products", singular: "Product", plural: "Products" },
  { key: "services", singular: "Service", plural: "Services" },
];

export function MapStatsBar({
  stats,
  sectorCounts,
  selectedSectors,
  onPickSector,
  attributeCounts,
  selectedAttributes,
  onToggleAttribute,
  getShareUrl,
  onOpenAbout,
  className,
}: MapStatsBarProps) {
  const theme = useMapTheme();
  const sectors = useMapSectors();
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const shareView = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      toast.success("Link to this view copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  const sectorRows = useMemo(
    () =>
      toBreakdownRows(sectorCounts, selectedSectors, (slug) => {
        const sector = findSector(sectors, slug);
        return { name: sector.name, color: sector.color[theme] };
      }),
    [sectorCounts, selectedSectors, sectors, theme],
  );
  const attributeRows = useMemo(
    () => toBreakdownRows(attributeCounts, selectedAttributes),
    [attributeCounts, selectedAttributes],
  );

  const plural = (n: number, one: string, many: string) =>
    n === 1 ? one : many;
  const summary = `${stats.artisans.toLocaleString()} ${plural(stats.artisans, "artisan", "artisans")} in ${stats.cities.toLocaleString()} ${plural(stats.cities, "city", "cities")}`;

  const breakdownBody = (
    <>
      <div className="mb-3">
        <h2 className="text-sm leading-none font-semibold">Breakdown</h2>
        <p className="text-muted-foreground mt-1 text-xs">
          Select a bar to filter
        </p>
      </div>
      <Tabs defaultValue="sectors">
        <TabsList className="w-full">
          <TabsTrigger value="sectors">Sectors</TabsTrigger>
          <TabsTrigger value="attributes">Attributes</TabsTrigger>
        </TabsList>
        <TabsContent value="sectors" className="max-h-[60vh] overflow-y-auto">
          <BreakdownChart
            rows={sectorRows}
            onPick={onPickSector}
            label="Filter by sector"
            emptyLabel="No sectors in this view"
          />
        </TabsContent>
        <TabsContent
          value="attributes"
          className="max-h-[60vh] overflow-y-auto"
        >
          <BreakdownChart
            rows={attributeRows}
            onPick={(id) =>
              onToggleAttribute(id, !selectedAttributes.includes(id))
            }
            label="Filter by artisan attribute"
            emptyLabel="No attributes in this view"
          />
        </TabsContent>
      </Tabs>
    </>
  );

  const popoverProps = {
    align: "end" as const,
    tabIndex: -1,
    // Focus the panel, not the chart's first keyboard button: that list
    // only becomes visible while focused, so auto-focus would reveal it.
    onOpenAutoFocus: (e: Event) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement | null)?.focus();
    },
    className: "w-80 max-w-[calc(100vw-2rem)] outline-none",
  };

  return (
    <section
      aria-label="Map summary"
      className={cn(
        "bg-background flex items-center gap-3 border-b px-4 py-2 sm:px-6 lg:px-8",
        className,
      )}
    >
      {/* Phone: one line and a menu. Desktop: tiles and three buttons. */}
      <p className="text-foreground min-w-0 flex-1 truncate text-sm font-medium sm:hidden">
        {summary}
      </p>

      <Popover open={breakdownOpen} onOpenChange={setBreakdownOpen}>
        <PopoverAnchor asChild>
          <div className="sm:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="focus-visible:outline-foreground size-11 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid]"
                  aria-label="More: breakdown, about and data, share view"
                >
                  <MoreHorizontal aria-hidden="true" />
                  <span className="sr-only">More</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem
                  className="min-h-11"
                  onSelect={() => setBreakdownOpen(true)}
                >
                  <BarChart3 aria-hidden="true" />
                  Breakdown
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={onOpenAbout}>
                  <Info aria-hidden="true" />
                  About &amp; data
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="min-h-11"
                  onSelect={() => void shareView()}
                >
                  <Share2 aria-hidden="true" />
                  Share view
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </PopoverAnchor>
        <PopoverContent
          {...popoverProps}
          className="w-80 max-w-[calc(100vw-2rem)] outline-none sm:hidden"
        >
          {breakdownBody}
        </PopoverContent>
      </Popover>

      <div className="hidden min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none] sm:flex [&::-webkit-scrollbar]:hidden">
        {TILES.map((tile, i) => {
          const value = stats[tile.key];
          return (
            <div
              key={tile.key}
              className={cn(
                "flex shrink-0 items-baseline gap-1.5 pr-3 whitespace-nowrap sm:pr-5",
                i > 0 && "border-border border-l pl-3 sm:pl-5",
              )}
            >
              <span className="text-foreground text-base font-semibold tabular-nums">
                {value.toLocaleString()}
              </span>
              <span className="text-muted-foreground text-xs">
                {value === 1 ? tile.singular : tile.plural}
              </span>
            </div>
          );
        })}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="focus-visible:outline-foreground hidden shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid] sm:inline-flex"
        aria-label="About this map and data download"
        onClick={onOpenAbout}
      >
        <Info aria-hidden="true" />
        About &amp; data
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="focus-visible:outline-foreground hidden shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid] sm:inline-flex"
        aria-label="Share this view (copies a link)"
        onClick={() => void shareView()}
      >
        <Share2 aria-hidden="true" />
        Share view
      </Button>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="focus-visible:outline-foreground hidden shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid] sm:inline-flex"
            aria-label="Sector and attribute breakdown"
          >
            <BarChart3 aria-hidden="true" />
            Breakdown
          </Button>
        </PopoverTrigger>
        <PopoverContent {...popoverProps}>{breakdownBody}</PopoverContent>
      </Popover>
    </section>
  );
}

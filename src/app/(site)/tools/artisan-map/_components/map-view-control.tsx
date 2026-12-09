"use client";

import { useId } from "react";

import type { MapShop } from "../_lib/types";
import type { MapView } from "../_lib/url-state";
import { cn } from "~/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { formatShipsTo } from "../_lib/reach";
import { SectorDot } from "./sector-chips";

const VIEWS: { value: MapView; label: string }[] = [
  { value: "geo", label: "Map" },
  { value: "themes", label: "Connections" },
  { value: "shipping", label: "Shipping" },
];

const isMapView = (value: string): value is MapView =>
  VIEWS.some((view) => view.value === value);

/** Solid surface shared by the controls floating over the map. */
export const MAP_PANEL_CLASS =
  "bg-card text-card-foreground rounded-lg border shadow-md";

/** "Show: Map | Connections | Shipping", the map area's one view switch. */
export function MapViewControl({
  value,
  onChange,
  className,
}: {
  value: MapView;
  onChange: (next: MapView) => void;
  className?: string;
}) {
  const labelId = useId();
  return (
    <div
      className={cn(MAP_PANEL_CLASS, "flex items-center gap-2 p-1", className)}
    >
      <span id={labelId} className="pl-1.5 text-xs font-medium sm:text-sm">
        Show
      </span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        aria-labelledby={labelId}
        value={value}
        // Radix sends "" when the active item is clicked again; keep it.
        onValueChange={(next) => {
          if (isMapView(next)) onChange(next);
        }}
        className="bg-background"
      >
        {VIEWS.map((view) => (
          <ToggleGroupItem
            key={view.value}
            value={view.value}
            className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-8 px-2.5 text-xs sm:text-sm pointer-coarse:h-11 pointer-coarse:px-3"
          >
            {view.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/**
 * Shipping view with a shop selected: says the map shows only that shop's
 * reach, with a way back to every shop's.
 */
export function CoverageFocusChip({
  shop,
  onShowAll,
  className,
}: {
  shop: MapShop;
  onShowAll: () => void;
  className?: string;
}) {
  const ships = formatShipsTo(shop.reach.shipsTo) !== null;
  return (
    <div
      role="status"
      className={cn(
        "bg-card text-card-foreground flex h-9 max-w-full items-center gap-2 rounded-full border pr-1 pl-3 text-sm shadow-md pointer-coarse:h-11 pointer-coarse:pr-0",
        className,
      )}
    >
      <SectorDot sector={shop.sector} />
      <span className="min-w-0 truncate">
        {ships ? "Where " : ""}
        <span className="font-semibold">{shop.name}</span>
        {ships ? " ships" : " doesn't list a shipping area"}
      </span>
      <button
        type="button"
        onClick={onShowAll}
        className="hover:bg-secondary text-primary h-7 shrink-0 rounded-full px-2.5 font-semibold pointer-coarse:h-11 pointer-coarse:px-3"
      >
        All shops
      </button>
    </div>
  );
}

/**
 * Shipping view with nothing to shade: says why the map is blank, so an
 * empty view doesn't read as broken.
 */
export function CoverageEmptyNote({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        MAP_PANEL_CLASS,
        "text-muted-foreground max-w-xs px-3 py-2 text-sm",
        className,
      )}
    >
      <span className="text-card-foreground font-semibold">
        No shipping areas yet.
      </span>{" "}
      None of the shops in these results list where they ship.
    </div>
  );
}

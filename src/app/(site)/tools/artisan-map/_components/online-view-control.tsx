"use client";

import { useId } from "react";

import type { OnlineView } from "../_lib/reach";
import type { MapShop } from "../_lib/types";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { formatShipsTo, ONLINE_VIEWS } from "../_lib/reach";
import { SectorDot } from "./sector-chips";

const isOnlineView = (value: string): value is OnlineView =>
  ONLINE_VIEWS.some((view) => view.value === value);

/**
 * "Online shops: Side panel | Map icon | Ships-to map". Phase 1 shows all
 * three ways of placing online-only shops so the group can compare them live;
 * the "Preview" badge says this switch is temporary.
 */
export function OnlineViewControl({
  value,
  onChange,
  className,
}: {
  value: OnlineView;
  onChange: (next: OnlineView) => void;
  className?: string;
}) {
  const labelId = useId();
  return (
    <div
      className={cn(
        "bg-card/95 text-card-foreground flex flex-col gap-1.5 rounded-lg border p-1.5 shadow-md backdrop-blur sm:flex-row sm:items-center sm:gap-2",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 px-1">
        <span id={labelId} className="text-xs font-semibold">
          Online shops
        </span>
        <Badge
          variant="outline"
          className="text-muted-foreground px-1.5 py-0 text-[10px] font-medium tracking-wide uppercase"
        >
          Preview
        </Badge>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        aria-labelledby={labelId}
        value={value}
        // Radix sends "" when the active item is clicked again; keep it.
        onValueChange={(next) => {
          if (isOnlineView(next)) onChange(next);
        }}
        className="bg-background"
      >
        {ONLINE_VIEWS.map((view) => (
          <ToggleGroupItem
            key={view.value}
            value={view.value}
            className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-7 px-2.5 text-xs"
          >
            {view.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/**
 * In the ships-to view with a shop selected: says the map shows only that
 * shop's reach, with a way back to the totals.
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
        "bg-card/95 text-card-foreground flex h-8 max-w-full items-center gap-2 rounded-full border pr-1 pl-3 text-xs shadow-md backdrop-blur",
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
        className="hover:bg-secondary focus-visible:ring-ring/50 text-primary shrink-0 rounded-full px-2 py-1 font-semibold outline-none focus-visible:ring-[3px]"
      >
        Show all
      </button>
    </div>
  );
}

/**
 * Ships-to map with nothing to shade: says why the map is blank, so an empty
 * view doesn't read as broken.
 */
export function CoverageEmptyNote({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "bg-card/95 text-muted-foreground max-w-xs rounded-lg border px-3 py-2 text-xs shadow-md backdrop-blur",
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

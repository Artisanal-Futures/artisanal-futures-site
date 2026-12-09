"use client";

import { useId } from "react";

import type { MapView } from "../_lib/url-state";
import { cn } from "~/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

const VIEWS: { value: MapView; label: string }[] = [
  { value: "geo", label: "Map" },
  { value: "themes", label: "Connections" },
];

const isMapView = (value: string): value is MapView =>
  VIEWS.some((view) => view.value === value);

/** "Arrange by: Map | Connections", styled like `OnlineViewControl`. */
export function ArrangeByControl({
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
      className={cn(
        "bg-card/95 text-card-foreground flex items-center gap-2 rounded-lg border p-1.5 shadow-md backdrop-blur",
        className,
      )}
    >
      <span id={labelId} className="px-1 text-xs font-semibold">
        Arrange by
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
            className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-7 px-2.5 text-xs"
          >
            {view.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

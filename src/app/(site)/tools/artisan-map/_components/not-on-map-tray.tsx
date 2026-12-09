"use client";

import { MapPinOff } from "lucide-react";

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";

/**
 * "N not on the map": artisans in the results with no map location. Opens the
 * list at its "Location not listed" group, so they aren't silently missing.
 */
export function NotOnMapTray({
  count,
  onOpen,
  className,
}: {
  /** At least 1; render nothing for 0. */
  count: number;
  onOpen: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onOpen}
      className={cn(
        "bg-card hover:bg-secondary h-9 rounded-full shadow-md pointer-coarse:h-11",
        className,
      )}
    >
      <MapPinOff aria-hidden />
      {count} not on the map
    </Button>
  );
}

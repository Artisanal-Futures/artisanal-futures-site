"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import { AlertCircle, Layers, Loader2 } from "lucide-react";

import type { BoundaryLayerId } from "../_lib/boundaries";
import type { BoundaryStatus } from "./boundary-overlay";
import { cn } from "~/lib/utils";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Separator } from "~/components/ui/separator";

import {
  BOUNDARY_LAYER_IDS,
  BOUNDARY_LAYERS,
  isBoundaryLayer,
} from "../_lib/boundaries";
import { MapIconButton } from "./map-icon-button";

const NONE = "none";

/**
 * The map's "Layers" button, last in the right rail: pick one Detroit
 * boundary overlay, or none, turn shops' service areas on or off, and read
 * the map key.
 */
export function MapLayersControl({
  value,
  onChange,
  status,
  serviceAreas = false,
  onServiceAreasChange,
  mapKey,
  onOpenChange,
  className,
}: {
  value: BoundaryLayerId | null;
  onChange: (layer: BoundaryLayerId | null) => void;
  /** Load state of the active layer's file. */
  status: BoundaryStatus;
  /** Service-area circles on; the checkbox shows when it can be changed. */
  serviceAreas?: boolean;
  onServiceAreasChange?: (on: boolean) => void;
  /** The map key, listed under the layers. */
  mapKey?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const active = value ? BOUNDARY_LAYERS[value] : null;
  const label = [active?.label, serviceAreas ? "service areas" : null]
    .filter(Boolean)
    .join(" and ");

  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <MapIconButton
          label="Layers and map key"
          aria-label={
            label
              ? `Layers and map key, showing ${label}`
              : "Layers and map key"
          }
          className={cn(
            "relative",
            (active ?? serviceAreas) && "bg-secondary",
            className,
          )}
        >
          <Layers className="size-4" aria-hidden />
          {(active ?? serviceAreas) && (
            <span
              aria-hidden
              className={cn(
                "border-card absolute -top-1 -right-1 size-2.5 rounded-full border-2",
                active && status === "error" ? "bg-destructive" : "bg-primary",
              )}
            />
          )}
        </MapIconButton>
      </PopoverTrigger>
      <PopoverContent
        side="left"
        align="start"
        collisionPadding={12}
        // Solid card; the scoped focus ring reaches it through the class.
        className="artisan-map-focus max-h-(--radix-popover-content-available-height) w-72 overflow-y-auto overscroll-contain"
      >
        {onServiceAreasChange && (
          <>
            <h2 className="text-sm leading-none font-semibold">Shops</h2>
            <div className="mt-3 flex items-start gap-2 pointer-coarse:min-h-11">
              <Checkbox
                id={`${id}-areas`}
                checked={serviceAreas}
                onCheckedChange={(checked) =>
                  onServiceAreasChange(checked === true)
                }
                aria-describedby={`${id}-areas-hint`}
                className="mt-px"
              />
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor={`${id}-areas`}
                  className="font-normal pointer-coarse:min-h-6"
                >
                  Service areas
                </Label>
                <p
                  id={`${id}-areas-hint`}
                  className="text-muted-foreground text-xs"
                >
                  How far shops travel to customers. Overlaps show where
                  you&apos;re covered by several.
                </p>
              </div>
            </div>
            <Separator className="my-3" />
          </>
        )}
        <h2 className="text-sm leading-none font-semibold">Boundaries</h2>
        <p className="text-muted-foreground mt-1 mb-3 text-xs">
          Overlay Detroit civic areas under the pins.
        </p>
        <RadioGroup
          aria-label="Boundary layer"
          value={value ?? NONE}
          onValueChange={(next) =>
            onChange(isBoundaryLayer(next) ? next : null)
          }
          className="gap-2"
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value={NONE} id={`${id}-${NONE}`} />
            <Label
              htmlFor={`${id}-${NONE}`}
              className="font-normal pointer-coarse:min-h-11 pointer-coarse:flex-1"
            >
              None
            </Label>
          </div>
          {BOUNDARY_LAYER_IDS.map((layerId) => (
            <div key={layerId} className="flex items-center gap-2">
              <RadioGroupItem value={layerId} id={`${id}-${layerId}`} />
              <Label
                htmlFor={`${id}-${layerId}`}
                className="font-normal pointer-coarse:min-h-11 pointer-coarse:flex-1"
              >
                {BOUNDARY_LAYERS[layerId].label}
              </Label>
            </div>
          ))}
        </RadioGroup>

        <div aria-live="polite" className="text-xs">
          {active && status === "loading" && (
            <p className="text-muted-foreground mt-3 flex items-center gap-1.5">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Loading {active.label.toLowerCase()}…
            </p>
          )}
          {active && status === "error" && (
            <p className="bg-destructive/10 text-foreground mt-3 flex gap-1.5 rounded-md p-2">
              <AlertCircle
                className="text-destructive mt-px size-3.5 shrink-0"
                aria-hidden
              />
              <span>
                {active.label} aren&apos;t available right now. The rest of the
                map still works.
              </span>
            </p>
          )}
          {active && status === "ready" && (
            <p className="text-muted-foreground mt-3">
              Source:{" "}
              <a
                href={active.source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground underline underline-offset-2"
              >
                {active.source.name}
              </a>{" "}
              ({active.license})
            </p>
          )}
        </div>

        {mapKey && (
          <>
            <Separator className="my-3" />
            <h2 className="mb-3 text-sm leading-none font-semibold">Map key</h2>
            {mapKey}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

"use client";

import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

/** A map rail button: 32px for a mouse, 44px on touch screens. */
export const MAP_RAIL_BUTTON_CLASS =
  "border-border bg-card text-foreground hover:bg-secondary size-8 rounded-md border shadow-sm pointer-coarse:size-11";

type MapIconButtonProps = ComponentProps<typeof Button> & {
  /** Shown in the tooltip; also the accessible name unless `aria-label` is set. */
  label: string;
  tooltipSide?: ComponentProps<typeof TooltipContent>["side"];
};

/**
 * An icon-only map control whose meaning shows in a tooltip on hover and on
 * keyboard focus (`title` never shows on focus or touch). Spreads its props
 * onto the button, so it can sit inside another `asChild` trigger.
 */
export function MapIconButton({
  label,
  tooltipSide = "left",
  className,
  "aria-label": ariaLabel,
  ...props
}: MapIconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          {...props}
          aria-label={ariaLabel ?? label}
          className={cn(MAP_RAIL_BUTTON_CLASS, className)}
        />
      </TooltipTrigger>
      <TooltipContent side={tooltipSide}>{label}</TooltipContent>
    </Tooltip>
  );
}

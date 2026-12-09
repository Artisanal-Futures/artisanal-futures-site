"use client";

import type { MouseEvent } from "react";

import { cn } from "~/lib/utils";

const LINK_CLASS =
  "bg-card text-foreground sr-only rounded-md border px-3 py-2 text-sm font-medium shadow-md focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50";

/** The closest ancestor that scrolls vertically. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

/**
 * Focuses `el`, making it focusable first if it isn't. With `toTop`, its
 * scrolling container (only) scrolls it to the top, so the page stays put.
 */
export function focusTarget(el: HTMLElement | null, toTop = false) {
  if (!el) return;
  if (!el.hasAttribute("tabindex") && el.tabIndex < 0) {
    el.setAttribute("tabindex", "-1");
  }
  const parent = toTop ? scrollParent(el) : null;
  if (parent) {
    parent.scrollTop +=
      el.getBoundingClientRect().top - parent.getBoundingClientRect().top;
  }
  el.focus({ preventScroll: !!parent });
}

/**
 * "Skip to map" and "Skip to artisan list", first in the tool's tab order and
 * hidden until focused.
 */
export function MapSkipLinks({
  mapTargetId,
  listTargetId,
  onSkipToList,
  className,
}: {
  /** The map area; its first control is the view switch. */
  mapTargetId: string;
  listTargetId: string;
  /** Replaces the jump to the list (the phone opens its list drawer). */
  onSkipToList?: () => void;
  className?: string;
}) {
  const skip = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    focusTarget(document.getElementById(id));
  };

  return (
    <div className={cn("contents", className)}>
      <a
        href={`#${mapTargetId}`}
        onClick={(e) => skip(e, mapTargetId)}
        className={LINK_CLASS}
      >
        Skip to map
      </a>
      <a
        href={`#${listTargetId}`}
        onClick={(e) => {
          if (onSkipToList) {
            e.preventDefault();
            onSkipToList();
          } else skip(e, listTargetId);
        }}
        className={LINK_CLASS}
      >
        Skip to artisan list
      </a>
    </div>
  );
}

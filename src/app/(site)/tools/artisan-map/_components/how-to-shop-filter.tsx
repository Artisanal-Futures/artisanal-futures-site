"use client";

import type { LucideIcon } from "lucide-react";
import { useId } from "react";
import { Car, Package, Store } from "lucide-react";

import type { HowToShop } from "../_lib/reach";
import { cn } from "~/lib/utils";

import { HOW_TO_SHOP } from "../_lib/reach";

const ICONS: Record<HowToShop, LucideIcon> = {
  visit: Store,
  local: Car,
  ships: Package,
};

const chipClass =
  "focus-visible:ring-ring/50 focus-visible:border-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px]";

/** Toggles `value` in or out, keeping `HOW_TO_SHOP` order. */
function toggleHow(selected: readonly HowToShop[], value: HowToShop) {
  const next = selected.includes(value)
    ? selected.filter((v) => v !== value)
    : [...selected, value];
  return HOW_TO_SHOP.map((o) => o.value).filter((v) => next.includes(v));
}

/**
 * "How to shop": visit in person, comes to you, or ships. Multi-select chips
 * with counts; nothing selected means every shop. Used in the desktop sidebar
 * and the mobile filters drawer.
 */
export function HowToShopFilter({
  selected,
  onChange,
  counts,
  className,
}: {
  selected: readonly HowToShop[];
  onChange: (next: HowToShop[]) => void;
  /** Shops matching each option under the other filters. */
  counts: Record<HowToShop, number>;
  className?: string;
}) {
  const headingId = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <p
        id={headingId}
        className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
      >
        How to shop
      </p>
      <div
        role="group"
        aria-labelledby={headingId}
        className="flex flex-wrap gap-1.5"
      >
        {HOW_TO_SHOP.map(({ value, label }) => {
          const Icon = ICONS[value];
          const isOn = selected.includes(value);
          const count = counts[value];
          return (
            <button
              key={value}
              type="button"
              aria-pressed={isOn}
              aria-label={`${label}, ${count} ${count === 1 ? "artisan" : "artisans"}`}
              onClick={() => onChange(toggleHow(selected, value))}
              className={cn(
                chipClass,
                isOn
                  ? "border-foreground/40 bg-secondary text-foreground"
                  : "border-border text-foreground hover:bg-secondary/60",
              )}
            >
              <Icon
                className={cn(
                  "size-3.5",
                  isOn ? "text-foreground" : "text-muted-foreground",
                )}
                aria-hidden
              />
              {label}
              <span
                className={cn(
                  "text-muted-foreground tabular-nums",
                  count === 0 && !isOn && "opacity-60",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

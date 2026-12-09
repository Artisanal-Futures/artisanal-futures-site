"use client";

import { useId } from "react";
import { X } from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export type FilterChecklistProps<T extends string> = {
  options: readonly T[];
  selected: readonly T[];
  onToggle: (option: T, checked: boolean) => void;
  /** Matches per option under the other active filters. */
  counts?: Map<T, number>;
  /** Names the group for assistive tech, e.g. "Can offer". */
  label?: string;
};

/** Multi-select checkboxes with facet counts; zero-count rows are muted. */
export function FilterChecklist<T extends string>({
  options,
  selected,
  onToggle,
  counts,
  label,
}: FilterChecklistProps<T>) {
  const uid = useId();
  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className="flex flex-col gap-1"
    >
      {options.map((option, i) => {
        const id = `${uid}-${i}`;
        const isSelected = selected.includes(option);
        const count = counts?.get(option);
        return (
          <div
            key={option}
            className="hover:bg-accent hover:[&_.text-muted-foreground]:text-foreground/80 flex items-center gap-2.5 rounded-md px-2 py-2 pointer-coarse:min-h-11"
          >
            <Checkbox
              id={id}
              className="focus-visible:outline-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-style:solid]"
              checked={isSelected}
              onCheckedChange={(checked) => onToggle(option, checked === true)}
            />
            <Label
              htmlFor={id}
              className={cn(
                "flex-1 cursor-pointer self-stretch text-sm pointer-coarse:min-h-11 pointer-coarse:items-center",
                count === 0 && !isSelected && "text-muted-foreground",
              )}
            >
              {option}
            </Label>
            {count !== undefined && (
              <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                {count}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Active filter chips
// ---------------------------------------------------------------------------

export type ActiveFilterChip = {
  key: string;
  label: string;
  onRemove: () => void;
};

/** Removable chips for the filters currently narrowing the list. */
export function ActiveFilterChips({ chips }: { chips: ActiveFilterChip[] }) {
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Active filters">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Badge
            variant="secondary"
            className="gap-0.5 pr-0.5 pointer-coarse:py-0 pointer-coarse:pr-0"
          >
            {chip.label}
            <button
              type="button"
              aria-label={`Remove filter: ${chip.label}`}
              onClick={chip.onRemove}
              className="focus-visible:outline-foreground hover:bg-foreground/10 inline-flex size-5 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:size-11"
            >
              <X className="size-3" aria-hidden />
            </button>
          </Badge>
        </li>
      ))}
    </ul>
  );
}

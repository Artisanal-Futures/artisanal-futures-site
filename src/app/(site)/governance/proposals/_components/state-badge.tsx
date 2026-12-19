import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Hourglass,
} from "lucide-react";

import type { DisplayState } from "~/lib/governance/display-state";
import { displayStateLabel } from "~/lib/governance/display-state";
import { cn } from "~/lib/utils";

const STYLES: Record<
  DisplayState,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  not_answered: {
    icon: CircleDashed,
    className: "border-border text-foreground",
  },
  evaluating: {
    icon: Hourglass,
    className:
      "border-amber-700 text-amber-900 dark:border-amber-400 dark:text-amber-100",
  },
  accepted: {
    icon: CircleCheck,
    className:
      "border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-100",
  },
  rejected: {
    icon: CircleX,
    className:
      "border-red-700 text-red-900 dark:border-red-400 dark:text-red-100",
  },
  withdrawn: {
    icon: CircleSlash,
    className: "border-border text-muted-foreground",
  },
};

export function StateBadge({
  state,
  className,
}: {
  state: DisplayState;
  className?: string;
}) {
  const { icon: Icon, className: stateClass } = STYLES[state];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium",
        stateClass,
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {displayStateLabel(state)}
    </span>
  );
}

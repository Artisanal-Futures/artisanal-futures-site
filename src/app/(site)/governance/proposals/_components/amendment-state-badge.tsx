import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Hourglass,
} from "lucide-react";

import type { AmendmentState } from "~/lib/governance/constants";
import { amendmentStateLabel } from "~/lib/governance/amendments";
import { cn } from "~/lib/utils";

const STYLES: Record<
  AmendmentState,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  DRAFT: { icon: CircleDashed, className: "border-border text-foreground" },
  EVALUATING: {
    icon: Hourglass,
    className:
      "border-amber-700 text-amber-900 dark:border-amber-400 dark:text-amber-100",
  },
  ACCEPTED: {
    icon: CircleCheck,
    className:
      "border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-100",
  },
  REJECTED: {
    icon: CircleX,
    className: "border-red-700 text-red-900 dark:border-red-400 dark:text-red-100",
  },
  WITHDRAWN: { icon: CircleSlash, className: "border-border text-muted-foreground" },
};

export function AmendmentStateBadge({
  state,
  className,
}: {
  state: AmendmentState;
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
      {amendmentStateLabel(state)}
    </span>
  );
}

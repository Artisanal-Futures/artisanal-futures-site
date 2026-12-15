import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  Loader,
  PauseCircle,
} from "lucide-react";

import type { ImplementationStatus } from "~/lib/governance/implementation";
import {
  implementationStatusLabel,
  progressLabel,
} from "~/lib/governance/implementation";
import { cn } from "~/lib/utils";

const STYLES: Record<
  ImplementationStatus,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  NOT_STARTED: {
    icon: CircleDashed,
    className: "border-border text-foreground",
  },
  IN_PROGRESS: {
    icon: Loader,
    className:
      "border-sky-700 text-sky-900 dark:border-sky-400 dark:text-sky-100",
  },
  PAUSED: {
    icon: PauseCircle,
    className:
      "border-amber-700 text-amber-900 dark:border-amber-400 dark:text-amber-100",
  },
  COMPLETED: {
    icon: CircleCheck,
    className:
      "border-emerald-700 text-emerald-900 dark:border-emerald-400 dark:text-emerald-100",
  },
  CANCELLED: {
    icon: CircleSlash,
    className: "border-border text-muted-foreground",
  },
};

export function ImplementationStatusBadge({
  status,
  className,
}: {
  status: ImplementationStatus;
  className?: string;
}) {
  const { icon: Icon, className: tone } = STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium",
        tone,
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {implementationStatusLabel(status)}
    </span>
  );
}

export function ImplementationProgress({
  progress,
  className,
}: {
  progress: number;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label="Implementation progress"
        className="bg-muted h-2.5 w-full overflow-hidden rounded-full"
      >
        <div
          className="bg-primary h-full rounded-full"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="text-muted-foreground text-sm">{progressLabel(progress)}</p>
    </div>
  );
}

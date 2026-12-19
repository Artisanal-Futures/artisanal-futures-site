import type { GovernancePhase } from "~/lib/governance/constants";
import { GOVERNANCE_PHASES } from "~/lib/governance/constants";
import { formatDateRange } from "~/lib/governance/dates";
import { phaseIndex, phaseLabel } from "~/lib/governance/phase-rules";
import { cn } from "~/lib/utils";

type PhaseDates = {
  collectingStartsAt: Date | null;
  collectingEndsAt: Date | null;
  supportingStartsAt: Date | null;
  supportingEndsAt: Date | null;
  evaluatingStartsAt: Date | null;
  evaluatingEndsAt: Date | null;
};

const PUBLIC_PHASES = GOVERNANCE_PHASES.filter((p) => p !== "DRAFT");

function rangeFor(phase: GovernancePhase, dates: PhaseDates) {
  switch (phase) {
    case "COLLECTING":
      return formatDateRange(dates.collectingStartsAt, dates.collectingEndsAt);
    case "SUPPORTING":
      return formatDateRange(dates.supportingStartsAt, dates.supportingEndsAt);
    case "EVALUATING":
      return formatDateRange(dates.evaluatingStartsAt, dates.evaluatingEndsAt);
    default:
      return null;
  }
}

type Props = {
  phase: GovernancePhase;
  dates: PhaseDates;
  className?: string;
};

export function PhaseStepper({ phase, dates, className }: Props) {
  const current = phaseIndex(phase);

  return (
    <ol
      aria-label="Process phases"
      className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", className)}
    >
      {PUBLIC_PHASES.map((p, i) => {
        const index = phaseIndex(p);
        const isCurrent = p === phase;
        const isDone = index < current;
        const range = rangeFor(p, dates);
        return (
          <li
            key={p}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "rounded-lg border p-4",
              isCurrent && "border-primary bg-primary/5 border-2",
            )}
          >
            <p className="text-muted-foreground text-sm">
              Step {i + 1}
              {isCurrent && " · Current"}
              {isDone && " · Done"}
            </p>
            <p className={cn("font-medium", isCurrent && "font-semibold")}>
              {phaseLabel(p)}
            </p>
            {range && (
              <p className="text-muted-foreground mt-1 text-sm">{range}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

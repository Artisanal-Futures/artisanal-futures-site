import { cn } from "~/lib/utils";

const STEPS = ["Create", "Compare", "Complete", "Publish"] as const;
export type WizardStep = (typeof STEPS)[number];

export function WizardSteps({ current }: { current: WizardStep }) {
  const currentIndex = STEPS.indexOf(current);
  return (
    <ol
      aria-label="Proposal steps"
      className="flex flex-wrap gap-x-6 gap-y-2 text-sm"
    >
      {STEPS.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = index < currentIndex;
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "flex items-center gap-2",
              isCurrent ? "text-foreground font-semibold" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-7 items-center justify-center rounded-full border text-sm",
                isCurrent && "border-primary bg-primary text-primary-foreground",
                isDone && "border-foreground",
              )}
              aria-hidden
            >
              {index + 1}
            </span>
            {step}
            {isDone && <span className="sr-only">(done)</span>}
          </li>
        );
      })}
    </ol>
  );
}

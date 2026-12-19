"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { GovernancePhase } from "~/lib/governance/constants";
import { GOVERNANCE_PHASES } from "~/lib/governance/constants";
import {
  canTransition,
  nextPhase,
  phaseDescription,
  phaseLabel,
} from "~/lib/governance/phase-rules";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

type Props = {
  processId: string;
  phase: GovernancePhase;
  publishedCount: number;
};

export function PhasePanel({ processId, phase, publishedCount }: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const [target, setTarget] = useState<GovernancePhase | null>(null);

  const setPhase = api.governance.process.setPhase.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      setTarget(null);
      void utils.governance.process.invalidate();
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const next = nextPhase(phase);
  const otherPhases = GOVERNANCE_PHASES.filter(
    (p) => p !== next && canTransition(phase, p, { publishedCount }).ok,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Phase</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-1">
          <p className="text-base font-medium">{phaseLabel(phase)}</p>
          <p className="text-muted-foreground text-sm">
            {phaseDescription(phase)}
          </p>
        </div>

        <ol className="flex flex-wrap gap-2" aria-label="Process phases">
          {GOVERNANCE_PHASES.map((p, index) => (
            <li
              key={p}
              aria-current={p === phase ? "step" : undefined}
              className={cn(
                "rounded-md border px-3 py-2 text-sm",
                p === phase
                  ? "border-primary bg-primary/10 text-foreground font-semibold"
                  : "text-muted-foreground",
              )}
            >
              {index + 1}. {phaseLabel(p)}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-end gap-4">
          {next && (
            <Button
              type="button"
              className="h-11"
              onClick={() => setTarget(next)}
            >
              Advance to {phaseLabel(next)}
            </Button>
          )}

          {otherPhases.length > 0 && (
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="move-phase">Move to another phase</Label>
              <Select
                value=""
                onValueChange={(value) => setTarget(value as GovernancePhase)}
              >
                <SelectTrigger id="move-phase" className="h-11 min-w-56">
                  <SelectValue placeholder="Choose a phase" />
                </SelectTrigger>
                <SelectContent>
                  {otherPhases.map((p) => (
                    <SelectItem key={p} value={p}>
                      {phaseLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {publishedCount > 0 && (
          <p className="text-muted-foreground text-sm">
            This process has published proposals, so it can no longer go back to
            draft.
          </p>
        )}
      </CardContent>

      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Move to {target ? phaseLabel(target) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {target ? phaseDescription(target) : ""} Participants will see the
              change right away.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={setPhase.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={setPhase.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (target) setPhase.mutate({ id: processId, phase: target });
              }}
            >
              {setPhase.isPending ? "Saving" : "Change phase"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

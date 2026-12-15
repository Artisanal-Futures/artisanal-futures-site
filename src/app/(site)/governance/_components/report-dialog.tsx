"use client";

import { useId, useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";

import type { ReportReason } from "~/lib/governance/constants";
import { REPORT_REASONS } from "~/lib/governance/constants";
import { REPORT_REASON_LABELS } from "~/lib/governance/moderation";
import { cn } from "~/lib/utils";
import { REPORT_DETAILS_MAX } from "~/lib/validators/governance-moderation";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Textarea } from "~/components/ui/textarea";

type ReportTarget =
  | { proposalId: string }
  | { commentId: string }
  | { meetingId: string };

type Props = {
  target: ReportTarget;
  /** What is being reported, for the button label and dialog title. */
  noun: "proposal" | "comment" | "meeting";
  canReport: boolean;
  alreadyReported: boolean;
  className?: string;
};

/**
 * Report control. Renders nothing for people who cannot report (signed out,
 * guests, authors) and a plain note once the viewer has reported.
 */
export function ReportDialog({
  target,
  noun,
  canReport,
  alreadyReported,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(alreadyReported);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const detailsId = useId();
  const errorId = useId();

  const report = api.governance.moderation.report.useMutation({
    onSuccess: (result) => {
      setReported(true);
      setOpen(false);
      toast.success(result.message);
    },
    onError: (err) => {
      if (err.data?.code === "CONFLICT") {
        setReported(true);
        setOpen(false);
      }
      toast.error(err.message);
    },
  });

  if (reported) {
    return (
      <p className={cn("text-muted-foreground py-2 text-sm", className)}>
        You reported this {noun}.
      </p>
    );
  }
  if (!canReport) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    setError(null);
    report.mutate({ target, reason, details: details.trim() || undefined });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={cn("text-muted-foreground h-11", className)}
        >
          <Flag className="mr-1 size-4" aria-hidden />
          Report
          <span className="sr-only"> this {noun}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Report this {noun}</DialogTitle>
            <DialogDescription>
              Moderators review every report. Content reported by several people
              is hidden until they do.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="space-y-3">
            <legend className="mb-2 font-medium">Reason</legend>
            <RadioGroup
              value={reason}
              onValueChange={(value) => {
                setReason(value as ReportReason);
                setError(null);
              }}
              aria-invalid={!!error}
              aria-describedby={error ? errorId : undefined}
            >
              {REPORT_REASONS.map((value) => {
                const id = `${detailsId}-${value}`;
                return (
                  <div key={value} className="flex items-start gap-3">
                    <RadioGroupItem value={value} id={id} className="mt-1" />
                    <Label htmlFor={id} className="block min-h-11 font-normal">
                      <span className="block font-medium">
                        {REPORT_REASON_LABELS[value].label}
                      </span>
                      <span className="text-muted-foreground block text-sm">
                        {REPORT_REASON_LABELS[value].description}
                      </span>
                    </Label>
                  </div>
                );
              })}
            </RadioGroup>
            {error && (
              <p id={errorId} className="text-destructive text-sm">
                {error}
              </p>
            )}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor={detailsId}>Anything moderators should know?</Label>
            <Textarea
              id={detailsId}
              value={details}
              maxLength={REPORT_DETAILS_MAX}
              onChange={(event) => setDetails(event.target.value)}
              rows={3}
            />
            <p className="text-muted-foreground text-sm">
              Optional. {REPORT_DETAILS_MAX - details.length} characters left.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="h-11" disabled={report.isPending}>
              {report.isPending ? "Sending report" : "Send report"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

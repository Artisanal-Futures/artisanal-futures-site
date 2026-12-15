"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addDays,
  setHours,
  setMilliseconds,
  setMinutes,
  setSeconds,
} from "date-fns";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDate } from "~/lib/governance/dates";
import {
  RATIFICATION_WINDOW,
  validateClosesAt,
} from "~/lib/governance/ratification";
import { RATIFICATION_CANCEL_REASON_MAX } from "~/lib/validators/governance-ratification";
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
import { Form } from "~/components/ui/form";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { DateTimeFormField } from "~/components/inputs/date-time-form-field";
import {
  outcomeSentence,
  RatificationBadge,
  RatificationSummaryBlock,
} from "~/app/(site)/governance/proposals/_components/ratification-parts";

export type RatificationAdminData =
  RouterOutputs["governance"]["ratification"]["forProposal"];

function defaultClosesAt() {
  return setMilliseconds(
    setSeconds(
      setMinutes(
        setHours(addDays(new Date(), RATIFICATION_WINDOW.defaultDays), 18),
        0,
      ),
      0,
    ),
    0,
  );
}

export function RatificationPanel({
  proposalId,
  processId,
  initialData,
}: {
  proposalId: string;
  processId: string;
  initialData: RatificationAdminData;
}) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data = initialData } =
    api.governance.ratification.forProposal.useQuery(
      { proposalId },
      { initialData },
    );
  const { latest, history, staff } = data;

  const [openConfirm, setOpenConfirm] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [pendingClosesAt, setPendingClosesAt] = useState<Date | null>(null);

  const form = useForm<{ closesAt: Date }>({
    defaultValues: { closesAt: defaultClosesAt() },
  });

  async function refresh() {
    await utils.governance.ratification.invalidate();
    router.refresh();
  }

  const open = api.governance.ratification.open.useMutation({
    onSuccess: async ({ message }) => {
      setOpenConfirm(false);
      toast.success(message);
      await refresh();
    },
    onError: (error) => {
      setOpenConfirm(false);
      toast.error(error.message);
    },
  });

  const cancel = api.governance.ratification.cancel.useMutation({
    onSuccess: async ({ message }) => {
      setCancelOpen(false);
      setReason("");
      toast.success(message);
      await refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  function onOpenSubmit({ closesAt }: { closesAt: Date }) {
    const devMode = staff?.devTestMode;
    const check = validateClosesAt(
      closesAt,
      new Date(),
      devMode ? { minMs: devMode.minWindowMs } : undefined,
    );
    if (!check.ok) {
      form.setError("closesAt", { message: check.message });
      return;
    }
    setPendingClosesAt(closesAt);
    setOpenConfirm(true);
  }

  const disabledProcess = staff?.canOpen.reason === "disabled";
  const quietReasons = ["not_staff", "already_open", "already_passed"];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-3">
        <CardTitle>Member vote</CardTitle>
        <RatificationBadge status={data.displayStatus} />
      </CardHeader>
      <CardContent className="space-y-5">
        {latest && <RatificationSummaryBlock summary={latest} />}
        {latest?.status === "OPEN" && (
          <p className="text-muted-foreground text-sm">
            Results stay hidden until the vote closes.
          </p>
        )}

        {staff?.canCancel && latest && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => setCancelOpen(true)}
          >
            Cancel vote
          </Button>
        )}

        {staff?.canOpen.ok && (
          <Form {...form}>
            <form
              className="space-y-4 border-t pt-4"
              onSubmit={(e) => void form.handleSubmit(onOpenSubmit)(e)}
            >
              <h3 className="text-base font-semibold">Open member vote</h3>
              {staff.devTestMode && (
                <p className="rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                  Test mode: only the {staff.devTestMode.voterCount} accounts in
                  GOVERNANCE_DEV_VOTER_IDS can vote, and the vote can close
                  after {Math.ceil(staff.devTestMode.minWindowMs / 60000)}{" "}
                  minutes. This never applies in production.
                </p>
              )}
              <p className="text-muted-foreground text-sm">
                Choose when voting closes. Enter the time in your own time zone.
              </p>
              <DateTimeFormField
                form={form}
                name="closesAt"
                label="Voting closes"
                required
                defaultTime="18:00:00"
              />
              <Button type="submit" className="h-11" disabled={open.isPending}>
                Open member vote
              </Button>
            </form>
          </Form>
        )}

        {staff && !staff.canOpen.ok && disabledProcess && (
          <p className="text-sm">
            Member votes are off for this process.{" "}
            <Link
              href={`/admin/governance/processes/${processId}`}
              className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
            >
              Open process settings
            </Link>
          </p>
        )}
        {staff &&
          !staff.canOpen.ok &&
          !disabledProcess &&
          !quietReasons.includes(staff.canOpen.reason) && (
            <p className="text-muted-foreground text-sm">
              {staff.canOpen.message}
            </p>
          )}

        {history.length > 0 && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
              Earlier votes ({history.length})
            </summary>
            <ul className="divide-border divide-y border-t">
              {history.map((summary) => {
                const when = summary.closedAt ?? summary.cancelledAt;
                return (
                  <li key={summary.id} className="space-y-1 py-3 text-sm">
                    {when && (
                      <p className="font-medium">
                        {formatGovernanceDate(when)}, version{" "}
                        {summary.proposalVersion}
                      </p>
                    )}
                    <p>
                      {summary.status === "CANCELLED"
                        ? `Cancelled${summary.cancelReason ? `: ${summary.cancelReason}` : "."}`
                        : (outcomeSentence(summary) ?? "Closed.")}
                    </p>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </CardContent>

      <AlertDialog open={openConfirm} onOpenChange={setOpenConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Open the member vote?</AlertDialogTitle>
            <AlertDialogDescription>
              Artisan and admin members get one secret vote each. Results are
              published when the vote closes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={open.isPending}>
              Go back
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              disabled={open.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (pendingClosesAt) {
                  open.mutate({ proposalId, closesAt: pendingClosesAt });
                }
              }}
            >
              {open.isPending ? "Opening" : "Open vote"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this vote?</AlertDialogTitle>
            <AlertDialogDescription>
              No result will be published. Members will see that the vote was
              cancelled, along with your reason. You can open a new vote
              afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="ratification-cancel-reason">Reason</Label>
            <Textarea
              id="ratification-cancel-reason"
              rows={3}
              value={reason}
              maxLength={RATIFICATION_CANCEL_REASON_MAX}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
              }}
            />
            <p className="text-muted-foreground text-sm">
              Members can read this on the proposal page.
            </p>
            {reasonError && (
              <p role="alert" className="text-sm text-red-700">
                {reasonError}
              </p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={cancel.isPending}>
              Keep vote open
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              disabled={cancel.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!reason.trim()) {
                  setReasonError("Say why the vote is cancelled.");
                  return;
                }
                if (latest) {
                  cancel.mutate({ ratificationId: latest.id, reason });
                }
              }}
            >
              {cancel.isPending ? "Cancelling" : "Cancel vote"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

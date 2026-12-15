"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { formatGovernanceDateTime } from "~/lib/governance/dates";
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
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";

type Props = {
  meetingId: string;
  publishedAt: Date | null;
  closedAt: Date | null;
  startsAt: Date;
  registrationsCount: number;
};

export function MeetingStatusPanel({
  meetingId,
  publishedAt,
  closedAt,
  startsAt,
  registrationsCount,
}: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const onDone = {
    onSuccess: ({ message }: { message: string }) => {
      toast.success(message);
      void utils.governance.meeting.invalidate();
      router.refresh();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const publish = api.governance.meeting.publish.useMutation(onDone);
  const unpublish = api.governance.meeting.unpublish.useMutation(onDone);
  const pending = publish.isPending || unpublish.isPending;
  const started = startsAt.getTime() <= Date.now();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Status</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-1">
          <p className="text-base font-medium">
            {closedAt ? "Closed" : publishedAt ? "Published" : "Draft"}
          </p>
          <p className="text-muted-foreground text-sm">
            {closedAt
              ? `Closing report saved ${formatGovernanceDateTime(closedAt)}.`
              : publishedAt
                ? `Visible to everyone since ${formatGovernanceDateTime(publishedAt)}.`
                : "Only admins can see this meeting until you publish it."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {publishedAt ? (
            <>
              <Link
                href={`/governance/meetings/${meetingId}`}
                className={cn(buttonVariants({ variant: "outline" }), "h-11")}
              >
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden />
                View public page
              </Link>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11"
                    disabled={pending}
                  >
                    Unpublish
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Unpublish this meeting?</AlertDialogTitle>
                    <AlertDialogDescription>
                      It disappears from the public site.
                      {registrationsCount > 0 &&
                        ` ${registrationsCount} registered ${
                          registrationsCount === 1 ? "person keeps" : "people keep"
                        } their registration, so let them know directly.`}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="h-11"
                      onClick={() => unpublish.mutate({ id: meetingId })}
                    >
                      Unpublish
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : (
            <Button
              type="button"
              className="h-11"
              disabled={pending}
              onClick={() => publish.mutate({ id: meetingId })}
            >
              {publish.isPending ? "Publishing" : "Publish meeting"}
            </Button>
          )}

          {started ? (
            <Link
              href={`/admin/governance/meetings/${meetingId}/close`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11")}
            >
              {closedAt ? "Edit closing report" : "Close meeting"}
            </Link>
          ) : null}
        </div>

        {!started && (
          <p className="text-muted-foreground text-sm">
            You can close the meeting and add minutes once it has started.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

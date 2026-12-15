"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { ImplementationStatus } from "~/lib/governance/implementation";
import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import {
  IMPLEMENTATION_STATUSES,
  implementationStatusLabel,
  normalizeProgress,
  progressLabel,
} from "~/lib/governance/implementation";
import { IMPLEMENTATION_UPDATE_MAX_CHARS } from "~/lib/validators/governance-implementation";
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
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import { Textarea } from "~/components/ui/textarea";

export type ImplementationData =
  RouterOutputs["governance"]["implementation"]["adminGet"];

type Update = NonNullable<
  ImplementationData["implementation"]
>["updates"][number];

function useRefreshing() {
  const router = useRouter();
  return {
    onSuccess: ({ message }: { message: string }) => {
      toast.success(message);
      router.refresh();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
}

export function ImplementationPanel({
  proposalId,
  data,
}: {
  proposalId: string;
  data: ImplementationData;
}) {
  const { implementation, canPost } = data;
  const handlers = useRefreshing();
  const [status, setStatus] = useState<ImplementationStatus>(
    implementation?.status ?? "IN_PROGRESS",
  );
  const [progress, setProgress] = useState(implementation?.progress ?? 0);
  const [body, setBody] = useState("");
  const [notifyFollowers, setNotifyFollowers] = useState(true);

  const post = api.governance.implementation.postUpdate.useMutation({
    ...handlers,
    onSuccess: (result) => {
      setBody("");
      handlers.onSuccess(result);
    },
  });

  const locked = status === "COMPLETED" || status === "NOT_STARTED";
  const shownProgress = normalizeProgress(status, progress);

  if (!canPost && !implementation) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Implementation</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {!data.accepted && implementation && (
          <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            This proposal is no longer accepted, so its implementation is hidden
            from the public.
          </p>
        )}
        {data.accepted && data.notRatified && implementation && (
          <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            The member vote did not ratify this proposal, so its implementation
            is hidden from the public.
          </p>
        )}
        {implementation ? (
          <p className="text-sm">
            {implementationStatusLabel(implementation.status)},{" "}
            {progressLabel(implementation.progress)}.
          </p>
        ) : (
          <p className="text-muted-foreground text-sm">
            Not tracked yet. Post the first update to start tracking.
          </p>
        )}

        {canPost ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!body.trim()) return;
              post.mutate({
                proposalId,
                body,
                status,
                progress: shownProgress,
                notifyFollowers,
              });
            }}
          >
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-2">
                <Label htmlFor="impl-status">Status</Label>
                <NativeSelect
                  id="impl-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as ImplementationStatus)
                  }
                  className="h-11 min-w-44"
                >
                  {IMPLEMENTATION_STATUSES.map((s) => (
                    <NativeSelectOption key={s} value={s}>
                      {implementationStatusLabel(s)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="impl-progress">Percent complete</Label>
                <Input
                  id="impl-progress"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  className="h-11 w-28"
                  value={shownProgress}
                  disabled={locked}
                  aria-describedby={locked ? "impl-progress-hint" : undefined}
                  onChange={(e) => setProgress(Number(e.target.value))}
                />
              </div>
            </div>
            {locked && (
              <p
                id="impl-progress-hint"
                className="text-muted-foreground text-sm"
              >
                {status === "COMPLETED"
                  ? "Completed is always 100%."
                  : "Not started is always 0%."}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="impl-body">What changed</Label>
              <Textarea
                id="impl-body"
                rows={4}
                value={body}
                maxLength={IMPLEMENTATION_UPDATE_MAX_CHARS}
                onChange={(e) => setBody(e.target.value)}
              />
              <p className="text-muted-foreground text-sm">
                Plain text. Everyone can read it on the proposal page once
                answers are public.
              </p>
            </div>
            <div className="flex min-h-11 items-center gap-3">
              <Checkbox
                id="impl-notify"
                checked={notifyFollowers}
                onCheckedChange={(v) => setNotifyFollowers(v === true)}
              />
              <Label htmlFor="impl-notify">
                Notify the author and followers
              </Label>
            </div>
            <Button
              type="submit"
              className="h-11"
              disabled={!body.trim() || post.isPending}
            >
              Post update
            </Button>
          </form>
        ) : (
          <p className="text-muted-foreground text-sm">
            Only accepted proposals can get implementation updates.
          </p>
        )}

        {implementation && implementation.updates.length > 0 && (
          <ol className="divide-border divide-y border-t">
            {implementation.updates.map((update) => (
              <UpdateRow key={update.id} update={update} />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function UpdateRow({ update }: { update: Update }) {
  const handlers = useRefreshing();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(update.body);
  const edit = api.governance.implementation.editUpdate.useMutation({
    ...handlers,
    onSuccess: (result) => {
      setEditing(false);
      handlers.onSuccess(result);
    },
  });
  const remove =
    api.governance.implementation.deleteUpdate.useMutation(handlers);

  return (
    <li className="space-y-2 py-3">
      <p className="text-sm font-medium">
        {implementationStatusLabel(update.status)},{" "}
        {progressLabel(update.progress)}
        <span className="text-muted-foreground font-normal">
          {" "}
          by {update.authorName}, {formatGovernanceDateTime(update.createdAt)}
          {update.editedAt ? ", edited" : ""}
        </span>
      </p>
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) edit.mutate({ updateId: update.id, body });
          }}
        >
          <Label htmlFor={`edit-${update.id}`} className="sr-only">
            Edit update
          </Label>
          <Textarea
            id={`edit-${update.id}`}
            rows={4}
            value={body}
            maxLength={IMPLEMENTATION_UPDATE_MAX_CHARS}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              className="h-11"
              disabled={!body.trim() || edit.isPending}
            >
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                setBody(update.body);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm whitespace-pre-line">{update.body}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" className="h-11">
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this update?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The update disappears from the public page. The status
                    returns to the one in the newest remaining update. This
                    cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="h-11"
                    onClick={() => remove.mutate({ updateId: update.id })}
                  >
                    Delete update
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </>
      )}
    </li>
  );
}

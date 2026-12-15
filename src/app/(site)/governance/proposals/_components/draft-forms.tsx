"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { ProposalFormData } from "~/lib/validators/governance";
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

import { AttachmentsField } from "./attachments-field";
import { ProposalForm } from "./proposal-form";

type Category = { id: string; name: string };

export function NewProposalForm({
  processId,
  categories,
  maxChars,
}: {
  processId: string;
  categories: Category[];
  maxChars: number;
}) {
  const router = useRouter();
  const createDraft = api.governance.proposal.createDraft.useMutation({
    onSuccess: ({ id }) => router.push(`/governance/proposals/${id}/compare`),
    onError: (error) => toast.error(error.message),
  });

  return (
    <ProposalForm
      categories={categories}
      maxChars={maxChars}
      showCategory={false}
      submitLabel="Continue"
      pending={createDraft.isPending || createDraft.isSuccess}
      onSubmit={(values) => createDraft.mutate({ ...values, processId })}
    />
  );
}

function DiscardDraftButton({ id }: { id: string }) {
  const router = useRouter();
  const discard = api.governance.proposal.discardDraft.useMutation({
    onSuccess: ({ message, processSlug }) => {
      toast.success(message);
      router.push(`/governance/proposals?process=${processSlug}`);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="h-11">
          Discard draft
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
          <AlertDialogDescription>
            The draft will be deleted. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">Keep draft</AlertDialogCancel>
          <AlertDialogAction
            className="h-11"
            disabled={discard.isPending}
            onClick={(e) => {
              e.preventDefault();
              discard.mutate({ id });
            }}
          >
            {discard.isPending ? "Discarding" : "Discard draft"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function CompleteDraftForm({
  draft,
  categories,
  maxChars,
}: {
  draft: { id: string } & ProposalFormData;
  categories: Category[];
  maxChars: number;
}) {
  const router = useRouter();
  const update = api.governance.proposal.updateDraft.useMutation({
    onSuccess: ({ id }) => router.push(`/governance/proposals/${id}/publish`),
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="max-w-3xl space-y-10">
      <ProposalForm
        defaultValues={draft}
        categories={categories}
        maxChars={maxChars}
        submitLabel="Preview"
        pending={update.isPending || update.isSuccess}
        onSubmit={(values) => update.mutate({ ...values, id: draft.id })}
        secondary={<DiscardDraftButton id={draft.id} />}
      />
      <div className="border-t pt-8">
        <AttachmentsField proposalId={draft.id} />
      </div>
    </div>
  );
}

export function PublishDraftActions({ id }: { id: string }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const publish = api.governance.proposal.publish.useMutation({
    onSuccess: ({ message }) => {
      setDone(true);
      toast.success(message);
      router.push(`/governance/proposals/${id}`);
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        className="h-11"
        disabled={publish.isPending || done}
        onClick={() => publish.mutate({ id })}
      >
        {publish.isPending || done ? "Publishing" : "Publish"}
      </Button>
      <Link
        href={`/governance/proposals/${id}/complete`}
        className={cn(buttonVariants({ variant: "outline" }), "h-11")}
      >
        Modify
      </Link>
    </div>
  );
}

export function EditProposalForm({
  proposal,
  categories,
  maxChars,
}: {
  proposal: { id: string; version: number } & ProposalFormData;
  categories: Category[];
  maxChars: number;
}) {
  const router = useRouter();
  const [conflict, setConflict] = useState<string | null>(null);
  const update = api.governance.proposal.update.useMutation({
    onSuccess: ({ id, message }) => {
      toast.success(message);
      router.push(`/governance/proposals/${id}`);
      router.refresh();
    },
    onError: (error) => {
      if (error.data?.code === "CONFLICT") setConflict(error.message);
      else toast.error(error.message);
    },
  });

  return (
    <div className="max-w-3xl space-y-6">
      {conflict && (
        <div
          role="alert"
          className="border-destructive/40 flex flex-wrap items-center justify-between gap-3 rounded-md border p-4"
        >
          <p className="text-destructive text-sm">{conflict}</p>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              setConflict(null);
              update.reset();
              router.refresh();
            }}
          >
            Reload
          </Button>
        </div>
      )}
      <ProposalForm
        // Remount with the latest text once a reload brings a new version.
        key={proposal.version}
        defaultValues={proposal}
        categories={categories}
        maxChars={maxChars}
        submitLabel="Save changes"
        pending={update.isPending || update.isSuccess}
        onSubmit={(values) =>
          update.mutate({
            ...values,
            id: proposal.id,
            expectedVersion: proposal.version,
          })
        }
        secondary={
          <Link
            href={`/governance/proposals/${proposal.id}`}
            className={cn(buttonVariants({ variant: "ghost" }), "h-11")}
          >
            Cancel
          </Link>
        }
      />
    </div>
  );
}

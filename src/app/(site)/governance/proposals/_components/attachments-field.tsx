"use client";

import { useId, useRef } from "react";
import { useUploadFiles } from "@better-upload/client";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { toast } from "sonner";

import type { RouterOutputs } from "~/trpc/react";
import {
  ALLOWED_TYPES,
  formatFileSize,
  isAttachmentType,
  MAX_ATTACHMENT_BYTES,
  remainingSlots,
} from "~/lib/governance/attachments";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";

type Attachments =
  RouterOutputs["governance"]["attachment"]["forProposal"]["attachments"];

function checkFile(file: File): string | null {
  if (!isAttachmentType(file.type)) {
    return `${file.name} isn't a JPEG, PNG, WEBP or PDF file.`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name} is larger than 10 MB.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  return null;
}

/**
 * Upload and remove a proposal's images and PDFs. Files are stored as soon
 * as they upload, independent of the surrounding form.
 */
export function AttachmentsField({ proposalId }: { proposalId: string }) {
  const headingId = useId();
  const descriptionId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const utils = api.useUtils();

  const query = api.governance.attachment.forProposal.useQuery({
    proposalId,
  });

  const setAttachments = (attachments: Attachments) =>
    utils.governance.attachment.forProposal.setData({ proposalId }, (old) =>
      old
        ? {
            ...old,
            attachments,
            remaining: remainingSlots(attachments.length),
          }
        : old,
    );

  const register = api.governance.attachment.register.useMutation({
    onSuccess: ({ attachments }) => setAttachments(attachments),
    onError: (error) => toast.error(error.message),
    onSettled: () =>
      utils.governance.attachment.forProposal.invalidate({ proposalId }),
  });

  const remove = api.governance.attachment.remove.useMutation({
    onSuccess: ({ attachments, message }) => {
      setAttachments(attachments);
      toast.success(message);
    },
    onError: (error) => toast.error(error.message),
  });

  const uploader = useUploadFiles({
    api: "/api/upload",
    route: "governanceAttachment",
    onError: (error) => toast.error(error.message),
  });

  const busy = uploader.isPending || register.isPending;

  const handleFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (files.length === 0 || !query.data) return;

    const problem = files.map(checkFile).find(Boolean);
    if (problem) {
      toast.error(problem);
      return;
    }
    const { remaining } = query.data;
    if (files.length > remaining) {
      toast.error(
        `You can add ${remaining} more ${remaining === 1 ? "file" : "files"}.`,
      );
      return;
    }

    let result: Awaited<ReturnType<typeof uploader.uploadAsync>>;
    try {
      result = await uploader.uploadAsync(files, { metadata: { proposalId } });
    } catch {
      return; // onError already showed the reason.
    }
    if (result.failedFiles.length > 0) {
      toast.error(
        `${result.failedFiles.map((f) => f.name).join(", ")} didn't upload. Try again.`,
      );
    }
    if (result.files.length > 0) {
      register.mutate({
        proposalId,
        files: result.files.map((f) => ({
          key: f.objectInfo.key,
          fileName: f.name,
        })),
      });
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      className="max-w-3xl space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-base font-medium">
          Attachments
        </h2>
        {query.data && (
          <span
            className="text-muted-foreground text-sm tabular-nums"
            aria-live="polite"
          >
            {query.data.attachments.length} of {query.data.max} files
          </span>
        )}
      </div>
      <p id={descriptionId} className="text-muted-foreground text-sm">
        Add up to 5 images or PDFs, 10 MB each. Images can be JPEG, PNG or WEBP.
        Files are saved as soon as they upload.
      </p>

      {query.isLoading && (
        <p className="text-muted-foreground text-sm">Loading files</p>
      )}
      {query.error && (
        <p className="text-destructive text-sm" role="alert">
          {query.error.message}
        </p>
      )}

      {query.data && query.data.attachments.length > 0 && (
        <ul className="divide-y rounded-md border">
          {query.data.attachments.map((file) => {
            const Icon = file.kind === "PDF" ? FileText : ImageIcon;
            const removing =
              remove.isPending && remove.variables?.id === file.id;
            return (
              <li
                key={file.id}
                className="flex items-center gap-3 py-1 pr-1 pl-3"
              >
                <Icon
                  className="text-muted-foreground size-5 shrink-0"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-sm font-medium underline-offset-2 hover:underline"
                  >
                    {file.fileName}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <p className="text-muted-foreground text-sm">
                    {file.kind === "PDF" ? "PDF" : "Image"},{" "}
                    {formatFileSize(file.sizeBytes)}
                  </p>
                </div>
                {query.data.manage.ok && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0"
                    aria-label={`Remove ${file.fileName}`}
                    disabled={removing}
                    onClick={() => remove.mutate({ id: file.id })}
                  >
                    <X className="size-5" aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {uploader.isPending && (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Uploading, {Math.round(uploader.averageProgress * 100)}%
        </p>
      )}

      {query.data &&
        (!query.data.manage.ok ? (
          <p className="text-muted-foreground text-sm">
            {query.data.manage.message}
          </p>
        ) : query.data.remaining > 0 ? (
          <div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ALLOWED_TYPES.join(",")}
              hidden
              onChange={(e) => void handleFiles(e.target.files)}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              <Paperclip className="size-4" aria-hidden />
              {busy ? "Uploading" : "Add files"}
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            This proposal has the maximum of {query.data.max} files. Remove one
            to add another.
          </p>
        ))}
    </section>
  );
}

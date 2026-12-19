import "server-only";

import { FileText } from "lucide-react";

import { formatFileSize } from "~/lib/governance/attachments";
import { getSession } from "~/server/better-auth/server";
import { db } from "~/server/db";
import { listVisibleAttachments } from "~/server/governance/attachments";
import { toViewer } from "~/server/governance/types";

type Props = {
  proposalId: string;
  /** Use h3 when the list sits under a proposal title rendered as h2. */
  headingAs?: "h2" | "h3";
};

/**
 * A proposal's images (as thumbnails) and PDFs (as download links). Renders
 * nothing when there are none or the viewer can't see the proposal. Every
 * link goes through the gated serving route.
 */
export async function AttachmentsList({ proposalId, headingAs = "h2" }: Props) {
  const session = await getSession();
  const attachments = await listVisibleAttachments(
    db,
    toViewer(session),
    proposalId,
  );
  if (!attachments?.length) return null;

  const Heading = headingAs;
  const headingId = `attachments-${proposalId}`;
  const images = attachments.filter((a) => a.kind === "IMAGE");
  const pdfs = attachments.filter((a) => a.kind === "PDF");

  return (
    <section aria-labelledby={headingId} className="max-w-3xl space-y-4">
      <Heading
        id={headingId}
        className={
          headingAs === "h2" ? "text-xl font-semibold" : "text-lg font-semibold"
        }
      >
        Attachments
      </Heading>

      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {images.map((image) => (
            <li key={image.id} className="min-w-0">
              <a
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group focus-visible:ring-ring block rounded-md focus-visible:ring-2 focus-visible:outline-none"
              >
                {/* Served via a redirect to a short-lived signed URL, which next/image can't optimize. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="bg-muted aspect-[4/3] w-full rounded-md border object-cover"
                />
                <span className="mt-2 block truncate text-sm underline-offset-2 group-hover:underline">
                  {image.fileName}
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {pdfs.length > 0 && (
        <ul className="space-y-1">
          {pdfs.map((pdf) => (
            <li key={pdf.id}>
              <a
                href={pdf.url}
                className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm"
              >
                <FileText className="size-5 shrink-0" aria-hidden />
                <span className="text-primary truncate underline underline-offset-2">
                  {pdf.fileName}
                </span>
                <span className="text-muted-foreground shrink-0">
                  PDF, {formatFileSize(pdf.sizeBytes)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

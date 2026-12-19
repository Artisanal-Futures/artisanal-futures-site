import { NextResponse } from "next/server";

import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import {
  loadAttachmentForServing,
  presignAttachmentUrl,
} from "~/server/governance/attachments";
import { isProposalVisible } from "~/server/governance/proposal-view";
import { toViewer } from "~/server/governance/types";

/**
 * Serves a proposal attachment: applies the proposal's visibility rules,
 * then redirects to a 5-minute presigned URL. Anything the viewer can't
 * see is a 404, so hidden proposals don't reveal that files exist.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };

function notFound() {
  return NextResponse.json(
    { error: "File not found." },
    { status: 404, headers: noStore },
  );
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return notFound();

  const attachment = await loadAttachmentForServing(db, id);
  if (!attachment) return notFound();

  const session = await auth.api.getSession({ headers: req.headers });
  if (!isProposalVisible(toViewer(session), attachment.proposal)) {
    return notFound();
  }

  const url = await presignAttachmentUrl(attachment);
  return new NextResponse(null, {
    status: 302,
    headers: {
      Location: url,
      ...noStore,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

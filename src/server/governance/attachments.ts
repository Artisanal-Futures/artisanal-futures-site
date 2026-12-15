import { randomUUID } from "node:crypto";
import type { PrismaClient } from "generated/prisma";
import {
  deleteObject,
  getObjectStream,
  headObject,
  listObjectsV2,
} from "@better-upload/server/helpers";
import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { Ability, Viewer } from "~/lib/governance/abilities";
import type {
  AttachmentKind,
  AttachmentType,
} from "~/lib/governance/attachments";
import type { AttachmentRegisterInput } from "~/lib/validators/governance-attachments";
import { env } from "~/env";
import { denyMessage } from "~/lib/governance/abilities";
import {
  ATTACHMENT_PREFIX,
  ATTACHMENT_URL_TTL_SECONDS,
  attachmentKey,
  attachmentKind,
  canManageAttachments,
  contentDisposition,
  isOrphanCandidate,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  parseAttachmentKey,
  remainingSlots,
  sanitizeFileName,
  SNIFF_BYTES,
  sniffType,
} from "~/lib/governance/attachments";
import { s3Client } from "~/lib/s3/client";

import { emendationOwnerInclude, isProposalVisible } from "./proposal-view";
import { isUniqueViolation, withSerializableRetry } from "./transactions";

const BUCKET = env.NEXT_PUBLIC_STORAGE_BUCKET_NAME;

/** Attachments are only ever served through this gated route. */
export const attachmentUrl = (id: string) =>
  `/api/governance/attachments/${id}`;

export type AttachmentView = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  url: string;
};

const attachmentSelect = {
  id: true,
  fileName: true,
  contentType: true,
  sizeBytes: true,
  kind: true,
} as const;

function toView(row: {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  kind: AttachmentKind;
}): AttachmentView {
  return { ...row, url: attachmentUrl(row.id) };
}

function listRows(db: GovernanceDb, proposalId: string) {
  return db.governanceProposalAttachment.findMany({
    where: { proposalId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: attachmentSelect,
  });
}

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

function loadProposal(db: GovernanceDb, proposalId: string) {
  return db.governanceProposal.findUnique({
    where: { id: proposalId },
    include: { process: true, ...emendationOwnerInclude },
  });
}

export type ManagerCheck =
  | { ok: true; proposalId: string; count: number }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN"; message: string };

/**
 * Whether the viewer may add or remove files on the proposal, plus the
 * current file count. Used by the upload route (not tRPC) and the router.
 * The viewer must come from `loadViewer` so `blocked` is set.
 */
export async function checkAttachmentManager(
  db: GovernanceDb,
  viewer: Viewer,
  proposalId: string,
): Promise<ManagerCheck> {
  const proposal = await loadProposal(db, proposalId);
  if (!proposal || !isProposalVisible(viewer, proposal)) {
    return { ok: false, code: "NOT_FOUND", message: "Proposal not found." };
  }
  const ability = canManageAttachments(
    viewer,
    proposal.process,
    proposal,
    new Date(),
  );
  if (!ability.ok) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: denyMessage(ability.reason),
    };
  }
  const count = await db.governanceProposalAttachment.count({
    where: { proposalId },
  });
  return { ok: true, proposalId, count };
}

async function assertManager(
  db: GovernanceDb,
  viewer: Viewer,
  proposalId: string,
) {
  const check = await checkAttachmentManager(db, viewer, proposalId);
  if (!check.ok) {
    throw new TRPCError({ code: check.code, message: check.message });
  }
  return check;
}

/** Upload keys for the `governanceAttachment` route. */
export function newAttachmentKey(
  proposalId: string,
  type: AttachmentType,
): string {
  return attachmentKey(proposalId, randomUUID(), type);
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

/** The proposal's files, or null when the viewer can't see the proposal. */
export async function listVisibleAttachments(
  db: GovernanceDb,
  viewer: Viewer,
  proposalId: string,
): Promise<AttachmentView[] | null> {
  const proposal = await loadProposal(db, proposalId);
  if (!proposal || !isProposalVisible(viewer, proposal)) return null;
  return (await listRows(db, proposalId)).map(toView);
}

/** Files plus whether the viewer may manage them (for the upload field). */
export async function attachmentsForProposal(
  db: GovernanceDb,
  viewer: Viewer,
  proposalId: string,
): Promise<{
  attachments: AttachmentView[];
  manage: Ability;
  remaining: number;
  max: number;
}> {
  const proposal = await loadProposal(db, proposalId);
  if (!proposal || !isProposalVisible(viewer, proposal)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
  }
  const attachments = (await listRows(db, proposalId)).map(toView);
  return {
    attachments,
    manage: canManageAttachments(
      viewer,
      proposal.process,
      proposal,
      new Date(),
    ),
    remaining: remainingSlots(attachments.length),
    max: MAX_ATTACHMENTS,
  };
}

/** The attachment and its proposal's visibility fields, for the serving route. */
export function loadAttachmentForServing(db: GovernanceDb, id: string) {
  return db.governanceProposalAttachment.findUnique({
    where: { id },
    select: {
      key: true,
      fileName: true,
      contentType: true,
      kind: true,
      proposal: {
        select: {
          authorId: true,
          publishedAt: true,
          hiddenAt: true,
          isEmendation: true,
          process: { select: { phase: true, amendmentsVisibility: true } },
          ...emendationOwnerInclude,
        },
      },
    },
  });
}

/**
 * A short-lived GET URL. Signed by hand rather than with `presignGetObject`
 * so the response type and disposition are pinned: the stored (sniffed)
 * type is served, and PDFs download instead of rendering.
 */
export async function presignAttachmentUrl(attachment: {
  key: string;
  fileName: string;
  contentType: string;
  kind: AttachmentKind;
}): Promise<string> {
  const url = new URL(`${s3Client.buildBucketUrl(BUCKET)}/${attachment.key}`);
  url.searchParams.set("X-Amz-Expires", String(ATTACHMENT_URL_TTL_SECONDS));
  url.searchParams.set("response-content-type", attachment.contentType);
  url.searchParams.set(
    "response-content-disposition",
    contentDisposition(
      attachment.fileName,
      attachment.kind === "PDF" ? "attachment" : "inline",
    ),
  );
  url.searchParams.set(
    "response-cache-control",
    `private,max-age=${ATTACHMENT_URL_TTL_SECONDS}`,
  );
  const signed = await s3Client.s3.sign(url.toString(), {
    method: "GET",
    aws: { signQuery: true, allHeaders: true },
  });
  return signed.url;
}

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */

/** Deletes objects, logging failures; the orphan sweep retries later. */
export async function deleteAttachmentObjects(keys: string[]): Promise<void> {
  const results = await Promise.allSettled(
    keys.map((key) => deleteObject(s3Client, { bucket: BUCKET, key })),
  );
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      console.error(
        `[governance/attachments] Could not delete ${keys[i]}:`,
        result.reason,
      );
    }
  });
}

async function readFirstBytes(key: string, n: number): Promise<Uint8Array> {
  const { stream } = await getObjectStream(s3Client, { bucket: BUCKET, key });
  const reader = stream.getReader();
  const out = new Uint8Array(n);
  let filled = 0;
  try {
    while (filled < n) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(n - filled, value.length);
      out.set(value.subarray(0, take), filled);
      filled += take;
    }
  } finally {
    // Not awaited: inside Next.js the fetch body can be tee'd, and
    // cancelling one branch waits on the other, which never settles.
    void reader.cancel().catch(() => undefined);
  }
  return out.subarray(0, filled);
}

const badUpload = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

type Inspected = {
  key: string;
  fileName: string;
  contentType: AttachmentType;
  sizeBytes: number;
};

/**
 * Checks the stored object against its key: the size limit, the type the
 * upload declared, and the type its first bytes show. A mismatch deletes
 * the object.
 */
async function inspectUpload(
  key: string,
  fileName: string,
  expected: AttachmentType,
): Promise<Inspected> {
  let head: Awaited<ReturnType<typeof headObject>>;
  try {
    head = await headObject(s3Client, { bucket: BUCKET, key });
  } catch {
    throw badUpload("We couldn't find that upload. Try adding the file again.");
  }

  const reject = async (message: string): Promise<never> => {
    await deleteAttachmentObjects([key]);
    throw badUpload(message);
  };

  const declared = head.contentType.split(";")[0]!.trim().toLowerCase();
  if (head.contentLength <= 0) await reject(`${fileName} is empty.`);
  if (head.contentLength > MAX_ATTACHMENT_BYTES) {
    await reject(`${fileName} is larger than 10 MB.`);
  }
  if (declared !== expected) {
    await reject(`${fileName} isn't an image or PDF we accept.`);
  }

  let sniffed: AttachmentType | null;
  try {
    sniffed = sniffType(await readFirstBytes(key, SNIFF_BYTES));
  } catch {
    throw badUpload("We couldn't read that upload. Try adding the file again.");
  }
  if (sniffed !== expected) {
    await reject(
      `${fileName} doesn't look like a real ${expected === "application/pdf" ? "PDF" : "image"}. Only JPEG, PNG, WEBP and PDF files are accepted.`,
    );
  }

  return {
    key,
    fileName,
    contentType: expected,
    sizeBytes: head.contentLength,
  };
}

/**
 * Records uploads as attachments after checking each object. Re-registering
 * a key is a no-op (the key is unique), and the 5-file cap is recounted in
 * a Serializable transaction so parallel requests can't exceed it.
 */
export async function registerAttachments(
  db: PrismaClient,
  input: { viewer: Viewer } & AttachmentRegisterInput,
): Promise<AttachmentView[]> {
  const { viewer, proposalId } = input;
  await assertManager(db, viewer, proposalId);

  const files = new Map<string, { fileName: string; type: AttachmentType }>();
  for (const file of input.files) {
    const parsed = parseAttachmentKey(file.key);
    if (parsed?.proposalId !== proposalId) {
      throw badUpload("That upload doesn't belong to this proposal.");
    }
    files.set(file.key, {
      fileName: sanitizeFileName(file.fileName),
      type: parsed.contentType,
    });
  }

  const keys = [...files.keys()];
  const existing = await db.governanceProposalAttachment.findMany({
    where: { key: { in: keys } },
    select: { key: true, proposalId: true },
  });
  if (existing.some((row) => row.proposalId !== proposalId)) {
    throw badUpload("That upload doesn't belong to this proposal.");
  }
  const registered = new Set(existing.map((row) => row.key));
  const fresh = keys.filter((key) => !registered.has(key));

  const inspected = await Promise.allSettled(
    fresh.map((key) => {
      const file = files.get(key)!;
      return inspectUpload(key, file.fileName, file.type);
    }),
  );
  const failure = inspected.find((r) => r.status === "rejected");
  if (failure) {
    // Delete the files that passed too: the client re-uploads the batch.
    await deleteAttachmentObjects(
      inspected.flatMap((r) => (r.status === "fulfilled" ? [r.value.key] : [])),
    );
    throw failure.reason;
  }
  const rows = inspected.flatMap((r) =>
    r.status === "fulfilled" ? [r.value] : [],
  );

  if (rows.length > 0) {
    try {
      await withSerializableRetry(db, async (tx) => {
        const already = new Set(
          (
            await tx.governanceProposalAttachment.findMany({
              where: { key: { in: rows.map((r) => r.key) } },
              select: { key: true },
            })
          ).map((r) => r.key),
        );
        const toCreate = rows.filter((r) => !already.has(r.key));
        if (toCreate.length === 0) return;

        const current = await tx.governanceProposalAttachment.aggregate({
          where: { proposalId },
          _count: { _all: true },
          _max: { position: true },
        });
        if (current._count._all + toCreate.length > MAX_ATTACHMENTS) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `A proposal can have at most ${MAX_ATTACHMENTS} files. Remove one to add another.`,
          });
        }
        const start = (current._max.position ?? -1) + 1;
        await tx.governanceProposalAttachment.createMany({
          data: toCreate.map((row, i) => ({
            proposalId,
            key: row.key,
            fileName: row.fileName,
            contentType: row.contentType,
            sizeBytes: row.sizeBytes,
            kind: attachmentKind(row.contentType),
            position: start + i,
            uploadedById: viewer!.id,
          })),
        });
      });
    } catch (error) {
      // A parallel register of the same keys won: same outcome.
      if (!isUniqueViolation(error)) {
        if (error instanceof TRPCError && error.code === "BAD_REQUEST") {
          const kept = new Set(
            (
              await db.governanceProposalAttachment.findMany({
                where: { key: { in: rows.map((r) => r.key) } },
                select: { key: true },
              })
            ).map((r) => r.key),
          );
          await deleteAttachmentObjects(
            rows.map((r) => r.key).filter((key) => !kept.has(key)),
          );
        }
        throw error;
      }
    }
  }

  return (await listRows(db, proposalId)).map(toView);
}

export async function removeAttachment(
  db: PrismaClient,
  input: { viewer: Viewer; id: string },
): Promise<AttachmentView[]> {
  const attachment = await db.governanceProposalAttachment.findUnique({
    where: { id: input.id },
    select: { id: true, key: true, proposalId: true },
  });
  if (!attachment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "File not found." });
  }
  await assertManager(db, input.viewer, attachment.proposalId);

  const { count } = await db.governanceProposalAttachment.deleteMany({
    where: { id: attachment.id },
  });
  if (count > 0) await deleteAttachmentObjects([attachment.key]);
  return (await listRows(db, attachment.proposalId)).map(toView);
}

/** Keys to delete after the proposal row (and its cascade) is gone. */
export async function attachmentKeysFor(
  db: GovernanceDb,
  proposalId: string,
): Promise<string[]> {
  const rows = await db.governanceProposalAttachment.findMany({
    where: { proposalId },
    select: { key: true },
  });
  return rows.map((r) => r.key);
}

/* ------------------------------------------------------------------ */
/* Cron                                                                */
/* ------------------------------------------------------------------ */

/**
 * Deletes uploads under `governance/proposals/` that are over 24 hours old
 * and have no attachment row: abandoned uploads, failed registers, and
 * files of proposals deleted without cleanup. Capped per run.
 */
export async function sweepOrphanAttachments(
  db: GovernanceDb,
  options: { now?: Date; maxScan?: number; maxDelete?: number } = {},
): Promise<{ scanned: number; deleted: number }> {
  const now = options.now ?? new Date();
  const maxScan = options.maxScan ?? 5000;
  const maxDelete = options.maxDelete ?? 200;
  let scanned = 0;
  let deleted = 0;
  let token: string | undefined;

  do {
    const page = await listObjectsV2(s3Client, {
      bucket: BUCKET,
      prefix: ATTACHMENT_PREFIX,
      maxKeys: 1000,
      continuationToken: token,
    });
    scanned += page.contents.length;

    const candidates = page.contents
      .filter((o) => isOrphanCandidate(o.key, o.lastModified, now))
      .map((o) => o.key);
    if (candidates.length > 0) {
      const known = new Set(
        (
          await db.governanceProposalAttachment.findMany({
            where: { key: { in: candidates } },
            select: { key: true },
          })
        ).map((r) => r.key),
      );
      const orphans = candidates
        .filter((key) => !known.has(key))
        .slice(0, maxDelete - deleted);
      for (let i = 0; i < orphans.length; i += 10) {
        const batch = orphans.slice(i, i + 10);
        const results = await Promise.allSettled(
          batch.map((key) => deleteObject(s3Client, { bucket: BUCKET, key })),
        );
        deleted += results.filter((r) => r.status === "fulfilled").length;
      }
    }

    token = page.isTruncated ? page.nextContinuationToken : undefined;
  } while (token && scanned < maxScan && deleted < maxDelete);

  return { scanned, deleted };
}

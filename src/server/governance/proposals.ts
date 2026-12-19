import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import { denyMessage } from "~/lib/governance/abilities";
import { formatReference } from "~/lib/governance/reference";

import { autoFollow } from "./follows";
import { snapshotPublishedVersion } from "./proposal-text";

/**
 * Assigns the next reference number and publishes the proposal. Must run
 * inside a transaction so the counter increment and the publish land together.
 *
 * The publish is claimed with a conditional update, so a double submit gets
 * CONFLICT instead of a second number. The process counter update then holds
 * the process row lock until commit, which serializes publishes in a process;
 * the per-user limit is re-counted after it so concurrent drafts cannot go
 * past `proposalLimit`.
 *
 * The published text is recorded as version 1. Every publish path (proposals,
 * official proposals, emendations, promoted amendments) has the author as the
 * actor, so both ids are the author.
 */
export async function publishProposal(
  tx: GovernanceDb,
  proposalId: string,
  options: { proposalLimit?: number | null } = {},
) {
  const now = new Date();
  const claimed = await tx.governanceProposal.updateMany({
    where: { id: proposalId, publishedAt: null },
    data: { publishedAt: now },
  });
  if (claimed.count === 0) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This proposal is already published.",
    });
  }

  const proposal = await tx.governanceProposal.findUniqueOrThrow({
    where: { id: proposalId },
    select: { id: true, processId: true, authorId: true },
  });

  const process = await tx.governanceProcess.update({
    where: { id: proposal.processId },
    data: { proposalCounter: { increment: 1 } },
    select: { proposalCounter: true, referencePrefix: true },
  });

  const limit = options.proposalLimit;
  if (limit != null) {
    const authored = await countAuthoredProposals(
      tx,
      proposal.authorId,
      proposal.processId,
    );
    if (authored > limit) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: denyMessage("proposal_limit_reached"),
      });
    }
  }

  const published = await tx.governanceProposal.update({
    where: { id: proposal.id },
    data: { number: process.proposalCounter, version: 1 },
    select: {
      id: true,
      number: true,
      processId: true,
      authorId: true,
      title: true,
      body: true,
      categoryId: true,
    },
  });

  await snapshotPublishedVersion(tx, {
    proposalId: published.id,
    title: published.title,
    body: published.body,
    categoryId: published.categoryId,
    authorId: published.authorId,
    actorId: published.authorId,
  });

  await autoFollow(tx, proposal.authorId, { proposalId: proposal.id });
  await autoFollow(tx, proposal.authorId, { processId: proposal.processId });

  return {
    id: published.id,
    number: published.number,
    processId: published.processId,
    authorId: published.authorId,
    title: published.title,
    reference: formatReference(
      process.referencePrefix,
      process.proposalCounter,
    ),
  };
}

/** Loads an unpublished draft that belongs to the user, or throws. */
export async function assertDraftOwner(
  db: GovernanceDb,
  proposalId: string,
  userId: string,
) {
  const draft = await db.governanceProposal.findUnique({
    where: { id: proposalId },
    include: { process: true },
  });
  if (!draft || draft.authorId !== userId || draft.isEmendation) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found." });
  }
  if (draft.publishedAt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This proposal is already published.",
    });
  }
  return draft;
}

/** Published, not withdrawn, non-amendment proposals the user authored. */
export function countAuthoredProposals(
  db: GovernanceDb,
  userId: string,
  processId: string,
) {
  return db.governanceProposal.count({
    where: {
      processId,
      authorId: userId,
      publishedAt: { not: null },
      withdrawnAt: null,
      isEmendation: false,
      isOfficial: false,
    },
  });
}

export function assertBodyLength(body: string, maxChars: number) {
  if (body.trim().length > maxChars) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Keep the proposal under ${maxChars} characters.`,
    });
  }
}

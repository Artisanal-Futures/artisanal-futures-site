import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { ProposalTextSnapshot } from "~/lib/governance/versions";
import { nextVersionNumber } from "~/lib/governance/versions";

type Tx = Prisma.TransactionClient;

export const PROPOSAL_CHANGED_MESSAGE =
  "This proposal changed since you opened it. Reload to see the latest text.";

export function proposalChanged(): never {
  throw new TRPCError({ code: "CONFLICT", message: PROPOSAL_CHANGED_MESSAGE });
}

/** Records the text a proposal was published with as version 1. */
export async function snapshotPublishedVersion(
  tx: Tx,
  input: ProposalTextSnapshot & {
    proposalId: string;
    authorId: string | null;
    actorId: string | null;
  },
): Promise<void> {
  await tx.governanceProposalVersion.create({
    data: {
      proposalId: input.proposalId,
      number: 1,
      title: input.title,
      body: input.body,
      categoryId: input.categoryId,
      source: "PUBLISHED",
      authorId: input.authorId,
      actorId: input.actorId,
    },
  });
}

/**
 * Replaces the text of a published, unanswered proposal and records the new
 * version. Throws CONFLICT when the proposal moved past `expectedVersion`.
 *
 * READ COMMITTED is enough: a concurrent writer blocks on the row lock taken
 * by the first update, then Postgres re-evaluates the WHERE against the
 * committed row, so the loser matches 0 rows instead of overwriting.
 */
export async function writeProposalText(
  tx: Tx,
  input: {
    proposalId: string;
    expectedVersion: number;
    /** The text read at `expectedVersion`, before this update. */
    current: ProposalTextSnapshot;
    next: ProposalTextSnapshot;
    source: "EDITED" | "AMENDMENT_ACCEPTED";
    /** Who wrote the new text; also used for the baseline row. */
    authorId: string | null;
    /** The proposal author, credited with the pre-versioning baseline text. */
    baselineAuthorId?: string | null;
    /** When the proposal was published; dates the baseline row. */
    baselineCreatedAt?: Date | null;
    actorId: string | null;
    amendmentId?: string | null;
  },
): Promise<number> {
  const { baseline, number } = nextVersionNumber(input.expectedVersion);
  const now = new Date();

  const updated = await tx.governanceProposal.updateMany({
    where: {
      id: input.proposalId,
      version: input.expectedVersion,
      state: "NOT_ANSWERED",
      withdrawnAt: null,
      hiddenAt: null,
      publishedAt: { not: null },
    },
    data: {
      title: input.next.title,
      body: input.next.body,
      categoryId: input.next.categoryId,
      editedAt: now,
      version: number,
    },
  });
  if (updated.count === 0) proposalChanged();

  if (baseline) {
    await tx.governanceProposalVersion.create({
      data: {
        proposalId: input.proposalId,
        number: 1,
        title: input.current.title,
        body: input.current.body,
        categoryId: input.current.categoryId,
        source: "BASELINE",
        authorId: input.baselineAuthorId ?? null,
        actorId: null,
        createdAt: input.baselineCreatedAt ?? undefined,
      },
    });
  }

  await tx.governanceProposalVersion.create({
    data: {
      proposalId: input.proposalId,
      number,
      title: input.next.title,
      body: input.next.body,
      categoryId: input.next.categoryId,
      source: input.source,
      authorId: input.authorId,
      actorId: input.actorId,
      amendmentId: input.amendmentId ?? null,
      createdAt: now,
    },
  });

  return number;
}

/**
 * Makes sure the current text exists as a version row and returns its
 * number. Proposals from before versioning (version 0) get a BASELINE v1
 * holding their current text; anything else already has its row.
 *
 * Unlike `writeProposalText` this works in any answer state and never
 * changes the text. The guarded update means only one caller writes the
 * baseline; a caller that loses re-reads the version.
 */
export async function ensureBaselineVersion(
  tx: Tx,
  proposal: {
    id: string;
    version: number;
    title: string;
    body: string;
    categoryId: string | null;
    authorId: string;
    publishedAt: Date | null;
  },
): Promise<number> {
  if (proposal.version > 0) return proposal.version;

  const claimed = await tx.governanceProposal.updateMany({
    where: { id: proposal.id, version: 0 },
    data: { version: 1 },
  });
  if (claimed.count === 0) {
    const current = await tx.governanceProposal.findUniqueOrThrow({
      where: { id: proposal.id },
      select: { version: true },
    });
    return current.version;
  }

  await tx.governanceProposalVersion.create({
    data: {
      proposalId: proposal.id,
      number: 1,
      title: proposal.title,
      body: proposal.body,
      categoryId: proposal.categoryId,
      source: "BASELINE",
      authorId: proposal.authorId,
      actorId: null,
      createdAt: proposal.publishedAt ?? undefined,
    },
  });
  return 1;
}

import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import { formatReference } from "~/lib/governance/reference";
import { amendmentContentSchema } from "~/lib/validators/governance-amendments";

import { assertBodyLength } from "./proposals";

const amendableSelect = {
  id: true,
  number: true,
  title: true,
  body: true,
  authorId: true,
  categoryId: true,
  isOfficial: true,
  isEmendation: true,
  meetingId: true,
  publishedAt: true,
  withdrawnAt: true,
  hiddenAt: true,
  state: true,
  supportsCount: true,
  version: true,
} as const;

/** Loads a proposal that may be amended, with its process, or throws. */
export async function loadAmendable(db: GovernanceDb, amendableId: string) {
  const amendable = await db.governanceProposal.findUnique({
    where: { id: amendableId },
    select: { ...amendableSelect, process: true },
  });
  if (!amendable) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
  }
  return amendable;
}

/** Loads the amendment behind an emendation, with both proposals and the process. */
export async function loadAmendmentByEmendation(
  db: GovernanceDb,
  emendationId: string,
) {
  const amendment = await db.governanceAmendment.findUnique({
    where: { emendationId },
    include: {
      emendation: {
        select: {
          id: true,
          number: true,
          title: true,
          body: true,
          authorId: true,
          publishedAt: true,
          hiddenAt: true,
          isEmendation: true,
          process: true,
        },
      },
      amendable: { select: amendableSelect },
      promotedProposal: { select: { id: true, number: true } },
    },
  });
  if (!amendment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Amendment not found." });
  }
  return amendment;
}

export function referenceFor(
  process: { referencePrefix: string },
  number: number | null,
): string | null {
  return number ? formatReference(process.referencePrefix, number) : null;
}

/**
 * Validates amendment text: title and body rules, the process length limit,
 * and that something actually changed.
 */
export function validateAmendmentContent(
  content: { title: string; body: string },
  amendable: { title: string; body: string },
  maxChars: number,
) {
  const parsed = amendmentContentSchema.safeParse(content);
  if (!parsed.success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: parsed.error.issues[0]?.message ?? "Check the amendment text.",
    });
  }
  assertBodyLength(parsed.data.body, maxChars);
  if (
    parsed.data.title === amendable.title.trim() &&
    parsed.data.body === amendable.body.trim()
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Change the title or the text to propose an amendment.",
    });
  }
  return parsed.data;
}

/** Official and meeting-born proposals have no participant author; ADMIN reacts. */
export function isAdminOwned(amendable: {
  isOfficial: boolean;
  meetingId: string | null;
}): boolean {
  return amendable.isOfficial || amendable.meetingId !== null;
}

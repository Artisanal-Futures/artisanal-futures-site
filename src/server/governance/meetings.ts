import { randomBytes } from "node:crypto";

import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { Viewer } from "~/lib/governance/abilities";
import { registrationCodeFromBytes } from "~/lib/governance/meetings";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { formatReference } from "~/lib/governance/reference";
import { isGovernanceStaff } from "~/lib/governance/roles";

export const REGISTRATION_CODE_LENGTH = 8;

export function newRegistrationCode(): string {
  return registrationCodeFromBytes(randomBytes(REGISTRATION_CODE_LENGTH));
}

/** Published, unhidden meetings whose process (if any) is public. */
export function publicMeetingWhere(
  viewer: Viewer,
): Prisma.GovernanceMeetingWhereInput {
  if (viewer && isGovernanceStaff(viewer.role)) {
    return { publishedAt: { not: null } };
  }
  return {
    publishedAt: { not: null },
    hiddenAt: null,
    OR: [{ processId: null }, { process: { phase: { not: "DRAFT" } } }],
  };
}

const meetingProcessSelect = {
  id: true,
  slug: true,
  title: true,
  phase: true,
  endorsementsEnabled: true,
  commentsEnabled: true,
  amendmentsEnabled: true,
  officialProposalsEnabled: true,
  hideSupportCountsDuringSupporting: true,
} satisfies Prisma.GovernanceProcessSelect;

export const linkedProposalSelect = {
  id: true,
  title: true,
  number: true,
  state: true,
  answerPublishedAt: true,
  withdrawnAt: true,
  publishedAt: true,
  hiddenAt: true,
  isEmendation: true,
  process: {
    select: { slug: true, referencePrefix: true, phase: true },
  },
} satisfies Prisma.GovernanceProposalSelect;

type LinkedProposalRow = Prisma.GovernanceProposalGetPayload<{
  select: typeof linkedProposalSelect;
}>;

export function toLinkedProposal(row: LinkedProposalRow) {
  return {
    id: row.id,
    title: row.title,
    reference: row.number
      ? formatReference(row.process.referencePrefix, row.number)
      : null,
    state: row.state,
    answerPublishedAt: row.answerPublishedAt,
    withdrawnAt: row.withdrawnAt,
  };
}

/** Linked proposals a member of the public may open. */
export const visibleLinkedProposalWhere = {
  publishedAt: { not: null },
  hiddenAt: null,
  isEmendation: false,
  process: { phase: { not: "DRAFT" } },
} satisfies Prisma.GovernanceProposalWhereInput;

/**
 * Loads a meeting for public pages. Unpublished, hidden and draft-process
 * meetings are reported as missing to anyone who is not staff.
 */
export async function loadPublicMeeting(
  db: GovernanceDb,
  id: string,
  viewer: Viewer,
) {
  const meeting = await db.governanceMeeting.findFirst({
    where: { id, ...publicMeetingWhere(viewer) },
    include: {
      process: { select: meetingProcessSelect },
      linkedProposals: {
        where: visibleLinkedProposalWhere,
        select: linkedProposalSelect,
        orderBy: { publishedAt: "asc" },
      },
      bornProposals: {
        where: visibleLinkedProposalWhere,
        select: linkedProposalSelect,
        orderBy: { publishedAt: "asc" },
      },
    },
  });
  if (!meeting) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });
  }
  return meeting;
}

/**
 * Meeting comments need the meeting switch, and when the meeting belongs to
 * a process, that process's comment rules too.
 */
export function meetingCommentsOpen(meeting: {
  commentsEnabled: boolean;
  process: Parameters<typeof getEffectiveRules>[0] | null;
}): boolean {
  if (!meeting.commentsEnabled) return false;
  if (!meeting.process) return true;
  return getEffectiveRules(meeting.process).commentsOpen;
}

export function meetingLocationText(meeting: {
  locationName: string | null;
  address: string | null;
}): string | null {
  const parts = [meeting.locationName, meeting.address]
    .map((part) => part?.trim())
    .filter((part): part is string => !!part);
  return parts.length > 0 ? parts.join(", ") : null;
}

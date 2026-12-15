import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import {
  type Ability,
  denyMessage,
  type Viewer,
} from "~/lib/governance/abilities";
import { amendmentVisible } from "~/lib/governance/amendments";
import type { AmendmentsVisibility } from "~/lib/governance/constants";
import { isGovernanceStaff } from "~/lib/governance/roles";

import { loadProcess } from "./process-context";
import { getPublicProcesses } from "./processes";

export type SerializedAbility =
  | { ok: true; reason: null; message: null }
  | { ok: false; reason: string; message: string };

export function serializeAbility(ability: Ability): SerializedAbility {
  return ability.ok
    ? { ok: true, reason: null, message: null }
    : { ok: false, reason: ability.reason, message: denyMessage(ability.reason) };
}

export function forbidden(ability: Ability): void {
  if (!ability.ok) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: denyMessage(ability.reason),
    });
  }
}

/**
 * Picks the process for proposal pages. With a single public process the
 * process level is hidden, so a missing or stale slug falls back to it; with
 * several and no valid slug the caller shows a picker.
 */
export async function resolveListProcess(
  db: GovernanceDb,
  viewer: Viewer,
  slug: string | undefined,
) {
  const processes = await getPublicProcesses(db);
  const single = processes.length === 1 ? processes[0]! : null;

  if (slug) {
    try {
      const loaded = await loadProcess(db, { slug }, viewer);
      return { ...loaded, processes, single: processes.length <= 1 };
    } catch (error) {
      if (!(error instanceof TRPCError && error.code === "NOT_FOUND")) {
        throw error;
      }
    }
  }

  if (single) {
    const loaded = await loadProcess(db, { id: single.id }, viewer);
    return { ...loaded, processes, single: true };
  }

  return { process: null, rules: null, processes, single: false };
}

export async function assertCategory(
  db: GovernanceDb,
  processId: string,
  categoryId: string | null | undefined,
): Promise<string | null> {
  if (!categoryId) return null;
  const category = await db.governanceCategory.findFirst({
    where: { id: categoryId, processId },
    select: { id: true },
  });
  if (!category) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose a category from this process.",
    });
  }
  return category.id;
}

type ProposalVisibilityInput = {
  authorId: string;
  publishedAt: Date | null;
  hiddenAt: Date | null;
  isEmendation: boolean;
  process: { phase: string; amendmentsVisibility: string };
  /** For emendations: the author of the amended proposal, who must respond. */
  amendableAuthorId?: string | null;
  emendationOf?: { amendable: { authorId: string } } | null;
};

/** Include on proposal loads so `isProposalVisible` knows who must respond to an amendment. */
export const emendationOwnerInclude = {
  emendationOf: { select: { amendable: { select: { authorId: true } } } },
} as const;

/**
 * Whether the viewer may see the proposal: published and visible for
 * everyone, drafts for their author, hidden content for staff.
 */
export function isProposalVisible(
  viewer: Viewer,
  proposal: ProposalVisibilityInput,
): boolean {
  const isStaff = !!viewer && isGovernanceStaff(viewer.role);
  const isAuthor = !!viewer && viewer.id === proposal.authorId;
  return (
    (proposal.process.phase !== "DRAFT" || isStaff) &&
    (proposal.publishedAt !== null || isAuthor) &&
    (proposal.hiddenAt === null || isStaff) &&
    (!proposal.isEmendation ||
      amendmentVisible(
        proposal.process.amendmentsVisibility as AmendmentsVisibility,
        viewer?.id ?? null,
        proposal.authorId,
        isStaff,
        proposal.amendableAuthorId ??
          proposal.emendationOf?.amendable.authorId ??
          null,
      ))
  );
}

/** Throws NOT_FOUND unless `isProposalVisible`. */
export function assertProposalVisible(
  viewer: Viewer,
  proposal: ProposalVisibilityInput,
): void {
  if (!isProposalVisible(viewer, proposal)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
  }
}

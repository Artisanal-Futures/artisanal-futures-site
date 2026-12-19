import type { Prisma } from "generated/prisma";

import type { Viewer } from "~/lib/governance/abilities";
import type { AmendmentsVisibility } from "~/lib/governance/constants";
import { isGovernanceStaff } from "~/lib/governance/roles";

/** Non-staff never see DRAFT processes. */
export function publicProcessWhere(
  viewer: Viewer,
): Prisma.GovernanceProcessWhereInput {
  if (viewer && isGovernanceStaff(viewer.role)) return {};
  return { phase: { not: "DRAFT" } };
}

/**
 * Published, unhidden proposals of a process. Amendments are limited to
 * their authors, the amended proposal's author and staff when the process
 * restricts amendment visibility.
 */
export function visibleProposalWhere(
  viewer: Viewer,
  process: { id: string; amendmentsVisibility: AmendmentsVisibility },
): Prisma.GovernanceProposalWhereInput {
  const base: Prisma.GovernanceProposalWhereInput = {
    processId: process.id,
    publishedAt: { not: null },
    hiddenAt: null,
  };

  const restrictAmendments =
    process.amendmentsVisibility === "PARTICIPANTS" &&
    !(viewer && isGovernanceStaff(viewer.role));
  if (!restrictAmendments) return base;

  return {
    ...base,
    OR: [
      { isEmendation: false },
      ...(viewer
        ? [
            { isEmendation: true, authorId: viewer.id },
            {
              isEmendation: true,
              emendationOf: { amendable: { authorId: viewer.id } },
            },
          ]
        : []),
    ],
  };
}

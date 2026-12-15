import type { GovernanceDb } from "./types";

/** Processes visible to the public (anything past DRAFT), newest first. */
export function getPublicProcesses(db: GovernanceDb) {
  return db.governanceProcess.findMany({
    where: { phase: { not: "DRAFT" } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      slug: true,
      title: true,
      subtitle: true,
      phase: true,
      collectingStartsAt: true,
      collectingEndsAt: true,
      supportingStartsAt: true,
      supportingEndsAt: true,
      evaluatingStartsAt: true,
      evaluatingEndsAt: true,
      _count: {
        select: {
          proposals: {
            where: { publishedAt: { not: null }, hiddenAt: null },
          },
        },
      },
    },
  });
}

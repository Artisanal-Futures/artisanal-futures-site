import type { GovernanceDb } from "./types";
import { formatReference } from "~/lib/governance/reference";

import { followerIds, notify } from "./notify";

/**
 * Tells the proposal's author and followers about an implementation update.
 * Takes the transaction that wrote the update and returns the notification
 * ids that need an email, for `sendQueuedEmails` after commit.
 */
export async function notifyImplementationUpdated(
  db: GovernanceDb,
  input: { proposalId: string; actorId: string; updateId: string },
): Promise<string[]> {
  const proposal = await db.governanceProposal.findUniqueOrThrow({
    where: { id: input.proposalId },
    select: {
      id: true,
      title: true,
      number: true,
      authorId: true,
      processId: true,
      hiddenAt: true,
      process: { select: { referencePrefix: true } },
      implementation: { select: { status: true, progress: true } },
    },
  });
  if (proposal.hiddenAt || !proposal.implementation) return [];

  const reference =
    proposal.number != null
      ? formatReference(proposal.process.referencePrefix, proposal.number)
      : "";

  return notify(db, {
    kind: "IMPLEMENTATION_UPDATED",
    actorId: input.actorId,
    recipients: [
      proposal.authorId,
      ...(await followerIds(db, { proposalId: proposal.id })),
    ],
    data: {
      proposalTitle: proposal.title,
      reference,
      status: proposal.implementation.status,
      progress: proposal.implementation.progress,
      updateId: input.updateId,
    },
    url: `/governance/proposals/${proposal.id}`,
    links: { processId: proposal.processId, proposalId: proposal.id },
  });
}

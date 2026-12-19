import type { PrismaClient } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import {
  canSupport,
  canUnsupport,
  denyMessage,
  type Viewer,
} from "~/lib/governance/abilities";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { remainingSupports, visibleCount } from "~/lib/governance/supports";

import { withSerializableRetry } from "./transactions";

/**
 * Adds or removes the viewer's support. The limit and threshold are checked
 * inside a Serializable transaction so parallel clicks cannot exceed them.
 */
export async function toggleSupport(
  db: PrismaClient,
  {
    proposalId,
    viewer,
    action,
  }: {
    proposalId: string;
    viewer: NonNullable<Viewer>;
    action: "support" | "unsupport";
  },
) {
  return withSerializableRetry(db, async (tx) => {
    const proposal = await tx.governanceProposal.findUnique({
      where: { id: proposalId },
      include: { process: true },
    });
    if (!proposal) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
    }

    const [existing, userSupportsInProcess] = await Promise.all([
      tx.governanceProposalSupport.findUnique({
        where: { proposalId_userId: { proposalId, userId: viewer.id } },
        select: { proposalId: true },
      }),
      tx.governanceProposalSupport.count({
        where: { userId: viewer.id, processId: proposal.processId },
      }),
    ]);
    const supported = !!existing;

    const ability =
      action === "support"
        ? canSupport(viewer, proposal.process, proposal, {
            supported,
            userSupportsInProcess,
          })
        : canUnsupport(viewer, proposal.process, { supported });
    if (!ability.ok) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: denyMessage(ability.reason),
      });
    }

    if (action === "support") {
      await tx.governanceProposalSupport.create({
        data: {
          proposalId,
          userId: viewer.id,
          processId: proposal.processId,
        },
      });
    } else {
      await tx.governanceProposalSupport.delete({
        where: { proposalId_userId: { proposalId, userId: viewer.id } },
      });
    }

    const updated = await tx.governanceProposal.update({
      where: { id: proposalId },
      data: {
        supportsCount: { [action === "support" ? "increment" : "decrement"]: 1 },
      },
      select: { supportsCount: true },
    });

    const used = userSupportsInProcess + (action === "support" ? 1 : -1);
    return {
      supported: action === "support",
      supportsCount: visibleCount(
        getEffectiveRules(proposal.process),
        updated.supportsCount,
      ),
      remainingSupports: remainingSupports(
        proposal.process.supportLimitPerUser,
        used,
      ),
    };
  });
}

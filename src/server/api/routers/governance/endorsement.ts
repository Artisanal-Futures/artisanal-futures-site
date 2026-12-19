import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { canEndorse } from "~/lib/governance/abilities";
import { publicUserSelect } from "~/lib/public-user";
import {
  createTRPCRouter,
  participantProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { notifyProposalEndorsed } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import {
  assertProposalVisible,
  emendationOwnerInclude,
  forbidden,
} from "~/server/governance/proposal-view";
import { withSerializableRetry } from "~/server/governance/transactions";
import { toViewer } from "~/server/governance/types";

const ENDORSER_LIMIT = 100;

const proposalInput = z.object({ proposalId: z.string().min(1) });

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });

export const governanceEndorsementRouter = createTRPCRouter({
  listEndorsers: publicProcedure
    .input(proposalInput)
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.proposalId },
        include: { process: true, ...emendationOwnerInclude },
      });
      if (!proposal) throw notFound();
      assertProposalVisible(viewer, proposal);

      const rows = await ctx.db.governanceProposalEndorsement.findMany({
        where: { proposalId: proposal.id },
        orderBy: { createdAt: "desc" },
        take: ENDORSER_LIMIT,
        select: { user: { select: publicUserSelect } },
      });
      return {
        count: proposal.endorsementsCount,
        endorsers: rows.map((row) => row.user),
      };
    }),

  endorse: participantProcedure
    .input(proposalInput)
    .mutation(({ ctx, input }) =>
      toggleEndorsement(ctx, input.proposalId, true),
    ),

  unendorse: participantProcedure
    .input(proposalInput)
    .mutation(({ ctx, input }) =>
      toggleEndorsement(ctx, input.proposalId, false),
    ),
});

async function toggleEndorsement(
  ctx: {
    db: Parameters<typeof withSerializableRetry>[0];
    session: Parameters<typeof toViewer>[0];
  },
  proposalId: string,
  endorse: boolean,
) {
  const viewer = toViewer(ctx.session)!;
  const { emailIds, ...result } = await withSerializableRetry(
    ctx.db,
    async (tx) => {
      const proposal = await tx.governanceProposal.findUnique({
        where: { id: proposalId },
        include: { process: true, ...emendationOwnerInclude },
      });
      if (!proposal) throw notFound();
      assertProposalVisible(viewer, proposal);
      forbidden(canEndorse(viewer, proposal.process, proposal));

      const key = { proposalId_userId: { proposalId, userId: viewer.id } };
      const existing = await tx.governanceProposalEndorsement.findUnique({
        where: key,
        select: { proposalId: true },
      });

      let changed = false;
      if (endorse && !existing) {
        await tx.governanceProposalEndorsement.create({
          data: { proposalId, userId: viewer.id },
        });
        changed = true;
      } else if (!endorse && existing) {
        await tx.governanceProposalEndorsement.delete({ where: key });
        changed = true;
      }

      const { endorsementsCount } = changed
        ? await tx.governanceProposal.update({
            where: { id: proposalId },
            data: {
              endorsementsCount: endorse ? { increment: 1 } : { decrement: 1 },
            },
            select: { endorsementsCount: true },
          })
        : proposal;

      const emailIds =
        endorse && changed
          ? await notifyProposalEndorsed(tx, { proposalId, actorId: viewer.id })
          : [];

      return {
        proposalId,
        endorsed: endorse,
        changed,
        endorsementsCount,
        authorId: proposal.authorId,
        processId: proposal.processId,
        emailIds,
      };
    },
  );
  sendQueuedEmails(emailIds);
  return result;
}

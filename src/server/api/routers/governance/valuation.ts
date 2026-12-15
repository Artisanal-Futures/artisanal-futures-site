import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { GovernanceDb } from "~/server/governance/types";
import {
  canCreateOfficialProposal,
  canPublishAnswer,
  canValuate,
} from "~/lib/governance/abilities";
import { PROPOSAL_STATES } from "~/lib/governance/constants";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { formatReference } from "~/lib/governance/reference";
import { publicUserSelect } from "~/lib/public-user";
import {
  draftAnswerSchema,
  evaluationNoteSchema,
  officialProposalSchema,
  publishAnswerSchema,
} from "~/lib/validators/governance";
import {
  adminOnlyProcedure,
  createTRPCRouter,
  staffProcedure,
} from "~/server/api/trpc";
import { logGovernanceAction } from "~/server/governance/activity-log";
import {
  notifyProposalPublished,
  notifyProposalStateChanged,
  notifyValuatorAssigned,
} from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import {
  assertCategory,
  forbidden,
  serializeAbility,
} from "~/server/governance/proposal-view";
import {
  assertBodyLength,
  publishProposal,
} from "~/server/governance/proposals";
import { closeIfOverdue, lockProposal } from "~/server/governance/ratification";
import { isUniqueViolation } from "~/server/governance/transactions";
import { toViewer } from "~/server/governance/types";

function proposalRef(proposal: {
  title: string;
  number: number | null;
  process: { referencePrefix: string };
}) {
  return {
    proposalTitle: proposal.title,
    reference:
      proposal.number == null
        ? null
        : formatReference(proposal.process.referencePrefix, proposal.number),
  };
}

const proposalInput = z.object({ proposalId: z.string().min(1) });

async function loadForValuation(db: GovernanceDb, proposalId: string) {
  const proposal = await db.governanceProposal.findUnique({
    where: { id: proposalId },
    include: { process: true },
  });
  if (!proposal?.publishedAt) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
  }
  return proposal;
}

export const governanceValuationRouter = createTRPCRouter({
  list: staffProcedure
    .input(
      z
        .object({
          processId: z.string().min(1).optional(),
          state: z.enum(PROPOSAL_STATES).optional(),
          assignedToMe: z.boolean().optional(),
          hidden: z.boolean().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const where: Prisma.GovernanceProposalWhereInput = {
        publishedAt: { not: null },
        isEmendation: false,
        ...(input?.processId ? { processId: input.processId } : {}),
        ...(input?.state ? { state: input.state } : {}),
        ...(input?.assignedToMe
          ? { valuators: { some: { userId: ctx.session.user.id } } }
          : {}),
        ...(input?.hidden === undefined
          ? {}
          : { hiddenAt: input.hidden ? { not: null } : null }),
      };
      const rows = await ctx.db.governanceProposal.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }],
        select: {
          id: true,
          number: true,
          title: true,
          state: true,
          draftState: true,
          withdrawnAt: true,
          hiddenAt: true,
          isOfficial: true,
          supportsCount: true,
          commentsCount: true,
          publishedAt: true,
          process: {
            select: { id: true, title: true, referencePrefix: true },
          },
          valuators: { select: { user: { select: publicUserSelect } } },
        },
      });
      return rows.map(({ process, valuators, ...row }) => ({
        ...row,
        reference: formatReference(process.referencePrefix, row.number ?? 0),
        processTitle: process.title,
        processId: process.id,
        valuators: valuators.map((v) => v.user),
        assignedToMe: valuators.some((v) => v.user.id === ctx.session.user.id),
      }));
    }),

  get: staffProcedure.input(proposalInput).query(async ({ ctx, input }) => {
    const viewer = toViewer(ctx.session);
    const proposal = await ctx.db.governanceProposal.findUnique({
      where: { id: input.proposalId },
      include: {
        process: true,
        author: { select: publicUserSelect },
        category: { select: { id: true, name: true } },
        valuators: {
          include: { user: { select: publicUserSelect } },
          orderBy: { createdAt: "asc" },
        },
        evaluationNotes: {
          include: { author: { select: publicUserSelect } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!proposal?.publishedAt) return null;

    const staff = await ctx.db.user.findMany({
      where: { role: { in: ["ADMIN", "MANAGER"] } },
      select: publicUserSelect,
      orderBy: { name: "asc" },
    });

    const { process, valuators, evaluationNotes, ...rest } = proposal;
    return {
      proposal: {
        ...rest,
        reference: formatReference(
          process.referencePrefix,
          proposal.number ?? 0,
        ),
      },
      process: {
        id: process.id,
        slug: process.slug,
        title: process.title,
        phase: process.phase,
        answersWithCosts: process.answersWithCosts,
      },
      rules: getEffectiveRules(process),
      valuators: valuators.map((v) => v.user),
      notes: evaluationNotes,
      staff,
      abilities: {
        valuate: serializeAbility(canValuate(viewer, process)),
        publishAnswer: serializeAbility(canPublishAnswer(viewer, process)),
      },
    };
  }),

  assignValuator: staffProcedure
    .input(proposalInput.extend({ userId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canValuate(viewer, proposal.process));

      const user = await ctx.db.user.findUnique({
        where: { id: input.userId },
        select: { id: true, role: true, name: true },
      });
      if (!user || (user.role !== "ADMIN" && user.role !== "MANAGER")) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only managers and administrators can evaluate proposals.",
        });
      }

      let emailIds: string[];
      try {
        emailIds = await ctx.db.$transaction(async (tx) => {
          await tx.governanceValuatorAssignment.create({
            data: {
              proposalId: proposal.id,
              userId: user.id,
              assignedById: ctx.session.user.id,
            },
          });
          await logGovernanceAction(tx, {
            actorId: ctx.session.user.id,
            actorRole: ctx.session.user.role,
            action: "proposal.valuator_assign",
            target: { type: "proposal", id: proposal.id },
            processId: proposal.processId,
            data: { ...proposalRef(proposal), valuatorName: user.name },
          });
          return notifyValuatorAssigned(tx, {
            proposalId: proposal.id,
            valuatorId: user.id,
            actorId: ctx.session.user.id,
          });
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        return { assignedUserId: null, message: "Already assigned." };
      }
      sendQueuedEmails(emailIds);
      return { assignedUserId: user.id, message: "Evaluator assigned." };
    }),

  unassignValuator: staffProcedure
    .input(proposalInput.extend({ userId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canValuate(viewer, proposal.process));
      const valuator = await ctx.db.user.findUnique({
        where: { id: input.userId },
        select: { name: true },
      });
      await ctx.db.$transaction(async (tx) => {
        const { count } = await tx.governanceValuatorAssignment.deleteMany({
          where: { proposalId: proposal.id, userId: input.userId },
        });
        if (count === 0) return;
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.valuator_unassign",
          target: { type: "proposal", id: proposal.id },
          processId: proposal.processId,
          data: {
            ...proposalRef(proposal),
            valuatorName: valuator?.name ?? null,
          },
        });
      });
      return { message: "Evaluator removed." };
    }),

  addNote: staffProcedure
    .input(evaluationNoteSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canValuate(viewer, proposal.process));
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceEvaluationNote.create({
          data: {
            proposalId: proposal.id,
            authorId: ctx.session.user.id,
            body: input.body,
          },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.note_add",
          target: { type: "proposal", id: proposal.id },
          processId: proposal.processId,
          data: proposalRef(proposal),
        });
      });
      return { message: "Note added." };
    }),

  saveDraftAnswer: staffProcedure
    .input(draftAnswerSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canValuate(viewer, proposal.process));
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceProposal.update({
          where: { id: proposal.id },
          data: {
            draftState: input.state,
            draftAnswer: input.answer ?? null,
            draftCostCents: input.costCents ?? null,
            draftUpdatedAt: new Date(),
            draftUpdatedById: ctx.session.user.id,
          },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.draft_answer_save",
          target: { type: "proposal", id: proposal.id },
          processId: proposal.processId,
          data: { ...proposalRef(proposal), draftState: input.state },
        });
      });
      return { message: "Draft answer saved." };
    }),

  setEvaluating: staffProcedure
    .input(proposalInput)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canValuate(viewer, proposal.process));
      if (proposal.withdrawnAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Withdrawn proposals cannot be evaluated.",
        });
      }
      if (proposal.state !== "NOT_ANSWERED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This proposal already has a published state.",
        });
      }
      const emailIds = await ctx.db.$transaction(async (tx) => {
        await tx.governanceProposal.update({
          where: { id: proposal.id },
          data: {
            state: "EVALUATING",
            answerPublishedAt: new Date(),
            answeredById: ctx.session.user.id,
          },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.set_evaluating",
          target: { type: "proposal", id: proposal.id },
          processId: proposal.processId,
          data: { ...proposalRef(proposal), from: proposal.state },
        });
        return notifyProposalStateChanged(tx, {
          proposalId: proposal.id,
          actorId: ctx.session.user.id,
          state: "EVALUATING",
        });
      });
      sendQueuedEmails(emailIds);
      return {
        proposalId: proposal.id,
        previousState: proposal.state,
        state: "EVALUATING" as const,
        message: "Marked as evaluating.",
      };
    }),

  publishAnswer: adminOnlyProcedure
    .input(publishAnswerSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await loadForValuation(ctx.db, input.proposalId);
      forbidden(canPublishAnswer(viewer, proposal.process));
      if (proposal.withdrawnAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Withdrawn proposals cannot be answered.",
        });
      }

      const needsCosts =
        proposal.process.answersWithCosts && input.state === "ACCEPTED";
      if (
        needsCosts &&
        (input.costCents == null || !input.costReport || !input.executionPeriod)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Accepted answers in this process need a cost, a cost report and an execution period.",
        });
      }

      // A vote past its window is closed first so its result stands.
      const pendingVote = await ctx.db.governanceRatification.findFirst({
        where: { proposalId: proposal.id, status: "OPEN" },
        select: { id: true, status: true, closesAt: true },
      });
      if (pendingVote) await closeIfOverdue(ctx.db, pendingVote);

      const emailIds = await ctx.db.$transaction(async (tx) => {
        // Same row lock as opening a member vote, so the two can't interleave.
        await lockProposal(tx, proposal.id);
        if (input.state !== "ACCEPTED") {
          const openVote = await tx.governanceRatification.findFirst({
            where: { proposalId: proposal.id, status: "OPEN" },
            select: { id: true },
          });
          if (openVote) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "Cancel the open member vote first.",
            });
          }
        }
        await tx.governanceProposal.update({
          where: { id: proposal.id },
          data: {
            state: input.state,
            answer: input.answer ?? null,
            costCents: input.costCents ?? null,
            costReport: input.costReport ?? null,
            executionPeriod: input.executionPeriod ?? null,
            answerPublishedAt: new Date(),
            answeredById: ctx.session.user.id,
            draftState: input.state,
            draftAnswer: input.answer ?? null,
            draftCostCents: input.costCents ?? null,
            draftUpdatedAt: new Date(),
            draftUpdatedById: ctx.session.user.id,
          },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.answer_publish",
          target: { type: "proposal", id: proposal.id },
          processId: proposal.processId,
          data: {
            ...proposalRef(proposal),
            from: proposal.state,
            to: input.state,
          },
        });
        return proposal.state === input.state
          ? []
          : notifyProposalStateChanged(tx, {
              proposalId: proposal.id,
              actorId: ctx.session.user.id,
              state: input.state,
            });
      });
      sendQueuedEmails(emailIds);
      return {
        proposalId: proposal.id,
        previousState: proposal.state,
        state: input.state,
        message: "Answer published.",
      };
    }),

  createOfficial: adminOnlyProcedure
    .input(officialProposalSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const process = await ctx.db.governanceProcess.findUnique({
        where: { id: input.processId },
      });
      if (!process) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Process not found.",
        });
      }
      forbidden(canCreateOfficialProposal(viewer, process));
      assertBodyLength(input.body, process.proposalBodyMaxChars);
      const categoryId = await assertCategory(
        ctx.db,
        process.id,
        input.categoryId,
      );

      if (input.meetingId) {
        const meeting = await ctx.db.governanceMeeting.findUnique({
          where: { id: input.meetingId },
          select: { id: true },
        });
        if (!meeting) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Meeting not found.",
          });
        }
      }

      const published = await ctx.db.$transaction(async (tx) => {
        const created = await tx.governanceProposal.create({
          data: {
            processId: process.id,
            authorId: ctx.session.user.id,
            title: input.title,
            body: input.body,
            categoryId,
            isOfficial: !input.meetingId,
            meetingId: input.meetingId ?? null,
          },
          select: { id: true },
        });
        const published = await publishProposal(tx, created.id);
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "proposal.official_create",
          target: { type: "proposal", id: published.id },
          processId: published.processId,
          data: proposalRef({ ...published, process }),
        });
        const emailIds = await notifyProposalPublished(tx, {
          proposalId: published.id,
          actorId: ctx.session.user.id,
        });
        return { ...published, emailIds };
      });
      const { emailIds, ...result } = published;
      sendQueuedEmails(emailIds);
      return { ...result, message: "Official proposal published." };
    }),
});

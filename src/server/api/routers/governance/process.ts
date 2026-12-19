import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  canTransition,
  isForwardTransition,
} from "~/lib/governance/phase-rules";
import { isGovernanceStaff } from "~/lib/governance/roles";
import {
  processFormSchema,
  processUpdateSchema,
  setPhaseSchema,
} from "~/lib/validators/governance";
import {
  adminOnlyProcedure,
  createTRPCRouter,
  publicProcedure,
  staffProcedure,
} from "~/server/api/trpc";
import { logGovernanceAction } from "~/server/governance/activity-log";
import { notifyPhaseChanged } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import { loadProcess } from "~/server/governance/process-context";
import { getPublicProcesses } from "~/server/governance/processes";
import { toViewer } from "~/server/governance/types";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}

function toProcessData(input: z.infer<typeof processFormSchema>) {
  return {
    ...input,
    referencePrefix: input.referencePrefix.toUpperCase(),
    subtitle: input.subtitle ?? null,
    collectingStartsAt: input.collectingStartsAt ?? null,
    collectingEndsAt: input.collectingEndsAt ?? null,
    supportingStartsAt: input.supportingStartsAt ?? null,
    supportingEndsAt: input.supportingEndsAt ?? null,
    evaluatingStartsAt: input.evaluatingStartsAt ?? null,
    evaluatingEndsAt: input.evaluatingEndsAt ?? null,
    proposalLimitPerUser: input.proposalLimitPerUser ?? null,
    editWindowMinutes: input.editWindowMinutes ?? null,
    supportLimitPerUser: input.supportLimitPerUser ?? null,
    supportThreshold: input.supportThreshold ?? null,
    description:
      input.description == null
        ? undefined
        : (input.description as Prisma.InputJsonValue),
  };
}

const UNTRACKED_FIELDS = new Set(["updatedAt"]);

/** Names of columns whose value differs between two rows. */
function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  return Object.keys(after).filter(
    (key) =>
      !UNTRACKED_FIELDS.has(key) &&
      JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
}

const slugConflict = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "Another process already uses that slug.",
  });

export const governanceProcessRouter = createTRPCRouter({
  listPublic: publicProcedure.query(({ ctx }) => getPublicProcesses(ctx.db)),

  getBySlug: publicProcedure
    .input(z.object({ slug: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const { process, rules } = await loadProcess(
        ctx.db,
        { slug: input.slug },
        viewer,
      );
      const [categories, publishedCount] = await Promise.all([
        ctx.db.governanceCategory.findMany({
          where: { processId: process.id },
          orderBy: [{ position: "asc" }, { name: "asc" }],
          select: { id: true, name: true, description: true },
        }),
        ctx.db.governanceProposal.count({
          where: {
            processId: process.id,
            publishedAt: { not: null },
            hiddenAt: null,
            isEmendation: false,
          },
        }),
      ]);
      return {
        process,
        rules,
        categories,
        publishedCount,
        viewer: {
          signedIn: !!viewer,
          isStaff: !!viewer && isGovernanceStaff(viewer.role),
        },
      };
    }),

  adminList: staffProcedure.query(({ ctx }) =>
    ctx.db.governanceProcess.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        phase: true,
        phaseChangedAt: true,
        proposalBodyMaxChars: true,
        officialProposalsEnabled: true,
        createdAt: true,
        _count: {
          select: {
            proposals: { where: { publishedAt: { not: null } } },
            meetings: true,
          },
        },
      },
    }),
  ),

  adminGet: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const process = await ctx.db.governanceProcess.findUnique({
        where: { id: input.id },
        include: {
          categories: { orderBy: [{ position: "asc" }, { name: "asc" }] },
          _count: {
            select: {
              proposals: true,
            },
          },
        },
      });
      if (!process) return null;
      const publishedCount = await ctx.db.governanceProposal.count({
        where: { processId: process.id, publishedAt: { not: null } },
      });
      return { ...process, publishedCount };
    }),

  create: adminOnlyProcedure
    .input(processFormSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const data = await ctx.db.$transaction(async (tx) => {
          const created = await tx.governanceProcess.create({
            data: { ...toProcessData(input), createdById: ctx.session.user.id },
          });
          await logGovernanceAction(tx, {
            actorId: ctx.session.user.id,
            actorRole: ctx.session.user.role,
            action: "process.create",
            target: { type: "process", id: created.id },
            processId: created.id,
            data: { processTitle: created.title },
          });
          return created;
        });
        return { data, message: "Process created." };
      } catch (error) {
        if (isUniqueViolation(error)) throw slugConflict();
        throw error;
      }
    }),

  update: adminOnlyProcedure
    .input(processUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...rest } = input;
      try {
        const data = await ctx.db.$transaction(async (tx) => {
          const before = await tx.governanceProcess.findUnique({
            where: { id },
          });
          const updated = await tx.governanceProcess.update({
            where: { id },
            data: toProcessData(rest),
          });
          if (before) {
            const changes = changedFields(before, updated);
            if (changes.length > 0) {
              await logGovernanceAction(tx, {
                actorId: ctx.session.user.id,
                actorRole: ctx.session.user.role,
                action: "process.update",
                target: { type: "process", id: updated.id },
                processId: updated.id,
                data: { processTitle: updated.title, changes },
              });
            }
          }
          return updated;
        });
        return { data, message: "Process saved." };
      } catch (error) {
        if (isUniqueViolation(error)) throw slugConflict();
        throw error;
      }
    }),

  setPhase: adminOnlyProcedure
    .input(setPhaseSchema)
    .mutation(async ({ ctx, input }) => {
      const current = await ctx.db.governanceProcess.findUnique({
        where: { id: input.id },
        select: { id: true, phase: true, title: true },
      });
      if (!current) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Process not found.",
        });
      }

      const publishedCount = await ctx.db.governanceProposal.count({
        where: { processId: current.id, publishedAt: { not: null } },
      });
      const transition = canTransition(current.phase, input.phase, {
        publishedCount,
      });
      if (!transition.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            transition.reason === "same_phase"
              ? "The process is already in that phase."
              : "This process has published proposals, so it cannot go back to draft.",
        });
      }

      const forward = isForwardTransition(current.phase, input.phase);
      const { data, emailIds } = await ctx.db.$transaction(async (tx) => {
        const data = await tx.governanceProcess.update({
          where: { id: current.id },
          data: { phase: input.phase, phaseChangedAt: new Date() },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "process.phase_change",
          target: { type: "process", id: current.id },
          processId: current.id,
          data: {
            processTitle: data.title,
            from: current.phase,
            to: input.phase,
          },
        });
        const emailIds = forward
          ? await notifyPhaseChanged(tx, {
              processId: current.id,
              actorId: ctx.session.user.id,
              phase: input.phase,
            })
          : [];
        return { data, emailIds };
      });
      sendQueuedEmails(emailIds);

      return { data, forward, message: "Phase updated." };
    }),

  delete: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const process = await ctx.db.governanceProcess.findUnique({
        where: { id: input.id },
        select: {
          phase: true,
          title: true,
          _count: { select: { proposals: true } },
        },
      });
      if (!process) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Process not found.",
        });
      }
      if (process.phase !== "DRAFT" || process._count.proposals > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only draft processes without proposals can be deleted.",
        });
      }
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceProcess.delete({ where: { id: input.id } });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "process.delete",
          target: { type: "process", id: input.id },
          processId: null,
          data: { processTitle: process.title },
        });
      });
      return { message: "Process deleted." };
    }),
});

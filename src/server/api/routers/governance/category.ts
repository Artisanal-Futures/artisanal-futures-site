import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  categoryCreateSchema,
  categoryUpdateSchema,
} from "~/lib/validators/governance";
import {
  adminOnlyProcedure,
  createTRPCRouter,
  publicProcedure,
} from "~/server/api/trpc";
import { logGovernanceAction } from "~/server/governance/activity-log";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}

const nameConflict = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "This process already has a category with that name.",
  });

export const governanceCategoryRouter = createTRPCRouter({
  list: publicProcedure
    .input(z.object({ processId: z.string().min(1) }))
    .query(({ ctx, input }) =>
      ctx.db.governanceCategory.findMany({
        where: {
          processId: input.processId,
          process: { phase: { not: "DRAFT" } },
        },
        orderBy: [{ position: "asc" }, { name: "asc" }],
        select: { id: true, name: true, description: true },
      }),
    ),

  create: adminOnlyProcedure
    .input(categoryCreateSchema)
    .mutation(async ({ ctx, input }) => {
      const last = await ctx.db.governanceCategory.findFirst({
        where: { processId: input.processId },
        orderBy: { position: "desc" },
        select: { position: true },
      });
      try {
        const data = await ctx.db.$transaction(async (tx) => {
          const createdFull = await tx.governanceCategory.create({
            data: {
              processId: input.processId,
              name: input.name,
              description: input.description ?? null,
              position: (last?.position ?? -1) + 1,
            },
            include: { process: { select: { title: true } } },
          });
          const { process: createdProcess, ...created } = createdFull;
          await logGovernanceAction(tx, {
            actorId: ctx.session.user.id,
            actorRole: ctx.session.user.role,
            action: "category.create",
            target: { type: "category", id: created.id },
            processId: created.processId,
            data: {
              categoryName: created.name,
              processTitle: createdProcess.title,
            },
          });
          return created;
        });
        return { data, message: "Category added." };
      } catch (error) {
        if (isUniqueViolation(error)) throw nameConflict();
        throw error;
      }
    }),

  update: adminOnlyProcedure
    .input(categoryUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const data = await ctx.db.$transaction(async (tx) => {
          const updatedFull = await tx.governanceCategory.update({
            where: { id: input.id },
            data: { name: input.name, description: input.description ?? null },
            include: { process: { select: { title: true } } },
          });
          const { process: updatedProcess, ...updated } = updatedFull;
          await logGovernanceAction(tx, {
            actorId: ctx.session.user.id,
            actorRole: ctx.session.user.role,
            action: "category.update",
            target: { type: "category", id: updated.id },
            processId: updated.processId,
            data: {
              categoryName: updated.name,
              processTitle: updatedProcess.title,
            },
          });
          return updated;
        });
        return { data, message: "Category saved." };
      } catch (error) {
        if (isUniqueViolation(error)) throw nameConflict();
        throw error;
      }
    }),

  delete: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.$transaction(async (tx) => {
        const deleted = await tx.governanceCategory.delete({
          where: { id: input.id },
          include: { process: { select: { title: true } } },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "category.delete",
          target: { type: "category", id: deleted.id },
          processId: deleted.processId,
          data: {
            categoryName: deleted.name,
            processTitle: deleted.process.title,
          },
        });
      });
      return { message: "Category removed." };
    }),

  reorder: adminOnlyProcedure
    .input(
      z.object({
        processId: z.string().min(1),
        orderedIds: z.array(z.string().min(1)).min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.$transaction(async (tx) => {
        let changed = 0;
        for (const [position, id] of input.orderedIds.entries()) {
          const { count } = await tx.governanceCategory.updateMany({
            where: { id, processId: input.processId, NOT: { position } },
            data: { position },
          });
          changed += count;
        }
        if (changed === 0) return;
        const process = await tx.governanceProcess.findUnique({
          where: { id: input.processId },
          select: { title: true },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "category.reorder",
          target: { type: "process", id: input.processId },
          processId: input.processId,
          data: {
            processTitle: process?.title ?? "",
            count: input.orderedIds.length,
          },
        });
      });
      return { message: "Order saved." };
    }),
});

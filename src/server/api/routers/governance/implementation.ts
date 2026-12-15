import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { ImplementationRatification } from "~/lib/governance/implementation";
import type { GovernanceDb } from "~/server/governance/types";
import {
  canTrackImplementation,
  hiddenByRatification,
  implementationVisible,
  normalizeProgress,
} from "~/lib/governance/implementation";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { excerpt } from "~/lib/governance/plain-text";
import { formatReference } from "~/lib/governance/reference";
import { isGovernanceStaff } from "~/lib/governance/roles";
import { publicUserSelect } from "~/lib/public-user";
import {
  deleteImplementationUpdateSchema,
  editImplementationUpdateSchema,
  implementationForProcessSchema,
  implementationForProposalSchema,
  postImplementationUpdateSchema,
} from "~/lib/validators/governance-implementation";
import {
  createTRPCRouter,
  publicProcedure,
  staffProcedure,
} from "~/server/api/trpc";
import { logGovernanceAction } from "~/server/governance/activity-log";
import { notifyImplementationUpdated } from "~/server/governance/implementation-notify";
import { sendQueuedEmails } from "~/server/governance/notify";
import { loadProcess } from "~/server/governance/process-context";
import {
  assertProposalVisible,
  emendationOwnerInclude,
} from "~/server/governance/proposal-view";
import { toViewer } from "~/server/governance/types";

const notFound = (message = "Proposal not found.") =>
  new TRPCError({ code: "NOT_FOUND", message });

const updateSelect = {
  id: true,
  body: true,
  status: true,
  progress: true,
  editedAt: true,
  createdAt: true,
  authorId: true,
} satisfies Prisma.GovernanceImplementationUpdateSelect;

/** Resolves update authors to public profiles in one query. */
async function authorMap(db: GovernanceDb, ids: string[]) {
  const users = await db.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: publicUserSelect,
  });
  return new Map(users.map((u) => [u.id, u]));
}

/** The newest closed member vote, for `implementationVisible`. */
const latestClosedVote = {
  ratifications: {
    where: { status: "CLOSED" },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { status: true, outcome: true },
  },
} satisfies Prisma.GovernanceProposalInclude;

function voteState(proposal: {
  process: ImplementationRatification["process"];
  ratifications: NonNullable<ImplementationRatification["latestClosed"]>[];
}): ImplementationRatification {
  return {
    process: proposal.process,
    latestClosed: proposal.ratifications[0] ?? null,
  };
}

const authorName = (
  user: { name: string | null; username: string | null } | undefined,
) => user?.name?.trim() ?? user?.username ?? "Staff";

export const governanceImplementationRouter = createTRPCRouter({
  /** Public. Null unless the proposal is accepted, visible and has tracking. */
  forProposal: publicProcedure
    .input(implementationForProposalSchema)
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.proposalId },
        include: {
          process: true,
          implementation: {
            include: {
              updates: {
                orderBy: { createdAt: "desc" },
                select: updateSelect,
              },
            },
          },
          ...latestClosedVote,
          ...emendationOwnerInclude,
        },
      });
      if (!proposal) throw notFound();
      assertProposalVisible(viewer, proposal);

      const rules = getEffectiveRules(proposal.process);
      const { implementation } = proposal;
      const vote = voteState(proposal);
      const notRatified = hiddenByRatification(vote);
      const isStaff = !!viewer && isGovernanceStaff(viewer.role);
      // Staff still see tracking after a failed member vote, with a flag.
      const visible =
        notRatified && isStaff
          ? implementationVisible(proposal, rules, {
              process: { ratificationEnabled: false },
              latestClosed: null,
            })
          : implementationVisible(proposal, rules, vote);
      if (!implementation || !visible) return null;

      const authors = await authorMap(
        ctx.db,
        implementation.updates.map((u) => u.authorId),
      );
      return {
        status: implementation.status,
        progress: implementation.progress,
        startedAt: implementation.startedAt,
        completedAt: implementation.completedAt,
        updatedAt: implementation.updatedAt,
        /** Only ever true for staff: the public gets null instead. */
        notRatified,
        updates: implementation.updates.map(({ authorId, ...update }) => ({
          ...update,
          authorName: authorName(authors.get(authorId)),
        })),
      };
    }),

  /** Public. Accepted proposals of a process with their progress. */
  listForProcess: publicProcedure
    .input(implementationForProcessSchema)
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const { process, rules } = await loadProcess(
        ctx.db,
        { slug: input.processSlug },
        viewer,
      );
      if (!rules.answersVisible) {
        return {
          process: { title: process.title, slug: process.slug },
          visible: false as const,
          items: [],
        };
      }
      const rows = await ctx.db.governanceProposal.findMany({
        where: {
          processId: process.id,
          state: "ACCEPTED",
          publishedAt: { not: null },
          withdrawnAt: null,
          hiddenAt: null,
          isEmendation: false,
        },
        orderBy: [{ number: "asc" }],
        select: {
          id: true,
          number: true,
          title: true,
          ...latestClosedVote,
          implementation: {
            select: {
              status: true,
              progress: true,
              updatedAt: true,
              updates: {
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { body: true, createdAt: true },
              },
            },
          },
        },
      });
      const isStaff = !!viewer && isGovernanceStaff(viewer.role);
      const withVote = rows.map((row) => ({
        row,
        notRatified: hiddenByRatification({
          process,
          latestClosed: row.ratifications[0] ?? null,
        }),
      }));
      return {
        process: { title: process.title, slug: process.slug },
        visible: true as const,
        items: withVote
          .filter(({ notRatified }) => isStaff || !notRatified)
          .map(({ row, notRatified }) => {
            const impl = row.implementation;
            const last = impl?.updates[0];
            return {
              proposalId: row.id,
              reference: formatReference(
                process.referencePrefix,
                row.number ?? 0,
              ),
              title: row.title,
              status: impl?.status ?? ("NOT_STARTED" as const),
              progress: impl?.progress ?? 0,
              lastUpdate: last
                ? {
                    excerpt: excerpt(last.body, 160),
                    createdAt: last.createdAt,
                  }
                : null,
              notRatified,
            };
          }),
      };
    }),

  /** Staff. Accepted proposals and anything already tracked. */
  adminList: staffProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.governanceProposal.findMany({
      where: {
        publishedAt: { not: null },
        isEmendation: false,
        OR: [{ state: "ACCEPTED" }, { implementation: { isNot: null } }],
      },
      orderBy: [{ publishedAt: "desc" }],
      select: {
        id: true,
        number: true,
        title: true,
        state: true,
        withdrawnAt: true,
        hiddenAt: true,
        process: {
          select: {
            id: true,
            title: true,
            referencePrefix: true,
            ratificationEnabled: true,
          },
        },
        ...latestClosedVote,
        implementation: {
          select: {
            status: true,
            progress: true,
            updatedAt: true,
            _count: { select: { updates: true } },
          },
        },
      },
    });
    return rows.map(({ process, implementation, ratifications, ...row }) => ({
      id: row.id,
      title: row.title,
      reference: formatReference(process.referencePrefix, row.number ?? 0),
      processId: process.id,
      processTitle: process.title,
      accepted: row.state === "ACCEPTED" && !row.withdrawnAt,
      hidden: !!row.hiddenAt,
      tracked: !!implementation,
      status: implementation?.status ?? ("NOT_STARTED" as const),
      progress: implementation?.progress ?? 0,
      updatedAt: implementation?.updatedAt ?? null,
      updatesCount: implementation?._count.updates ?? 0,
      notRatified: hiddenByRatification({
        process,
        latestClosed: ratifications[0] ?? null,
      }),
    }));
  }),

  /** Staff. Full tracking state for the admin proposal page. */
  adminGet: staffProcedure
    .input(implementationForProposalSchema)
    .query(async ({ ctx, input }) => {
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.proposalId },
        select: {
          state: true,
          withdrawnAt: true,
          publishedAt: true,
          isEmendation: true,
          process: { select: { ratificationEnabled: true } },
          ...latestClosedVote,
          implementation: {
            include: {
              updates: {
                orderBy: { createdAt: "desc" },
                select: updateSelect,
              },
            },
          },
        },
      });
      if (!proposal) throw notFound();
      const implementation = proposal.implementation;
      const authors = await authorMap(
        ctx.db,
        implementation?.updates.map((u) => u.authorId) ?? [],
      );
      return {
        canPost:
          proposal.state === "ACCEPTED" &&
          !proposal.isEmendation &&
          proposal.publishedAt !== null,
        accepted: proposal.state === "ACCEPTED",
        withdrawn: !!proposal.withdrawnAt,
        /** A member vote failed: updates are hidden from the public. */
        notRatified: hiddenByRatification(voteState(proposal)),
        implementation: implementation
          ? {
              status: implementation.status,
              progress: implementation.progress,
              startedAt: implementation.startedAt,
              completedAt: implementation.completedAt,
              updatedAt: implementation.updatedAt,
              updates: implementation.updates.map(
                ({ authorId, ...update }) => ({
                  ...update,
                  authorName: authorName(authors.get(authorId)),
                }),
              ),
            }
          : null,
      };
    }),

  postUpdate: staffProcedure
    .input(postImplementationUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      if (!canTrackImplementation({ role: user.role as never })) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.proposalId },
        include: { process: true, ...latestClosedVote },
      });
      if (!proposal?.publishedAt || proposal.isEmendation) throw notFound();
      if (proposal.state !== "ACCEPTED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only accepted proposals can be tracked.",
        });
      }

      const progress = normalizeProgress(input.status, input.progress);
      const now = new Date();
      const reference =
        proposal.number == null
          ? null
          : formatReference(proposal.process.referencePrefix, proposal.number);

      const { emailIds } = await ctx.db.$transaction(async (tx) => {
        const existing = await tx.governanceImplementation.findUnique({
          where: { proposalId: proposal.id },
          select: { id: true, startedAt: true },
        });
        const timing = {
          startedAt:
            existing?.startedAt ??
            (input.status === "NOT_STARTED" ? null : now),
          completedAt: input.status === "COMPLETED" ? now : null,
        };
        const implementation = existing
          ? await tx.governanceImplementation.update({
              where: { id: existing.id },
              data: {
                status: input.status,
                progress,
                ...timing,
                updatedById: user.id,
              },
              select: { id: true },
            })
          : await tx.governanceImplementation.create({
              data: {
                proposalId: proposal.id,
                status: input.status,
                progress,
                ...timing,
                createdById: user.id,
                updatedById: user.id,
              },
              select: { id: true },
            });
        const update = await tx.governanceImplementationUpdate.create({
          data: {
            implementationId: implementation.id,
            body: input.body,
            status: input.status,
            progress,
            authorId: user.id,
          },
          select: { id: true },
        });
        await logGovernanceAction(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "implementation.update_post",
          target: { type: "implementation", id: proposal.id },
          processId: proposal.processId,
          data: {
            proposalTitle: proposal.title,
            reference,
            status: input.status,
            progress,
          },
        });
        const visible = implementationVisible(
          proposal,
          getEffectiveRules(proposal.process),
          voteState(proposal),
        );
        const emailIds =
          input.notifyFollowers && visible
            ? await notifyImplementationUpdated(tx, {
                proposalId: proposal.id,
                actorId: user.id,
                updateId: update.id,
              })
            : [];
        return { emailIds };
      });
      sendQueuedEmails(emailIds);
      return { message: "Update posted." };
    }),

  editUpdate: staffProcedure
    .input(editImplementationUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      const update = await ctx.db.governanceImplementationUpdate.findUnique({
        where: { id: input.updateId },
        select: {
          id: true,
          status: true,
          progress: true,
          implementation: {
            select: {
              proposal: {
                select: {
                  id: true,
                  title: true,
                  number: true,
                  processId: true,
                  process: { select: { referencePrefix: true } },
                },
              },
            },
          },
        },
      });
      if (!update) throw notFound("Update not found.");
      const proposal = update.implementation.proposal;
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceImplementationUpdate.update({
          where: { id: update.id },
          data: { body: input.body, editedAt: new Date() },
        });
        await logGovernanceAction(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "implementation.update_edit",
          target: { type: "implementation", id: proposal.id },
          processId: proposal.processId,
          data: {
            proposalTitle: proposal.title,
            reference:
              proposal.number == null
                ? null
                : formatReference(
                    proposal.process.referencePrefix,
                    proposal.number,
                  ),
            status: update.status,
            progress: update.progress,
          },
        });
      });
      return { message: "Update saved." };
    }),

  deleteUpdate: staffProcedure
    .input(deleteImplementationUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      const update = await ctx.db.governanceImplementationUpdate.findUnique({
        where: { id: input.updateId },
        select: {
          id: true,
          status: true,
          progress: true,
          implementationId: true,
          implementation: {
            select: {
              proposal: {
                select: {
                  id: true,
                  title: true,
                  number: true,
                  processId: true,
                  process: { select: { referencePrefix: true } },
                },
              },
            },
          },
        },
      });
      if (!update) throw notFound("Update not found.");
      const proposal = update.implementation.proposal;
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceImplementationUpdate.delete({
          where: { id: update.id },
        });
        // The tracked status follows the newest remaining update.
        const latest = await tx.governanceImplementationUpdate.findFirst({
          where: { implementationId: update.implementationId },
          orderBy: { createdAt: "desc" },
          select: { status: true, progress: true },
        });
        const status = latest?.status ?? "NOT_STARTED";
        await tx.governanceImplementation.update({
          where: { id: update.implementationId },
          data: {
            status,
            progress: latest?.progress ?? 0,
            completedAt: status === "COMPLETED" ? new Date() : null,
            updatedById: user.id,
          },
        });
        await logGovernanceAction(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "implementation.update_delete",
          target: { type: "implementation", id: proposal.id },
          processId: proposal.processId,
          data: {
            proposalTitle: proposal.title,
            reference:
              proposal.number == null
                ? null
                : formatReference(
                    proposal.process.referencePrefix,
                    proposal.number,
                  ),
            status: update.status,
            progress: update.progress,
          },
        });
      });
      return { message: "Update deleted." };
    }),
});

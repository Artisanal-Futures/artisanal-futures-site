import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  canCreateProposal,
  canEditProposal,
  canEndorse,
  canFollow,
  canSupport,
  canUnfollow,
  canUnsupport,
  canWithdraw,
} from "~/lib/governance/abilities";
import { PAGE_SIZE } from "~/lib/governance/constants";
import { editWindowRemainingMs } from "~/lib/governance/edit-window";
import {
  proposalFiltersSchema,
  toProposalWhere,
} from "~/lib/governance/filters";
import {
  availableSorts,
  newSeed,
  resolveSort,
  seededOrder,
  toOrderBy,
} from "~/lib/governance/ordering";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { excerpt } from "~/lib/governance/plain-text";
import { formatReference } from "~/lib/governance/reference";
import { canParticipate, isGovernanceStaff } from "~/lib/governance/roles";
import { findSimilar } from "~/lib/governance/similarity";
import {
  remainingSupports,
  thresholdProgress,
  visibleCount,
} from "~/lib/governance/supports";
import { hasProposalChanges } from "~/lib/governance/versions";
import { publicUserSelect } from "~/lib/public-user";
import {
  proposalCreateSchema,
  proposalEditSchema,
  proposalFormSchema,
  proposalUpdateSchema,
} from "~/lib/validators/governance";
import {
  createTRPCRouter,
  participantEvenIfBlockedProcedure,
  participantProcedure,
  proposalAuthorEvenIfBlockedProcedure,
  proposalAuthorProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import {
  attachmentKeysFor,
  deleteAttachmentObjects,
} from "~/server/governance/attachments";
import { isFollowing } from "~/server/governance/follows";
import { notifyProposalPublished } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import { loadProcess } from "~/server/governance/process-context";
import {
  proposalChanged,
  writeProposalText,
} from "~/server/governance/proposal-text";
import {
  assertCategory,
  assertProposalVisible,
  forbidden,
  resolveListProcess,
  serializeAbility,
} from "~/server/governance/proposal-view";
import {
  assertBodyLength,
  assertDraftOwner,
  countAuthoredProposals,
  publishProposal,
} from "~/server/governance/proposals";
import { toggleSupport } from "~/server/governance/supports";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";
import { visibleProposalWhere } from "~/server/governance/visibility";

const listItemSelect = {
  id: true,
  number: true,
  title: true,
  body: true,
  state: true,
  withdrawnAt: true,
  isOfficial: true,
  isEmendation: true,
  meetingId: true,
  publishedAt: true,
  supportsCount: true,
  endorsementsCount: true,
  commentsCount: true,
  author: { select: publicUserSelect },
  category: { select: { id: true, name: true } },
  emendationOf: { select: { state: true } },
} satisfies Prisma.GovernanceProposalSelect;

const idInput = z.object({ id: z.string().min(1) });

function validateContent(input: { title: string; body: string }) {
  const parsed = proposalFormSchema
    .pick({ title: true, body: true })
    .safeParse(input);
  if (!parsed.success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: parsed.error.issues[0]?.message ?? "Check the proposal text.",
    });
  }
  return parsed.data;
}

export const governanceProposalRouter = createTRPCRouter({
  list: publicProcedure
    .input(proposalFiltersSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const resolved = await resolveListProcess(ctx.db, viewer, input.process);
      if (!resolved.process) {
        return {
          mode: "picker" as const,
          processes: resolved.processes,
        };
      }

      const { process, rules } = resolved;
      const sort = resolveSort(input.order, process.phase, rules);
      const seed = sort === "random" ? (input.seed ?? newSeed()) : undefined;
      const page = input.page ?? 1;

      const where: Prisma.GovernanceProposalWhereInput = {
        AND: [
          visibleProposalWhere(viewer, process),
          toProposalWhere(input, viewer?.id ?? null),
        ],
      };

      let total: number;
      let rows: Prisma.GovernanceProposalGetPayload<{
        select: typeof listItemSelect;
      }>[];

      if (sort === "random") {
        const ids = await ctx.db.governanceProposal.findMany({
          where,
          select: { id: true },
        });
        total = ids.length;
        const pageIds = seededOrder(
          ids.map((r) => r.id),
          seed!,
        ).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
        const found = await ctx.db.governanceProposal.findMany({
          where: { id: { in: pageIds } },
          select: listItemSelect,
        });
        const byId = new Map(found.map((r) => [r.id, r]));
        rows = pageIds.flatMap((id) => byId.get(id) ?? []);
      } else {
        [total, rows] = await Promise.all([
          ctx.db.governanceProposal.count({ where }),
          ctx.db.governanceProposal.findMany({
            where,
            select: listItemSelect,
            orderBy: toOrderBy(sort),
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
        ]);
      }

      const [categories, supportedRows, supportsUsed, authoredCount] =
        await Promise.all([
          ctx.db.governanceCategory.findMany({
            where: { processId: process.id },
            orderBy: [{ position: "asc" }, { name: "asc" }],
            select: { id: true, name: true },
          }),
          viewer && rows.length > 0
            ? ctx.db.governanceProposalSupport.findMany({
                where: {
                  userId: viewer.id,
                  proposalId: { in: rows.map((r) => r.id) },
                },
                select: { proposalId: true },
              })
            : Promise.resolve([]),
          viewer
            ? ctx.db.governanceProposalSupport.count({
                where: { userId: viewer.id, processId: process.id },
              })
            : Promise.resolve(0),
          viewer
            ? countAuthoredProposals(ctx.db, viewer.id, process.id)
            : Promise.resolve(0),
        ]);
      const supported = new Set(supportedRows.map((r) => r.proposalId));

      return {
        mode: "process" as const,
        processes: resolved.processes,
        single: resolved.single,
        process: {
          id: process.id,
          slug: process.slug,
          title: process.title,
          phase: process.phase,
          supportLimitPerUser: process.supportLimitPerUser,
          supportThreshold: process.supportThreshold,
          amendmentsEnabled: process.amendmentsEnabled,
        },
        rules,
        categories,
        sort,
        seed,
        sorts: availableSorts(rules),
        page,
        pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        total,
        items: rows.map(({ body, supportsCount, ...row }) => ({
          ...row,
          excerpt: excerpt(body),
          reference: formatReference(process.referencePrefix, row.number ?? 0),
          supportsCount: visibleCount(rules, supportsCount),
          supported: supported.has(row.id),
        })),
        viewer: {
          signedIn: !!viewer,
          canParticipate: canParticipate(viewer?.role),
          supportsUsed,
          remainingSupports: viewer
            ? remainingSupports(process.supportLimitPerUser, supportsUsed)
            : null,
        },
        createAbility: serializeAbility(
          canCreateProposal(viewer, process, { authoredCount }),
        ),
      };
    }),

  get: publicProcedure.input(idInput).query(async ({ ctx, input }) => {
    const viewer = await loadViewer(ctx.db, ctx.session);
    const proposal = await ctx.db.governanceProposal.findUnique({
      where: { id: input.id },
      include: {
        process: true,
        author: { select: publicUserSelect },
        category: { select: { id: true, name: true } },
        meeting: { select: { id: true, title: true, startsAt: true } },
        emendationOf: {
          select: {
            amendableId: true,
            state: true,
            amendable: { select: { authorId: true } },
          },
        },
      },
    });
    if (!proposal) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Proposal not found.",
      });
    }
    assertProposalVisible(viewer, proposal);

    const { process } = proposal;
    const rules = getEffectiveRules(process);

    const [support, supportsUsed, endorsement, following] = await Promise.all([
      viewer
        ? ctx.db.governanceProposalSupport.findUnique({
            where: {
              proposalId_userId: { proposalId: proposal.id, userId: viewer.id },
            },
            select: { proposalId: true },
          })
        : Promise.resolve(null),
      viewer
        ? ctx.db.governanceProposalSupport.count({
            where: { userId: viewer.id, processId: process.id },
          })
        : Promise.resolve(0),
      viewer
        ? ctx.db.governanceProposalEndorsement.findUnique({
            where: {
              proposalId_userId: { proposalId: proposal.id, userId: viewer.id },
            },
            select: { proposalId: true },
          })
        : Promise.resolve(null),
      viewer
        ? isFollowing(ctx.db, viewer.id, { proposalId: proposal.id })
        : Promise.resolve(false),
    ]);
    const supported = !!support;
    const now = new Date();
    const shownCount = visibleCount(rules, proposal.supportsCount);

    return {
      proposal: {
        id: proposal.id,
        number: proposal.number,
        reference: proposal.number
          ? formatReference(process.referencePrefix, proposal.number)
          : null,
        title: proposal.title,
        body: proposal.body,
        author: proposal.author,
        isOfficial: proposal.isOfficial,
        isEmendation: proposal.isEmendation,
        amendment: proposal.emendationOf
          ? {
              amendableId: proposal.emendationOf.amendableId,
              state: proposal.emendationOf.state,
            }
          : null,
        meeting: proposal.meeting,
        category: proposal.category,
        publishedAt: proposal.publishedAt,
        withdrawnAt: proposal.withdrawnAt,
        hiddenAt: proposal.hiddenAt,
        editedAt: proposal.editedAt,
        version: proposal.version,
        state: proposal.state,
        answer: proposal.answer,
        answerPublishedAt: proposal.answerPublishedAt,
        costCents: proposal.costCents,
        costReport: proposal.costReport,
        executionPeriod: proposal.executionPeriod,
        supportsCount: shownCount,
        endorsementsCount: proposal.endorsementsCount,
        commentsCount: proposal.commentsCount,
      },
      process: {
        id: process.id,
        slug: process.slug,
        title: process.title,
        phase: process.phase,
        proposalBodyMaxChars: process.proposalBodyMaxChars,
        supportLimitPerUser: process.supportLimitPerUser,
        supportThreshold: process.supportThreshold,
        answersWithCosts: process.answersWithCosts,
      },
      rules,
      thresholdProgress:
        shownCount === null
          ? null
          : thresholdProgress(shownCount, process.supportThreshold),
      viewer: {
        signedIn: !!viewer,
        canParticipate: canParticipate(viewer?.role),
        isAuthor: !!viewer && viewer.id === proposal.authorId,
        isStaff: !!viewer && isGovernanceStaff(viewer.role),
        supported,
        endorsed: !!endorsement,
        following,
        supportsUsed,
        remainingSupports: viewer
          ? remainingSupports(process.supportLimitPerUser, supportsUsed)
          : null,
      },
      editRemainingMs: proposal.publishedAt
        ? editWindowRemainingMs(
            proposal.publishedAt,
            process.editWindowMinutes,
            now,
          )
        : null,
      abilities: {
        edit: serializeAbility(canEditProposal(viewer, process, proposal, now)),
        withdraw: serializeAbility(canWithdraw(viewer, process, proposal)),
        support: serializeAbility(
          canSupport(viewer, process, proposal, {
            supported,
            userSupportsInProcess: supportsUsed,
          }),
        ),
        unsupport: serializeAbility(
          canUnsupport(viewer, process, { supported }),
        ),
        endorse: serializeAbility(canEndorse(viewer, process, proposal)),
        follow: serializeAbility(
          following ? canUnfollow(viewer) : canFollow(viewer),
        ),
      },
    };
  }),

  newContext: publicProcedure
    .input(z.object({ process: z.string().trim().min(1).max(80).optional() }))
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const resolved = await resolveListProcess(ctx.db, viewer, input.process);
      if (!resolved.process) {
        return { process: null, processes: resolved.processes };
      }
      const { process } = resolved;
      const [authoredCount, draft, categories] = await Promise.all([
        viewer
          ? countAuthoredProposals(ctx.db, viewer.id, process.id)
          : Promise.resolve(0),
        viewer
          ? ctx.db.governanceProposal.findFirst({
              where: {
                processId: process.id,
                authorId: viewer.id,
                publishedAt: null,
                isEmendation: false,
              },
              select: { id: true },
            })
          : Promise.resolve(null),
        ctx.db.governanceCategory.findMany({
          where: { processId: process.id },
          orderBy: [{ position: "asc" }, { name: "asc" }],
          select: { id: true, name: true },
        }),
      ]);
      return {
        process: {
          id: process.id,
          slug: process.slug,
          title: process.title,
          proposalBodyMaxChars: process.proposalBodyMaxChars,
        },
        processes: resolved.processes,
        categories,
        draftId: draft?.id ?? null,
        ability: serializeAbility(
          canCreateProposal(viewer, process, { authoredCount }),
        ),
      };
    }),

  similar: proposalAuthorProcedure
    .input(
      z.object({
        processId: z.string().min(1),
        title: z.string().max(500),
        body: z.string().max(10000),
        excludeId: z.string().min(1).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const process = await ctx.db.governanceProcess.findUnique({
        where: { id: input.processId },
        select: { id: true, referencePrefix: true, amendmentsVisibility: true },
      });
      if (!process) return [];
      const pool = await ctx.db.governanceProposal.findMany({
        where: {
          ...visibleProposalWhere(viewer, process),
          withdrawnAt: null,
          isEmendation: false,
          ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
        },
        orderBy: { publishedAt: "desc" },
        take: 1000,
        select: {
          id: true,
          number: true,
          title: true,
          body: true,
          state: true,
        },
      });
      return findSimilar(input, pool).map(({ body, score, ...p }) => ({
        ...p,
        score,
        excerpt: excerpt(body, 160),
        reference: formatReference(process.referencePrefix, p.number ?? 0),
      }));
    }),

  myDraft: proposalAuthorEvenIfBlockedProcedure
    .input(z.object({ processId: z.string().min(1) }))
    .query(({ ctx, input }) =>
      ctx.db.governanceProposal.findFirst({
        where: {
          processId: input.processId,
          authorId: ctx.session.user.id,
          publishedAt: null,
          isEmendation: false,
        },
        select: { id: true, title: true, body: true, categoryId: true },
      }),
    ),

  createDraft: proposalAuthorProcedure
    .input(proposalCreateSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const { process } = await loadProcess(
        ctx.db,
        { id: input.processId },
        viewer,
      );
      const authoredCount = await countAuthoredProposals(
        ctx.db,
        viewer.id,
        process.id,
      );
      forbidden(canCreateProposal(viewer, process, { authoredCount }));
      assertBodyLength(input.body, process.proposalBodyMaxChars);
      const categoryId = await assertCategory(
        ctx.db,
        process.id,
        input.categoryId,
      );

      const existing = await ctx.db.governanceProposal.findFirst({
        where: {
          processId: process.id,
          authorId: viewer.id,
          publishedAt: null,
          isEmendation: false,
        },
        select: { id: true },
      });
      const data = { title: input.title, body: input.body, categoryId };
      const draft = existing
        ? await ctx.db.governanceProposal.update({
            where: { id: existing.id },
            data,
            select: { id: true },
          })
        : await ctx.db.governanceProposal.create({
            data: { ...data, processId: process.id, authorId: viewer.id },
            select: { id: true },
          });
      return { id: draft.id };
    }),

  updateDraft: proposalAuthorProcedure
    .input(proposalUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const draft = await assertDraftOwner(
        ctx.db,
        input.id,
        ctx.session.user.id,
      );
      assertBodyLength(input.body, draft.process.proposalBodyMaxChars);
      const categoryId = await assertCategory(
        ctx.db,
        draft.processId,
        input.categoryId,
      );
      await ctx.db.governanceProposal.update({
        where: { id: draft.id },
        data: { title: input.title, body: input.body, categoryId },
      });
      return { id: draft.id };
    }),

  discardDraft: proposalAuthorEvenIfBlockedProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      const draft = await assertDraftOwner(
        ctx.db,
        input.id,
        ctx.session.user.id,
      );
      const keys = await attachmentKeysFor(ctx.db, draft.id);
      // Rows cascade with the proposal; objects go after the commit,
      // best-effort (the cron sweep removes anything left behind).
      await ctx.db.governanceProposal.delete({ where: { id: draft.id } });
      if (keys.length > 0) await deleteAttachmentObjects(keys);
      return { processSlug: draft.process.slug, message: "Draft discarded." };
    }),

  publish: proposalAuthorProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const draft = await assertDraftOwner(ctx.db, input.id, viewer.id);
      const authoredCount = await countAuthoredProposals(
        ctx.db,
        viewer.id,
        draft.processId,
      );
      forbidden(canCreateProposal(viewer, draft.process, { authoredCount }));
      validateContent(draft);
      assertBodyLength(draft.body, draft.process.proposalBodyMaxChars);

      const { published, emailIds } = await ctx.db.$transaction(async (tx) => {
        const published = await publishProposal(tx, draft.id, {
          proposalLimit: draft.process.proposalLimitPerUser,
        });
        const emailIds = await notifyProposalPublished(tx, {
          proposalId: published.id,
          actorId: viewer.id,
        });
        return { published, emailIds };
      });
      sendQueuedEmails(emailIds);
      return { ...published, message: "Proposal published." };
    }),

  update: participantProcedure
    .input(proposalEditSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.id },
        include: { process: true },
      });
      if (!proposal) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Proposal not found.",
        });
      }
      forbidden(
        canEditProposal(viewer, proposal.process, proposal, new Date()),
      );
      assertBodyLength(input.body, proposal.process.proposalBodyMaxChars);
      const categoryId = await assertCategory(
        ctx.db,
        proposal.processId,
        input.categoryId,
      );
      if (proposal.version !== input.expectedVersion) proposalChanged();

      const current = {
        title: proposal.title,
        body: proposal.body,
        categoryId: proposal.categoryId,
      };
      const next = { title: input.title, body: input.body, categoryId };
      if (!hasProposalChanges(current, next)) {
        return {
          id: proposal.id,
          version: proposal.version,
          message: "Nothing changed.",
        };
      }

      const version = await ctx.db.$transaction((tx) =>
        writeProposalText(tx, {
          proposalId: proposal.id,
          expectedVersion: input.expectedVersion,
          current,
          next,
          source: "EDITED",
          authorId: proposal.authorId,
          baselineAuthorId: proposal.authorId,
          baselineCreatedAt: proposal.publishedAt,
          actorId: viewer.id,
        }),
      );
      return { id: proposal.id, version, message: "Proposal updated." };
    }),

  withdraw: participantEvenIfBlockedProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.id },
        include: { process: true },
      });
      if (!proposal) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Proposal not found.",
        });
      }
      forbidden(canWithdraw(viewer, proposal.process, proposal));
      await ctx.db.governanceProposal.update({
        where: { id: proposal.id },
        data: { withdrawnAt: new Date() },
      });
      return { id: proposal.id, message: "Proposal withdrawn." };
    }),

  support: participantProcedure
    .input(z.object({ proposalId: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      toggleSupport(ctx.db, {
        proposalId: input.proposalId,
        viewer: toViewer(ctx.session)!,
        action: "support",
      }),
    ),

  unsupport: participantProcedure
    .input(z.object({ proposalId: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      toggleSupport(ctx.db, {
        proposalId: input.proposalId,
        viewer: toViewer(ctx.session)!,
        action: "unsupport",
      }),
    ),
});

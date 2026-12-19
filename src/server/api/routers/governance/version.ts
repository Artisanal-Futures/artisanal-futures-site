import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { VersionRow } from "~/lib/governance/versions";
import type { GovernanceDb } from "~/server/governance/types";
import {
  buildVersionTimeline,
  versionPair,
  versionSourceLabel,
} from "~/lib/governance/versions";
import { publicUserSelect } from "~/lib/public-user";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { assertProposalVisible } from "~/server/governance/proposal-view";
import { toViewer } from "~/server/governance/types";

type Viewer = ReturnType<typeof toViewer>;

async function loadTimeline(
  db: GovernanceDb,
  viewer: Viewer,
  proposalId: string,
) {
  const proposal = await db.governanceProposal.findUnique({
    where: { id: proposalId },
    select: {
      id: true,
      title: true,
      body: true,
      categoryId: true,
      publishedAt: true,
      editedAt: true,
      authorId: true,
      hiddenAt: true,
      isEmendation: true,
      process: { select: { phase: true, amendmentsVisibility: true } },
      emendationOf: {
        select: { amendable: { select: { authorId: true } } },
      },
    },
  });
  if (!proposal) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Proposal not found." });
  }
  assertProposalVisible(viewer, proposal);

  const rows = await db.governanceProposalVersion.findMany({
    where: { proposalId },
    orderBy: { number: "asc" },
    select: {
      number: true,
      source: true,
      title: true,
      body: true,
      categoryId: true,
      authorId: true,
      actorId: true,
      amendmentId: true,
      createdAt: true,
    },
  });
  const timeline = buildVersionTimeline(rows as VersionRow[], proposal);
  return { proposal, timeline };
}

async function authorNames(db: GovernanceDb, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map<string, string>();
  const users = await db.user.findMany({
    where: { id: { in: unique } },
    select: publicUserSelect,
  });
  return new Map(
    users.map((u) => [u.id, u.name ?? u.username ?? "Member"] as const),
  );
}

export const governanceVersionRouter = createTRPCRouter({
  list: publicProcedure
    .input(z.object({ proposalId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const { timeline } = await loadTimeline(ctx.db, viewer, input.proposalId);
      const names = await authorNames(
        ctx.db,
        timeline.map((row) => row.authorId),
      );
      return timeline.map((row) => ({
        number: row.number,
        source: row.source,
        sourceLabel: versionSourceLabel(row.source),
        title: row.title,
        createdAt: row.createdAt,
        authorName: row.authorId ? (names.get(row.authorId) ?? null) : null,
      }));
    }),

  get: publicProcedure
    .input(
      z.object({
        proposalId: z.string().min(1),
        number: z.number().int().min(1),
      }),
    )
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const { timeline } = await loadTimeline(ctx.db, viewer, input.proposalId);
      const pair = versionPair(timeline, input.number);
      if (!pair) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Version not found.",
        });
      }
      const { version, previous } = pair;

      const [names, categories] = await Promise.all([
        authorNames(ctx.db, [version.authorId]),
        ctx.db.governanceCategory.findMany({
          where: {
            id: {
              in: [version.categoryId, previous?.categoryId].filter(
                (id): id is string => !!id,
              ),
            },
          },
          select: { id: true, name: true },
        }),
      ]);
      const categoryName = (id: string | null | undefined) =>
        id ? (categories.find((c) => c.id === id)?.name ?? null) : null;

      return {
        version: {
          number: version.number,
          source: version.source,
          sourceLabel: versionSourceLabel(version.source),
          title: version.title,
          body: version.body,
          categoryId: version.categoryId,
          createdAt: version.createdAt,
          authorName: version.authorId
            ? (names.get(version.authorId) ?? null)
            : null,
        },
        previous: previous
          ? {
              number: previous.number,
              title: previous.title,
              body: previous.body,
              categoryId: previous.categoryId,
            }
          : null,
        total: timeline.length,
        numbers: timeline.map((row) => row.number),
        categoryNames: {
          before: previous ? categoryName(previous.categoryId) : null,
          after: categoryName(version.categoryId),
        },
      };
    }),
});

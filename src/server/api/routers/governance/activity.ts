import type { Prisma } from "generated/prisma";
import { z } from "zod";

import type { ActionGroup } from "~/lib/governance/activity-log";
import type { GovernanceDb } from "~/server/governance/types";
import {
  ACTION_LABELS,
  ACTION_TARGET_TYPES,
  actionGroup,
  describeAction,
  GOVERNANCE_ACTIONS,
  isGovernanceAction,
} from "~/lib/governance/activity-log";
import { createTRPCRouter, staffProcedure } from "~/server/api/trpc";

const GROUPS = [
  "process",
  "meeting",
  "proposal",
  "moderation",
  "member",
  "implementation",
  "ratification",
] as const satisfies readonly ActionGroup[];

function targetHref(targetType: string, targetId: string): string | null {
  switch (targetType) {
    case "proposal":
      return `/admin/governance/proposals/${targetId}`;
    case "process":
      return `/admin/governance/processes/${targetId}`;
    case "meeting":
      return `/admin/governance/meetings/${targetId}`;
    default:
      return null;
  }
}

async function userNames(db: GovernanceDb, ids: string[]) {
  if (ids.length === 0) return new Map<string, string | null>();
  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, username: true },
  });
  return new Map(users.map((u) => [u.id, u.name ?? u.username] as const));
}

export const governanceActivityRouter = createTRPCRouter({
  list: staffProcedure
    .input(
      z.object({
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(1).max(100).default(25),
        group: z.enum(GROUPS).optional(),
        actorId: z.string().min(1).optional(),
        targetType: z.enum(ACTION_TARGET_TYPES).optional(),
        targetId: z.string().min(1).optional(),
        processId: z.string().min(1).optional(),
        from: z.date().optional(),
        to: z.date().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const where: Prisma.GovernanceActionLogWhereInput = {
        ...(input.group && {
          action: {
            in: GOVERNANCE_ACTIONS.filter(
              (a) => actionGroup(a) === input.group,
            ),
          },
        }),
        ...(input.actorId && { actorId: input.actorId }),
        ...(input.targetType && { targetType: input.targetType }),
        ...(input.targetId && { targetId: input.targetId }),
        ...(input.processId && { processId: input.processId }),
        ...((input.from ?? input.to) && {
          createdAt: {
            ...(input.from && { gte: input.from }),
            ...(input.to && { lte: input.to }),
          },
        }),
      };

      const [total, rows] = await Promise.all([
        ctx.db.governanceActionLog.count({ where }),
        ctx.db.governanceActionLog.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
        }),
      ]);

      const names = await userNames(ctx.db, [
        ...new Set(
          rows.map((r) => r.actorId).filter((id): id is string => !!id),
        ),
      ]);

      const items = rows.map((row) => {
        const actorName = row.actorId ? (names.get(row.actorId) ?? null) : null;
        return {
          id: row.id,
          createdAt: row.createdAt,
          action: row.action,
          actorId: row.actorId,
          actorName,
          label: isGovernanceAction(row.action)
            ? ACTION_LABELS[row.action]
            : row.action,
          group: isGovernanceAction(row.action)
            ? actionGroup(row.action)
            : null,
          description: describeAction(row, actorName),
          targetType: row.targetType,
          targetId: row.targetId,
          href: targetHref(row.targetType, row.targetId),
        };
      });

      return { items, total, page: input.page, pageSize: input.pageSize };
    }),

  actors: staffProcedure.query(async ({ ctx }) => {
    const grouped = await ctx.db.governanceActionLog.groupBy({
      by: ["actorId"],
      where: { actorId: { not: null } },
    });
    const ids = grouped
      .map((g) => g.actorId)
      .filter((id): id is string => !!id);
    const names = await userNames(ctx.db, ids);
    return ids
      .map((id) => ({ id, name: names.get(id) ?? "Former member" }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }),
});

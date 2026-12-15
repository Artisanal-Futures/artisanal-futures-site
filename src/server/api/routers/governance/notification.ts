import { z } from "zod";

import {
  renderNotification,
  UNAVAILABLE_NOTIFICATION,
} from "~/lib/governance/notifications/copy";
import { DEFAULT_EMAIL_SETTINGS } from "~/lib/governance/notifications/email-policy";
import { publicUserSelect } from "~/lib/public-user";
import { isGovernanceStaff } from "~/lib/governance/roles";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { findRedactedNotificationIds } from "~/server/governance/notification-redaction";
import { toViewer } from "~/server/governance/types";

const listInput = z.object({
  cursor: z.string().min(1).nullish(),
  limit: z.number().int().min(1).max(50).default(20),
  unreadOnly: z.boolean().default(false),
});

const settingsInput = z.object({
  emailEnabled: z.boolean(),
  emailComments: z.boolean(),
});

export const governanceNotificationRouter = createTRPCRouter({
  unreadCount: protectedProcedure.query(({ ctx }) =>
    ctx.db.governanceNotification.count({
      where: { userId: ctx.session.user.id, readAt: null },
    }),
  ),

  list: protectedProcedure.input(listInput).query(async ({ ctx, input }) => {
    const rows = await ctx.db.governanceNotification.findMany({
      where: {
        userId: ctx.session.user.id,
        ...(input.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        kind: true,
        data: true,
        url: true,
        readAt: true,
        createdAt: true,
        proposalId: true,
        meetingId: true,
        actor: { select: publicUserSelect },
      },
    });

    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const viewer = toViewer(ctx.session);
    const redacted =
      viewer && isGovernanceStaff(viewer.role)
        ? new Set<string>()
        : await findRedactedNotificationIds(ctx.db, page);
    return {
      items: page.map((row) =>
        redacted.has(row.id)
          ? {
              id: row.id,
              kind: row.kind,
              url: null,
              read: !!row.readAt,
              createdAt: row.createdAt,
              actor: null,
              ...UNAVAILABLE_NOTIFICATION,
            }
          : {
              id: row.id,
              kind: row.kind,
              url: row.url as string | null,
              read: !!row.readAt,
              createdAt: row.createdAt,
              actor: row.actor,
              ...renderNotification(row.kind, row.data),
            },
      ),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }),

  markRead: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.governanceNotification.updateMany({
        where: { id: input.id, userId: ctx.session.user.id, readAt: null },
        data: { readAt: new Date() },
      });
      return { id: input.id };
    }),

  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    const { count } = await ctx.db.governanceNotification.updateMany({
      where: { userId: ctx.session.user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { count };
  }),

  getSettings: protectedProcedure.query(async ({ ctx }) => {
    const settings = await ctx.db.governanceNotificationSettings.findUnique({
      where: { userId: ctx.session.user.id },
      select: { emailEnabled: true, emailComments: true },
    });
    return settings ?? DEFAULT_EMAIL_SETTINGS;
  }),

  updateSettings: protectedProcedure
    .input(settingsInput)
    .mutation(async ({ ctx, input }) => {
      const settings = await ctx.db.governanceNotificationSettings.upsert({
        where: { userId: ctx.session.user.id },
        create: { userId: ctx.session.user.id, ...input },
        update: input,
        select: { emailEnabled: true, emailComments: true },
      });
      return { ...settings, message: "Notification settings saved." };
    }),
});

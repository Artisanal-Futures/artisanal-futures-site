import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { checkInOpen } from "~/lib/governance/meetings";
import { createTRPCRouter, staffProcedure } from "~/server/api/trpc";
import {
  checkInByCode,
  checkInById,
  registrantName,
  undoCheckIn,
} from "~/server/governance/check-in";
import { checkRateLimit } from "~/server/lib/rate-limit";

const SIX_HOURS = 6 * 60 * 60 * 1000;
const ROSTER_LIMIT = 1000;

const meetingInput = z.object({ meetingId: z.string().min(1) });
const registrationInput = meetingInput.extend({
  registrationId: z.string().min(1),
});

/** The door: ADMIN and MANAGER check people in, find them by code or by name. */
export const governanceCheckInRouter = createTRPCRouter({
  /** Published meetings with registration that are upcoming, ongoing or just ended. */
  meetings: staffProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const rows = await ctx.db.governanceMeeting.findMany({
      where: {
        publishedAt: { not: null },
        registrationsEnabled: true,
        closedAt: null,
        endsAt: { gte: new Date(now.getTime() - SIX_HOURS) },
      },
      orderBy: { startsAt: "asc" },
      take: 50,
      select: {
        id: true,
        title: true,
        type: true,
        startsAt: true,
        endsAt: true,
        closedAt: true,
        locationName: true,
        registrationsCount: true,
        _count: {
          select: { registrations: { where: { checkedInAt: { not: null } } } },
        },
      },
    });
    return rows.map(({ _count, closedAt, ...meeting }) => ({
      ...meeting,
      checkedInCount: _count.registrations,
      checkInOpen: checkInOpen({ ...meeting, closedAt }, now),
    }));
  }),

  roster: staffProcedure.input(meetingInput).query(async ({ ctx, input }) => {
    const meeting = await ctx.db.governanceMeeting.findUnique({
      where: { id: input.meetingId },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        closedAt: true,
      },
    });
    if (!meeting) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });
    }
    const rows = await ctx.db.governanceMeetingRegistration.findMany({
      where: { meetingId: meeting.id },
      orderBy: { createdAt: "asc" },
      take: ROSTER_LIMIT,
      select: {
        id: true,
        userId: true,
        checkedInAt: true,
        user: { select: { name: true, username: true } },
      },
    });
    const blocks = await ctx.db.governanceUserBlock.findMany({
      where: { userId: { in: rows.map((r) => r.userId) } },
      select: { userId: true },
    });
    const blocked = new Set(blocks.map((b) => b.userId));
    const registrations = rows.map((row) => ({
      id: row.id,
      name: registrantName(row),
      checkedInAt: row.checkedInAt,
      blocked: blocked.has(row.userId),
    }));
    return {
      meeting: {
        id: meeting.id,
        title: meeting.title,
        startsAt: meeting.startsAt,
        endsAt: meeting.endsAt,
        closedAt: meeting.closedAt,
        checkInOpen: checkInOpen(meeting, new Date()),
      },
      total: registrations.length,
      checkedInCount: registrations.filter((r) => r.checkedInAt).length,
      registrations,
    };
  }),

  byCode: staffProcedure
    .input(meetingInput.extend({ code: z.string().max(40) }))
    .mutation(({ ctx, input }) => {
      const userId = ctx.session.user.id;
      if (
        !checkRateLimit(`governance-check-in:${userId}`, {
          limit: 60,
          windowMs: 60_000,
        })
      ) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many attempts. Wait a minute and try again.",
        });
      }
      return checkInByCode(ctx.db, {
        ...input,
        actor: { id: userId, role: ctx.session.user.role },
      });
    }),

  byId: staffProcedure.input(registrationInput).mutation(({ ctx, input }) =>
    checkInById(ctx.db, {
      ...input,
      actor: { id: ctx.session.user.id, role: ctx.session.user.role },
    }),
  ),

  undo: staffProcedure.input(registrationInput).mutation(({ ctx, input }) =>
    undoCheckIn(ctx.db, {
      ...input,
      actor: { id: ctx.session.user.id, role: ctx.session.user.role },
    }),
  ),
});

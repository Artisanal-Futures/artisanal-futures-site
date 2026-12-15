import { GOVERNANCE_FORUM_COMMUNITY } from "~/lib/governance/constants";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { publicMeetingWhere } from "~/server/governance/meetings";
import { getPublicProcesses } from "~/server/governance/processes";

export const governanceHubRouter = createTRPCRouter({
  summary: publicProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const [community, processes, nextMeeting, upcomingMeetingCount] =
      await Promise.all([
        ctx.db.subreddit.findFirst({
          where: { name: GOVERNANCE_FORUM_COMMUNITY, isPublic: true },
          select: { name: true, _count: { select: { posts: true } } },
        }),
        getPublicProcesses(ctx.db),
        ctx.db.governanceMeeting.findFirst({
          where: { ...publicMeetingWhere(null), endsAt: { gte: now } },
          orderBy: { startsAt: "asc" },
          select: { id: true, title: true, startsAt: true },
        }),
        ctx.db.governanceMeeting.count({
          where: { ...publicMeetingWhere(null), endsAt: { gte: now } },
        }),
      ]);

    return {
      discuss: community
        ? {
            href: `/forums/r/${community.name}`,
            postCount: community._count.posts,
            hasCommunity: true as const,
          }
        : { href: "/forums", postCount: null, hasCommunity: false as const },
      processes,
      nextMeeting,
      upcomingMeetingCount,
    };
  }),
});

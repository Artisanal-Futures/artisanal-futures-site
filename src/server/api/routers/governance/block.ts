import {
  blockSearchSchema,
  blockUserSchema,
  unblockUserSchema,
} from "~/lib/validators/governance-blocking";
import { createTRPCRouter, staffProcedure } from "~/server/api/trpc";
import { blockUser, unblockUser } from "~/server/governance/blocking";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";

const SEARCH_LIMIT = 20;
const LIST_LIMIT = 500;

/** Governance-only blocking (ADMIN, MANAGER). Emails are matched, never returned. */
export const governanceBlockRouter = createTRPCRouter({
  list: staffProcedure.query(async ({ ctx }) => {
    const blocks = await ctx.db.governanceUserBlock.findMany({
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
      select: {
        reason: true,
        createdAt: true,
        blockedById: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            image: true,
            role: true,
            _count: {
              select: {
                governanceProposals: {
                  where: {
                    publishedAt: { not: null },
                    hiddenAt: { not: null },
                  },
                },
                governanceComments: {
                  where: { hiddenAt: { not: null }, deletedAt: null },
                },
              },
            },
          },
        },
      },
    });

    const blockerIds = [...new Set(blocks.map((b) => b.blockedById))];
    const blockers = await ctx.db.user.findMany({
      where: { id: { in: blockerIds } },
      select: { id: true, name: true, username: true },
    });
    const blockerName = new Map(
      blockers.map((u) => [u.id, u.name ?? u.username ?? null] as const),
    );

    return blocks.map(({ user, ...block }) => ({
      userId: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      role: user.role,
      blockedAt: block.createdAt,
      blockedBy: blockerName.get(block.blockedById) ?? null,
      reason: block.reason,
      hiddenProposals: user._count.governanceProposals,
      hiddenComments: user._count.governanceComments,
    }));
  }),

  searchUsers: staffProcedure
    .input(blockSearchSchema)
    .query(async ({ ctx, input }) => {
      const contains = { contains: input.q, mode: "insensitive" as const };
      const users = await ctx.db.user.findMany({
        where: {
          role: { notIn: ["ADMIN", "MANAGER"] },
          AND: [
            {
              OR: [
                { name: contains },
                { username: contains },
                { email: contains },
              ],
            },
            { OR: [{ email: null }, { email: { not: DELETED_USER_EMAIL } }] },
          ],
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: SEARCH_LIMIT,
        select: {
          id: true,
          name: true,
          username: true,
          image: true,
          role: true,
          governanceBlock: { select: { userId: true } },
        },
      });
      return users.map(({ governanceBlock, ...user }) => ({
        ...user,
        blocked: governanceBlock !== null,
      }));
    }),

  block: staffProcedure.input(blockUserSchema).mutation(({ ctx, input }) =>
    blockUser(ctx.db, {
      userId: input.userId,
      reason: input.reason,
      actor: { id: ctx.session.user.id, role: ctx.session.user.role },
    }),
  ),

  unblock: staffProcedure.input(unblockUserSchema).mutation(({ ctx, input }) =>
    unblockUser(ctx.db, {
      userId: input.userId,
      actor: { id: ctx.session.user.id, role: ctx.session.user.role },
    }),
  ),
});

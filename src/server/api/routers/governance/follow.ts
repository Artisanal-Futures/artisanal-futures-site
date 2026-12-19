import { TRPCError } from "@trpc/server";

import type { Viewer } from "~/lib/governance/abilities";
import type { FollowTargetInput } from "~/lib/validators/governance-comments";
import type { GovernanceDb } from "~/server/governance/types";
import { canFollow, canUnfollow } from "~/lib/governance/abilities";
import { followTargetSchema } from "~/lib/validators/governance-comments";
import {
  createTRPCRouter,
  participantEvenIfBlockedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { follow, isFollowing, unfollow } from "~/server/governance/follows";
import { publicMeetingWhere } from "~/server/governance/meetings";
import { loadProcess } from "~/server/governance/process-context";
import {
  assertProposalVisible,
  emendationOwnerInclude,
  forbidden,
  serializeAbility,
} from "~/server/governance/proposal-view";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";

async function assertFollowable(
  db: GovernanceDb,
  target: FollowTargetInput,
  viewer: Viewer,
): Promise<void> {
  if ("processId" in target) {
    await loadProcess(db, { id: target.processId }, viewer);
    return;
  }

  if ("proposalId" in target) {
    const proposal = await db.governanceProposal.findUnique({
      where: { id: target.proposalId },
      include: { process: true, ...emendationOwnerInclude },
    });
    if (!proposal?.publishedAt) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Proposal not found.",
      });
    }
    assertProposalVisible(viewer, proposal);
    return;
  }

  const meeting = await db.governanceMeeting.findFirst({
    where: { id: target.meetingId, ...publicMeetingWhere(viewer) },
    select: { id: true },
  });
  if (!meeting) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });
  }
}

export const governanceFollowRouter = createTRPCRouter({
  status: publicProcedure
    .input(followTargetSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const following = viewer
        ? await isFollowing(ctx.db, viewer.id, input)
        : false;
      return {
        following,
        /** Gates the toggle: unfollowing stays open to blocked users. */
        ability: serializeAbility(
          following ? canUnfollow(viewer) : canFollow(viewer),
        ),
      };
    }),

  /** Blocked users reach this so they can unfollow; following is checked below. */
  toggle: participantEvenIfBlockedProcedure
    .input(followTargetSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer: Viewer = {
        ...toViewer(ctx.session)!,
        blocked: ctx.governanceBlocked,
      };
      const following = await isFollowing(ctx.db, viewer.id, input);
      if (following) {
        forbidden(canUnfollow(viewer));
        await unfollow(ctx.db, viewer.id, input);
        return { following: false };
      }
      forbidden(canFollow(viewer));
      await assertFollowable(ctx.db, input, viewer);
      await follow(ctx.db, viewer.id, input);
      return { following: true };
    }),
});

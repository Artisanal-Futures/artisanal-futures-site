import { TRPCError } from "@trpc/server";

import {
  attachmentListSchema,
  attachmentRegisterSchema,
  attachmentRemoveSchema,
} from "~/lib/validators/governance-attachments";
import {
  createTRPCRouter,
  proposalAuthorProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import {
  attachmentsForProposal,
  registerAttachments,
  removeAttachment,
} from "~/server/governance/attachments";
import { serializeAbility } from "~/server/governance/proposal-view";
import { loadViewer } from "~/server/governance/viewer";
import { checkRateLimit } from "~/server/lib/rate-limit";

function rateLimit(userId: string) {
  if (
    !checkRateLimit(`governance-attachment-write:${userId}`, {
      limit: 20,
      windowMs: 60_000,
    })
  ) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message:
        "You are changing files too quickly. Wait a minute and try again.",
    });
  }
}

export const governanceAttachmentRouter = createTRPCRouter({
  forProposal: publicProcedure
    .input(attachmentListSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const result = await attachmentsForProposal(
        ctx.db,
        viewer,
        input.proposalId,
      );
      return { ...result, manage: serializeAbility(result.manage) };
    }),

  /** Records files uploaded through the `governanceAttachment` route. */
  register: proposalAuthorProcedure
    .input(attachmentRegisterSchema)
    .mutation(async ({ ctx, input }) => {
      rateLimit(ctx.session.user.id);
      const viewer = await loadViewer(ctx.db, ctx.session);
      const attachments = await registerAttachments(ctx.db, {
        viewer,
        ...input,
      });
      return { attachments };
    }),

  remove: proposalAuthorProcedure
    .input(attachmentRemoveSchema)
    .mutation(async ({ ctx, input }) => {
      rateLimit(ctx.session.user.id);
      const viewer = await loadViewer(ctx.db, ctx.session);
      const attachments = await removeAttachment(ctx.db, {
        viewer,
        id: input.id,
      });
      return { attachments, message: "File removed." };
    }),
});

import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  canAmend,
  canCreateProposal,
  canPromoteAmendment,
  canReactToAmendment,
  canWithdrawAmendment,
} from "~/lib/governance/abilities";
import { amendmentVisible } from "~/lib/governance/amendments";
import { isGovernanceStaff } from "~/lib/governance/roles";
import { publicUserSelect } from "~/lib/public-user";
import {
  amendableIdSchema,
  amendmentAcceptSchema,
  amendmentCreateSchema,
  amendmentUpdateSchema,
  emendationIdSchema,
} from "~/lib/validators/governance-amendments";
import {
  createTRPCRouter,
  participantEvenIfBlockedProcedure,
  participantProcedure,
  proposalAuthorEvenIfBlockedProcedure,
  proposalAuthorProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import {
  isAdminOwned,
  loadAmendable,
  loadAmendmentByEmendation,
  referenceFor,
  validateAmendmentContent,
} from "~/server/governance/amendments";
import { autoFollow } from "~/server/governance/follows";
import {
  notifyAmendmentCreated,
  notifyAmendmentReacted,
  notifyProposalPublished,
} from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import {
  proposalChanged,
  writeProposalText,
} from "~/server/governance/proposal-text";
import {
  assertProposalVisible,
  forbidden,
  isProposalVisible,
  serializeAbility,
} from "~/server/governance/proposal-view";
import {
  countAuthoredProposals,
  publishProposal,
} from "~/server/governance/proposals";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message });
}

async function loadOwnDraft(
  db: Parameters<typeof loadAmendmentByEmendation>[0],
  emendationId: string,
  userId: string,
) {
  const amendment = await loadAmendmentByEmendation(db, emendationId);
  if (amendment.amenderId !== userId || amendment.state !== "DRAFT") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found." });
  }
  return amendment;
}

export const governanceAmendmentRouter = createTRPCRouter({
  /** Everything the amend page needs: the text to amend, the ability, a saved draft. */
  context: publicProcedure
    .input(amendableIdSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const amendable = await loadAmendable(ctx.db, input.amendableId);
      assertProposalVisible(viewer, amendable);
      const { process } = amendable;

      const draft = viewer
        ? await ctx.db.governanceAmendment.findFirst({
            where: {
              amendableId: amendable.id,
              amenderId: viewer.id,
              state: "DRAFT",
            },
            select: {
              emendation: { select: { id: true, title: true, body: true } },
            },
          })
        : null;

      return {
        amendable: {
          id: amendable.id,
          reference: referenceFor(process, amendable.number),
          title: amendable.title,
          body: amendable.body,
        },
        process: {
          slug: process.slug,
          title: process.title,
          proposalBodyMaxChars: process.proposalBodyMaxChars,
        },
        draft: draft?.emendation ?? null,
        ability: serializeAbility(canAmend(viewer, process, amendable)),
      };
    }),

  listForProposal: publicProcedure
    .input(z.object({ proposalId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const amendable = await loadAmendable(ctx.db, input.proposalId);
      assertProposalVisible(viewer, amendable);
      const { process } = amendable;
      const isStaff = !!viewer && isGovernanceStaff(viewer.role);

      const [rows, draft] = await Promise.all([
        ctx.db.governanceAmendment.findMany({
          where: {
            amendableId: amendable.id,
            state: { not: "DRAFT" },
            ...(isStaff ? {} : { emendation: { hiddenAt: null } }),
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            state: true,
            amenderId: true,
            createdAt: true,
            amender: { select: publicUserSelect },
            emendation: {
              select: {
                id: true,
                number: true,
                title: true,
                publishedAt: true,
              },
            },
          },
        }),
        viewer
          ? ctx.db.governanceAmendment.findFirst({
              where: {
                amendableId: amendable.id,
                amenderId: viewer.id,
                state: "DRAFT",
              },
              select: { emendationId: true },
            })
          : Promise.resolve(null),
      ]);

      const items = rows
        .filter((row) =>
          amendmentVisible(
            process.amendmentsVisibility,
            viewer?.id ?? null,
            row.amenderId,
            isStaff,
            amendable.authorId,
          ),
        )
        .map((row) => ({
          id: row.id,
          state: row.state,
          amender: row.amender,
          emendationId: row.emendation.id,
          title: row.emendation.title,
          reference: referenceFor(process, row.emendation.number),
          publishedAt: row.emendation.publishedAt,
        }));

      return {
        items,
        amendmentsEnabled: process.amendmentsEnabled,
        draftEmendationId: draft?.emendationId ?? null,
        ability: serializeAbility(canAmend(viewer, process, amendable)),
      };
    }),

  /** The amendment behind an emendation page, with the text it changes. */
  forEmendation: publicProcedure
    .input(emendationIdSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const amendment = await loadAmendmentByEmendation(
        ctx.db,
        input.emendationId,
      );
      const { emendation, amendable } = amendment;
      const { process } = emendation;
      assertProposalVisible(viewer, {
        ...emendation,
        amendableAuthorId: amendable.authorId,
      });
      const amendableVisible = isProposalVisible(viewer, {
        ...amendable,
        process,
      });

      const authoredCount =
        viewer && amendment.state === "REJECTED"
          ? await countAuthoredProposals(ctx.db, viewer.id, process.id)
          : 0;
      const promote = canPromoteAmendment(viewer, process, amendment);

      return {
        amendment: {
          id: amendment.id,
          amendableId: amendment.amendableId,
          state: amendment.state,
          reactedAt: amendment.reactedAt,
          baseVersion: amendment.baseVersion,
        },
        amendable: amendableVisible
          ? {
              id: amendable.id,
              reference: referenceFor(process, amendable.number),
              title: amendable.title,
              body: amendable.body,
              version: amendable.version,
              adminOwned: isAdminOwned(amendable),
            }
          : null,
        emendation: { title: emendation.title, body: emendation.body },
        promoted: amendment.promotedProposal
          ? {
              id: amendment.promotedProposal.id,
              reference: referenceFor(
                process,
                amendment.promotedProposal.number,
              ),
            }
          : null,
        viewer: { isAmender: !!viewer && viewer.id === amendment.amenderId },
        abilities: {
          react: serializeAbility(
            canReactToAmendment(viewer, process, amendable, amendment),
          ),
          withdraw: serializeAbility(canWithdrawAmendment(viewer, amendment)),
          promote: serializeAbility(
            promote.ok
              ? canCreateProposal(viewer, process, { authoredCount })
              : promote,
          ),
        },
      };
    }),

  createDraft: proposalAuthorProcedure
    .input(amendmentCreateSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendable = await loadAmendable(ctx.db, input.amendableId);
      const { process } = amendable;
      forbidden(canAmend(viewer, process, amendable));
      const content = validateAmendmentContent(
        input,
        amendable,
        process.proposalBodyMaxChars,
      );

      return ctx.db.$transaction(async (tx) => {
        const existing = await tx.governanceAmendment.findFirst({
          where: {
            amendableId: amendable.id,
            amenderId: viewer.id,
            state: "DRAFT",
          },
          select: { id: true, emendationId: true },
        });
        if (existing) {
          await tx.governanceProposal.update({
            where: { id: existing.emendationId },
            data: content,
          });
          return {
            amendmentId: existing.id,
            emendationId: existing.emendationId,
          };
        }

        const emendation = await tx.governanceProposal.create({
          data: {
            ...content,
            processId: process.id,
            authorId: viewer.id,
            categoryId: amendable.categoryId,
            isEmendation: true,
          },
          select: { id: true },
        });
        const amendment = await tx.governanceAmendment.create({
          data: {
            amendableId: amendable.id,
            emendationId: emendation.id,
            amenderId: viewer.id,
            baseVersion: amendable.version,
          },
          select: { id: true },
        });
        return { amendmentId: amendment.id, emendationId: emendation.id };
      });
    }),

  updateDraft: proposalAuthorProcedure
    .input(amendmentUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const amendment = await loadOwnDraft(
        ctx.db,
        input.emendationId,
        ctx.session.user.id,
      );
      const content = validateAmendmentContent(
        input,
        amendment.amendable,
        amendment.emendation.process.proposalBodyMaxChars,
      );
      await ctx.db.governanceProposal.update({
        where: { id: amendment.emendationId },
        data: content,
      });
      return {
        amendmentId: amendment.id,
        emendationId: amendment.emendationId,
      };
    }),

  discardDraft: proposalAuthorEvenIfBlockedProcedure
    .input(emendationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const amendment = await loadOwnDraft(
        ctx.db,
        input.emendationId,
        ctx.session.user.id,
      );
      await ctx.db.governanceProposal.delete({
        where: { id: amendment.emendationId },
      });
      return {
        amendableId: amendment.amendableId,
        message: "Draft amendment discarded.",
      };
    }),

  publish: proposalAuthorProcedure
    .input(emendationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendment = await loadOwnDraft(
        ctx.db,
        input.emendationId,
        viewer.id,
      );
      const { amendable, emendation } = amendment;
      const { process } = emendation;
      forbidden(canAmend(viewer, process, amendable));
      validateAmendmentContent(
        emendation,
        amendable,
        process.proposalBodyMaxChars,
      );

      const published = await ctx.db.$transaction(async (tx) => {
        const moved = await tx.governanceAmendment.updateMany({
          where: { id: amendment.id, state: "DRAFT" },
          data: { state: "EVALUATING" },
        });
        if (moved.count === 0) conflict("This amendment is already published.");
        const result = await publishProposal(tx, emendation.id);
        await autoFollow(tx, viewer.id, { proposalId: amendable.id });
        const emailIds = await notifyAmendmentCreated(tx, {
          amendmentId: amendment.id,
          actorId: viewer.id,
          adminOwned: isAdminOwned(amendable),
        });
        return { ...result, emailIds };
      });
      sendQueuedEmails(published.emailIds);

      return {
        amendmentId: amendment.id,
        emendationId: emendation.id,
        emendationReference: published.reference,
        amendableId: amendable.id,
        amendableAuthorId: amendable.authorId,
        amendableReference: referenceFor(process, amendable.number),
        amendableAdminOwned: isAdminOwned(amendable),
        amenderId: viewer.id,
        processId: process.id,
        message: "Amendment published.",
      };
    }),

  withdraw: participantEvenIfBlockedProcedure
    .input(emendationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendment = await loadAmendmentByEmendation(
        ctx.db,
        input.emendationId,
      );
      forbidden(canWithdrawAmendment(viewer, amendment));

      await ctx.db.$transaction(async (tx) => {
        const moved = await tx.governanceAmendment.updateMany({
          where: { id: amendment.id, state: "EVALUATING" },
          data: { state: "WITHDRAWN" },
        });
        if (moved.count === 0) {
          conflict("This amendment is no longer waiting for a response.");
        }
        await tx.governanceProposal.update({
          where: { id: amendment.emendationId },
          data: { withdrawnAt: new Date() },
        });
      });

      return {
        amendmentId: amendment.id,
        emendationId: amendment.emendationId,
        amendableId: amendment.amendableId,
        amendableAuthorId: amendment.amendable.authorId,
        amenderId: amendment.amenderId,
        processId: amendment.emendation.process.id,
        message: "Amendment withdrawn.",
      };
    }),

  accept: participantProcedure
    .input(amendmentAcceptSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendment = await loadAmendmentByEmendation(
        ctx.db,
        input.emendationId,
      );
      const { amendable, emendation } = amendment;
      const { process } = emendation;
      forbidden(canReactToAmendment(viewer, process, amendable, amendment));
      if (amendable.state !== "NOT_ANSWERED" || amendable.withdrawnAt) {
        conflict(
          "This proposal has been answered or withdrawn, so its text can no longer change.",
        );
      }
      if (amendable.version !== input.expectedVersion) proposalChanged();

      const now = new Date();
      const emailIds = await ctx.db.$transaction(async (tx) => {
        const moved = await tx.governanceAmendment.updateMany({
          where: { id: amendment.id, state: "EVALUATING" },
          data: { state: "ACCEPTED", reactedAt: now, reactedById: viewer.id },
        });
        if (moved.count === 0) {
          conflict("This amendment is no longer waiting for a response.");
        }
        await writeProposalText(tx, {
          proposalId: amendable.id,
          expectedVersion: input.expectedVersion,
          current: {
            title: amendable.title,
            body: amendable.body,
            categoryId: amendable.categoryId,
          },
          next: {
            title: emendation.title,
            body: emendation.body,
            categoryId: amendable.categoryId,
          },
          source: "AMENDMENT_ACCEPTED",
          baselineCreatedAt: amendable.publishedAt,
          authorId: amendment.amenderId,
          baselineAuthorId: amendable.authorId,
          actorId: viewer.id,
          amendmentId: amendment.id,
        });
        return notifyAmendmentReacted(tx, {
          amendmentId: amendment.id,
          actorId: viewer.id,
          accepted: true,
        });
      });
      sendQueuedEmails(emailIds);

      return {
        amendmentId: amendment.id,
        emendationId: emendation.id,
        emendationReference: referenceFor(process, emendation.number),
        amendableId: amendable.id,
        amendableAuthorId: amendable.authorId,
        amenderId: amendment.amenderId,
        reactedById: viewer.id,
        processId: process.id,
        state: "ACCEPTED" as const,
        message: "Amendment accepted. The proposal now uses its text.",
      };
    }),

  reject: participantProcedure
    .input(emendationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendment = await loadAmendmentByEmendation(
        ctx.db,
        input.emendationId,
      );
      const { amendable, emendation } = amendment;
      const { process } = emendation;
      forbidden(canReactToAmendment(viewer, process, amendable, amendment));

      const emailIds = await ctx.db.$transaction(async (tx) => {
        const moved = await tx.governanceAmendment.updateMany({
          where: { id: amendment.id, state: "EVALUATING" },
          data: {
            state: "REJECTED",
            reactedAt: new Date(),
            reactedById: viewer.id,
          },
        });
        if (moved.count === 0) {
          conflict("This amendment is no longer waiting for a response.");
        }
        return notifyAmendmentReacted(tx, {
          amendmentId: amendment.id,
          actorId: viewer.id,
          accepted: false,
        });
      });
      sendQueuedEmails(emailIds);

      return {
        amendmentId: amendment.id,
        emendationId: emendation.id,
        emendationReference: referenceFor(process, emendation.number),
        amendableId: amendable.id,
        amendableAuthorId: amendable.authorId,
        amenderId: amendment.amenderId,
        reactedById: viewer.id,
        processId: process.id,
        state: "REJECTED" as const,
        message: "Amendment rejected.",
      };
    }),

  /** Turns a rejected amendment into a standalone proposal by the amender. */
  promote: proposalAuthorProcedure
    .input(emendationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const amendment = await loadAmendmentByEmendation(
        ctx.db,
        input.emendationId,
      );
      const { amendable, emendation } = amendment;
      const { process } = emendation;
      forbidden(canPromoteAmendment(viewer, process, amendment));
      const authoredCount = await countAuthoredProposals(
        ctx.db,
        viewer.id,
        process.id,
      );
      forbidden(canCreateProposal(viewer, process, { authoredCount }));

      const published = await ctx.db.$transaction(async (tx) => {
        const proposal = await tx.governanceProposal.create({
          data: {
            processId: process.id,
            authorId: viewer.id,
            title: emendation.title,
            body: emendation.body,
            categoryId: amendable.categoryId,
          },
          select: { id: true },
        });
        const linked = await tx.governanceAmendment.updateMany({
          where: { id: amendment.id, promotedProposalId: null },
          data: { promotedProposalId: proposal.id },
        });
        if (linked.count === 0) {
          conflict("This amendment has already become a proposal.");
        }
        const result = await publishProposal(tx, proposal.id, {
          proposalLimit: process.proposalLimitPerUser,
        });
        const emailIds = await notifyProposalPublished(tx, {
          proposalId: result.id,
          actorId: viewer.id,
        });
        return { ...result, emailIds };
      });
      sendQueuedEmails(published.emailIds);

      return {
        proposalId: published.id,
        number: published.number,
        reference: published.reference,
        amendmentId: amendment.id,
        emendationId: emendation.id,
        amendableId: amendable.id,
        amendableAuthorId: amendable.authorId,
        amenderId: viewer.id,
        processId: process.id,
        message: "Your amendment is now a proposal.",
      };
    }),
});

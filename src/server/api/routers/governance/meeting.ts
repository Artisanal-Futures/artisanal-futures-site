import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { canCancelRegistration, canRegister } from "~/lib/governance/abilities";
import {
  canSeeOnlineUrl,
  meetingTiming,
  registrationAvailability,
  remainingPlaces,
} from "~/lib/governance/meetings";
import { formatReference } from "~/lib/governance/reference";
import { canParticipate, isGovernanceStaff } from "~/lib/governance/roles";
import {
  meetingCloseSchema,
  meetingFormSchema,
  meetingListSchema,
  meetingRegisterSchema,
  meetingUpdateSchema,
} from "~/lib/validators/governance-meetings";
import {
  adminOnlyProcedure,
  createTRPCRouter,
  participantEvenIfBlockedProcedure,
  participantProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { logGovernanceAction } from "~/server/governance/activity-log";
import {
  cancelMeetingRegistration,
  registerForMeeting,
} from "~/server/governance/meeting-registrations";
import {
  loadPublicMeeting,
  meetingCommentsOpen,
  publicMeetingWhere,
  toLinkedProposal,
} from "~/server/governance/meetings";
import { notifyMeetingClosed } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import { serializeAbility } from "~/server/governance/proposal-view";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";

const LIST_LIMIT = 100;

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed;
}

function toMeetingData(input: z.infer<typeof meetingFormSchema>) {
  return {
    title: input.title,
    description:
      input.description == null
        ? undefined
        : (input.description as Prisma.InputJsonValue),
    type: input.type,
    processId: input.processId ?? null,
    locationName: blankToNull(input.locationName),
    address: blankToNull(input.address),
    locationHints: blankToNull(input.locationHints),
    onlineUrl: blankToNull(input.onlineUrl),
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    registrationsEnabled: input.registrationsEnabled,
    capacity: input.capacity ?? null,
    registrationTerms: blankToNull(input.registrationTerms),
    commentsEnabled: input.commentsEnabled,
  };
}

async function assertProcess(
  db: Prisma.TransactionClient,
  processId: string | null | undefined,
) {
  if (!processId) return;
  const process = await db.governanceProcess.findUnique({
    where: { id: processId },
    select: { id: true },
  });
  if (!process) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose an existing process.",
    });
  }
}

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });

export const governanceMeetingRouter = createTRPCRouter({
  list: publicProcedure
    .input(meetingListSchema)
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const now = new Date();
      const upcoming = input.when === "upcoming";

      const meetings = await ctx.db.governanceMeeting.findMany({
        where: {
          AND: [
            publicMeetingWhere(viewer),
            upcoming ? { endsAt: { gte: now } } : { endsAt: { lt: now } },
            input.processId ? { processId: input.processId } : {},
            input.type ? { type: input.type } : {},
          ],
        },
        orderBy: { startsAt: upcoming ? "asc" : "desc" },
        take: LIST_LIMIT,
        select: {
          id: true,
          title: true,
          type: true,
          startsAt: true,
          endsAt: true,
          locationName: true,
          address: true,
          registrationsEnabled: true,
          capacity: true,
          registrationsCount: true,
          closedAt: true,
          process: { select: { slug: true, title: true } },
        },
      });

      const registeredIds = new Set<string>();
      if (viewer && meetings.length > 0) {
        const rows = await ctx.db.governanceMeetingRegistration.findMany({
          where: {
            userId: viewer.id,
            meetingId: { in: meetings.map((m) => m.id) },
          },
          select: { meetingId: true },
        });
        for (const row of rows) registeredIds.add(row.meetingId);
      }

      return meetings.map((meeting) => ({
        ...meeting,
        timing: meetingTiming(meeting, now),
        availability: registrationAvailability(
          meeting,
          meeting.registrationsCount,
          now,
        ),
        viewerRegistered: registeredIds.has(meeting.id),
      }));
    }),

  get: publicProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const meeting = await loadPublicMeeting(ctx.db, input.id, viewer);
      const now = new Date();

      const registration = viewer
        ? await ctx.db.governanceMeetingRegistration.findUnique({
            where: {
              meetingId_userId: { meetingId: meeting.id, userId: viewer.id },
            },
            select: { code: true, createdAt: true },
          })
        : null;
      const registered = !!registration;
      const isStaff = !!viewer && isGovernanceStaff(viewer.role);
      const participates = !!viewer && canParticipate(viewer.role);

      const showOnlineUrl = canSeeOnlineUrl(
        viewer ? { canParticipate: participates, isStaff } : null,
        meeting,
        registered,
      );

      const { onlineUrl, linkedProposals, bornProposals, process, ...rest } =
        meeting;

      return {
        meeting: {
          ...rest,
          onlineUrl: showOnlineUrl ? onlineUrl : null,
          process: process
            ? { id: process.id, slug: process.slug, title: process.title }
            : null,
          linkedProposals: linkedProposals.map(toLinkedProposal),
          bornProposals: bornProposals.map(toLinkedProposal),
        },
        timing: meetingTiming(meeting, now),
        availability: registrationAvailability(
          meeting,
          meeting.registrationsCount,
          now,
        ),
        remainingPlaces: remainingPlaces(
          meeting.capacity,
          meeting.registrationsCount,
        ),
        commentsOpen: meetingCommentsOpen(meeting),
        viewer: {
          signedIn: !!viewer,
          canParticipate: participates,
          isStaff,
          registration,
          onlineUrlHiddenReason:
            showOnlineUrl || !onlineUrl
              ? null
              : !viewer
                ? ("sign_in" as const)
                : !participates
                  ? ("guest_account" as const)
                  : ("not_registered" as const),
        },
        abilities: {
          register: serializeAbility(
            canRegister(viewer, meeting, { registered, now }),
          ),
          cancelRegistration: serializeAbility(
            canCancelRegistration(viewer, meeting, { registered, now }),
          ),
        },
      };
    }),

  forProposal: publicProcedure
    .input(z.object({ proposalId: z.string().min(1) }))
    .query(({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      return ctx.db.governanceMeeting.findMany({
        where: {
          ...publicMeetingWhere(viewer),
          linkedProposals: { some: { id: input.proposalId } },
        },
        orderBy: { startsAt: "desc" },
        select: { id: true, title: true, startsAt: true, endsAt: true },
      });
    }),

  register: participantProcedure
    .input(meetingRegisterSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const result = await registerForMeeting(ctx.db, {
        meetingId: input.meetingId,
        viewer,
        acceptTerms: input.acceptTerms,
      });
      return { ...result, message: "You are registered." };
    }),

  cancelRegistration: participantEvenIfBlockedProcedure
    .input(z.object({ meetingId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      const result = await cancelMeetingRegistration(ctx.db, {
        meetingId: input.meetingId,
        viewer,
      });
      return { ...result, message: "Your registration was cancelled." };
    }),

  adminList: adminOnlyProcedure.query(({ ctx }) =>
    ctx.db.governanceMeeting.findMany({
      orderBy: { startsAt: "desc" },
      select: {
        id: true,
        title: true,
        type: true,
        startsAt: true,
        endsAt: true,
        publishedAt: true,
        hiddenAt: true,
        closedAt: true,
        registrationsEnabled: true,
        capacity: true,
        registrationsCount: true,
        process: { select: { id: true, title: true } },
      },
    }),
  ),

  adminGet: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(({ ctx, input }) =>
      ctx.db.governanceMeeting.findUnique({
        where: { id: input.id },
        include: {
          process: { select: { id: true, title: true, slug: true } },
          linkedProposals: { select: { id: true } },
        },
      }),
    ),

  create: adminOnlyProcedure
    .input(meetingFormSchema)
    .mutation(async ({ ctx, input }) => {
      await assertProcess(ctx.db, input.processId);
      const data = await ctx.db.$transaction(async (tx) => {
        const created = await tx.governanceMeeting.create({
          data: { ...toMeetingData(input), createdById: ctx.session.user.id },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "meeting.create",
          target: { type: "meeting", id: created.id },
          processId: created.processId,
          data: { meetingTitle: created.title },
        });
        return created;
      });
      return { data, message: "Meeting created as a draft." };
    }),

  update: adminOnlyProcedure
    .input(meetingUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...rest } = input;
      await assertProcess(ctx.db, rest.processId);
      const exists = await ctx.db.governanceMeeting.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) throw notFound();
      const data = await ctx.db.$transaction(async (tx) => {
        const updated = await tx.governanceMeeting.update({
          where: { id },
          data: toMeetingData(rest),
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "meeting.update",
          target: { type: "meeting", id: updated.id },
          processId: updated.processId,
          data: { meetingTitle: updated.title },
        });
        return updated;
      });
      return { data, message: "Meeting saved." };
    }),

  publish: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const meeting = await ctx.db.governanceMeeting.findUnique({
        where: { id: input.id },
        select: { id: true, publishedAt: true, title: true, processId: true },
      });
      if (!meeting) throw notFound();
      if (meeting.publishedAt) {
        return {
          id: meeting.id,
          firstPublish: false,
          message: "The meeting is already published.",
        };
      }
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceMeeting.update({
          where: { id: meeting.id },
          data: { publishedAt: new Date() },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "meeting.publish",
          target: { type: "meeting", id: meeting.id },
          processId: meeting.processId,
          data: { meetingTitle: meeting.title },
        });
      });
      return {
        id: meeting.id,
        firstPublish: true,
        message: "Meeting published.",
      };
    }),

  unpublish: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const meeting = await ctx.db.governanceMeeting.findUnique({
        where: { id: input.id },
        select: { id: true, publishedAt: true, title: true, processId: true },
      });
      if (!meeting) throw notFound();
      await ctx.db.$transaction(async (tx) => {
        await tx.governanceMeeting.update({
          where: { id: meeting.id },
          data: { publishedAt: null },
        });
        if (meeting.publishedAt) {
          await logGovernanceAction(tx, {
            actorId: ctx.session.user.id,
            actorRole: ctx.session.user.role,
            action: "meeting.unpublish",
            target: { type: "meeting", id: meeting.id },
            processId: meeting.processId,
            data: { meetingTitle: meeting.title },
          });
        }
      });
      return { id: meeting.id, message: "Meeting unpublished." };
    }),

  registrations: adminOnlyProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(({ ctx, input }) =>
      ctx.db.governanceMeetingRegistration.findMany({
        where: { meetingId: input.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          code: true,
          createdAt: true,
          termsAcceptedAt: true,
          checkedInAt: true,
          user: {
            select: { id: true, name: true, username: true, email: true },
          },
        },
      }),
    ),

  linkableProposals: adminOnlyProcedure
    .input(z.object({ processId: z.string().min(1).nullable().optional() }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.governanceProposal.findMany({
        where: {
          publishedAt: { not: null },
          isEmendation: false,
          ...(input.processId ? { processId: input.processId } : {}),
        },
        orderBy: { publishedAt: "desc" },
        take: 500,
        select: {
          id: true,
          title: true,
          number: true,
          process: { select: { title: true, referencePrefix: true } },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        processTitle: row.process.title,
        reference: row.number
          ? formatReference(row.process.referencePrefix, row.number)
          : null,
      }));
    }),

  close: adminOnlyProcedure
    .input(meetingCloseSchema)
    .mutation(async ({ ctx, input }) => {
      const meeting = await ctx.db.governanceMeeting.findUnique({
        where: { id: input.id },
        select: {
          id: true,
          title: true,
          processId: true,
          startsAt: true,
          closedAt: true,
          publishedAt: true,
        },
      });
      if (!meeting) throw notFound();
      if (meeting.startsAt.getTime() > Date.now()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A meeting can be closed once it has started.",
        });
      }

      const linkedProposalIds = [...new Set(input.linkedProposalIds)];
      if (linkedProposalIds.length > 0) {
        const found = await ctx.db.governanceProposal.count({
          where: {
            id: { in: linkedProposalIds },
            publishedAt: { not: null },
            isEmendation: false,
          },
        });
        if (found !== linkedProposalIds.length) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Some linked proposals could not be found.",
          });
        }
      }

      const closedAt = meeting.closedAt ?? new Date();
      const emailIds = await ctx.db.$transaction(async (tx) => {
        await tx.governanceMeeting.update({
          where: { id: meeting.id },
          data: {
            closedAt,
            minutes:
              input.minutes == null
                ? undefined
                : (input.minutes as Prisma.InputJsonValue),
            attendeesCount: input.attendeesCount ?? null,
            contributingOrganizations: blankToNull(
              input.contributingOrganizations,
            ),
            linkedProposals: {
              set: linkedProposalIds.map((id) => ({ id })),
            },
          },
        });
        await logGovernanceAction(tx, {
          actorId: ctx.session.user.id,
          actorRole: ctx.session.user.role,
          action: "meeting.close",
          target: { type: "meeting", id: meeting.id },
          processId: meeting.processId,
          data: { meetingTitle: meeting.title },
        });
        return !meeting.closedAt && meeting.publishedAt
          ? notifyMeetingClosed(tx, {
              meetingId: meeting.id,
              actorId: ctx.session.user.id,
            })
          : [];
      });
      sendQueuedEmails(emailIds);

      return {
        id: meeting.id,
        closedAt,
        firstClose: !meeting.closedAt,
        published: !!meeting.publishedAt,
        linkedProposalIds,
        message: meeting.closedAt
          ? "Closing report updated."
          : "Meeting closed.",
      };
    }),
});

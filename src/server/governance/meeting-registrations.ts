import type { PrismaClient } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { Viewer } from "~/lib/governance/abilities";
import {
  canCancelRegistration,
  canRegister,
  denyMessage,
} from "~/lib/governance/abilities";
import { isDueForReminder } from "~/lib/governance/meetings";

import { autoFollow } from "./follows";
import { newRegistrationCode, publicMeetingWhere } from "./meetings";
import { notifyMeetingRegistration } from "./notification-events";
import { sendQueuedEmails } from "./notify";
import { isUniqueViolation, withSerializableRetry } from "./transactions";

const meetingForRegistration = {
  id: true,
  title: true,
  publishedAt: true,
  hiddenAt: true,
  startsAt: true,
  endsAt: true,
  registrationsEnabled: true,
  capacity: true,
  registrationsCount: true,
  registrationTerms: true,
} as const;

/**
 * Registers the viewer. Capacity is checked inside a Serializable
 * transaction so two people cannot take the last place at once.
 */
export async function registerForMeeting(
  db: PrismaClient,
  {
    meetingId,
    viewer,
    acceptTerms,
  }: { meetingId: string; viewer: NonNullable<Viewer>; acceptTerms: boolean },
) {
  try {
    const result = await withSerializableRetry(db, async (tx) => {
      const meeting = await tx.governanceMeeting.findFirst({
        where: { id: meetingId, ...publicMeetingWhere(viewer) },
        select: meetingForRegistration,
      });
      if (!meeting) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Meeting not found.",
        });
      }

      const existing = await tx.governanceMeetingRegistration.findUnique({
        where: { meetingId_userId: { meetingId, userId: viewer.id } },
        select: { id: true },
      });
      const ability = canRegister(viewer, meeting, {
        registered: !!existing,
        now: new Date(),
      });
      if (!ability.ok) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: denyMessage(ability.reason),
        });
      }

      const terms = meeting.registrationTerms?.trim();
      if (terms && !acceptTerms) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Accept the registration terms to register.",
        });
      }

      let code = newRegistrationCode();
      while (
        await tx.governanceMeetingRegistration.findUnique({
          where: { meetingId_code: { meetingId, code } },
          select: { id: true },
        })
      ) {
        code = newRegistrationCode();
      }

      const now = new Date();
      const registration = await tx.governanceMeetingRegistration.create({
        data: {
          meetingId,
          userId: viewer.id,
          code,
          termsAcceptedAt: terms ? now : null,
          // The confirmation already carries the details; skip a reminder
          // that would arrive minutes later.
          reminderSentAt: isDueForReminder(meeting.startsAt, null, now)
            ? now
            : null,
        },
        select: { id: true, code: true, createdAt: true },
      });
      await tx.governanceMeeting.update({
        where: { id: meetingId },
        data: { registrationsCount: { increment: 1 } },
      });
      await autoFollow(tx, viewer.id, { meetingId });
      const emailIds = await notifyMeetingRegistration(tx, {
        meetingId,
        userId: viewer.id,
        code: registration.code,
      });

      return {
        meetingId,
        meetingTitle: meeting.title,
        userId: viewer.id,
        registrationId: registration.id,
        code: registration.code,
        emailIds,
      };
    });
    const { emailIds, ...registered } = result;
    sendQueuedEmails(emailIds);
    return registered;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: denyMessage("already_registered"),
      });
    }
    throw error;
  }
}

export async function cancelMeetingRegistration(
  db: PrismaClient,
  { meetingId, viewer }: { meetingId: string; viewer: NonNullable<Viewer> },
) {
  return withSerializableRetry(db, async (tx) => {
    const meeting = await tx.governanceMeeting.findUnique({
      where: { id: meetingId },
      select: meetingForRegistration,
    });
    if (!meeting) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });
    }

    const existing = await tx.governanceMeetingRegistration.findUnique({
      where: { meetingId_userId: { meetingId, userId: viewer.id } },
      select: { id: true },
    });
    const ability = canCancelRegistration(viewer, meeting, {
      registered: !!existing,
      now: new Date(),
    });
    if (!ability.ok) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: denyMessage(ability.reason),
      });
    }

    await tx.governanceMeetingRegistration.delete({
      where: { id: existing!.id },
    });
    await tx.governanceMeeting.update({
      where: { id: meetingId },
      data: { registrationsCount: { decrement: 1 } },
    });

    return { meetingId, userId: viewer.id };
  });
}

import type { PrismaClient } from "generated/prisma";

import {
  isDueForReminder,
  REMINDER_LEAD_HOURS,
} from "~/lib/governance/meetings";

import { publicMeetingWhere } from "./meetings";
import { notifyMeetingReminder } from "./notification-events";

/**
 * Queues one reminder per registration for public meetings starting within
 * the reminder window. `reminderSentAt` is claimed with a conditional update
 * in the same transaction as the notification, so reruns never double up.
 * Emails go out with the delivery sweep that follows.
 */
export async function queueMeetingReminders(
  db: PrismaClient,
  now = new Date(),
): Promise<{ queued: number }> {
  const windowEnd = new Date(
    now.getTime() + REMINDER_LEAD_HOURS * 60 * 60 * 1000,
  );
  const registrations = await db.governanceMeetingRegistration.findMany({
    where: {
      reminderSentAt: null,
      meeting: {
        ...publicMeetingWhere(null),
        closedAt: null,
        startsAt: { gt: now, lte: windowEnd },
      },
    },
    select: {
      id: true,
      userId: true,
      meetingId: true,
      reminderSentAt: true,
      meeting: { select: { startsAt: true } },
    },
  });

  let queued = 0;
  for (const registration of registrations) {
    if (
      !isDueForReminder(
        registration.meeting.startsAt,
        registration.reminderSentAt,
        now,
      )
    ) {
      continue;
    }
    const claimed = await db.$transaction(async (tx) => {
      const { count } = await tx.governanceMeetingRegistration.updateMany({
        where: { id: registration.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (count === 0) return false;
      await notifyMeetingReminder(tx, {
        meetingId: registration.meetingId,
        userId: registration.userId,
      });
      return true;
    });
    if (claimed) queued++;
  }
  return { queued };
}

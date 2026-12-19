import { db } from "~/server/db";
import type { NotificationKind } from "~/lib/governance/constants";
import { formatMeetingTimeRange } from "~/lib/governance/meeting-dates";
import { canSeeOnlineUrl, meetingTypeLabel } from "~/lib/governance/meetings";
import { renderNotification } from "~/lib/governance/notifications/copy";
import {
  sendGovernanceMeetingEmail,
  sendGovernanceNotificationEmail,
} from "~/lib/email/governance";
import { canParticipate, isGovernanceStaff } from "~/lib/governance/roles";
import { absoluteUrl } from "~/lib/seo/site";

import { meetingLocationText } from "./meetings";
import { findRedactedNotificationIds } from "./notification-redaction";

export const MAX_EMAIL_ATTEMPTS = 3;
const STALE_SENDING_MS = 15 * 60 * 1000;
const SWEEP_BATCH = 100;
const SETTINGS_PATH = "/governance/notifications";

const MEETING_KINDS: ReadonlySet<NotificationKind> = new Set([
  "MEETING_REGISTRATION_CONFIRMED",
  "MEETING_REMINDER",
]);

export type DeliverySummary = { sent: number; failed: number; reset: number };

/**
 * Sends queued notification emails. With ids, only those rows; without,
 * a sweep of everything PENDING or FAILED with attempts left. Each row is
 * claimed with a conditional update first, so overlapping runs never send
 * the same email twice. Never throws.
 */
export async function deliverEmails(ids?: string[]): Promise<DeliverySummary> {
  const summary: DeliverySummary = { sent: 0, failed: 0, reset: 0 };
  try {
    const reset = await db.governanceNotification.updateMany({
      where: {
        emailStatus: "SENDING",
        updatedAt: { lt: new Date(Date.now() - STALE_SENDING_MS) },
      },
      data: { emailStatus: "FAILED" },
    });
    summary.reset = reset.count;

    const candidates = await db.governanceNotification.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        OR: [
          { emailStatus: "PENDING" },
          { emailStatus: "FAILED", emailAttempts: { lt: MAX_EMAIL_ATTEMPTS } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: ids ? undefined : SWEEP_BATCH,
      select: { id: true },
    });

    for (const { id } of candidates) {
      const outcome = await deliverOne(id);
      if (outcome === "sent") summary.sent++;
      if (outcome === "failed") summary.failed++;
    }
  } catch (error) {
    console.error("[governance/email] Delivery run failed:", error);
  }
  return summary;
}

async function deliverOne(id: string): Promise<"sent" | "failed" | "skipped"> {
  const claimed = await db.governanceNotification.updateMany({
    where: {
      id,
      OR: [
        { emailStatus: "PENDING" },
        { emailStatus: "FAILED", emailAttempts: { lt: MAX_EMAIL_ATTEMPTS } },
      ],
    },
    data: { emailStatus: "SENDING", emailAttempts: { increment: 1 } },
  });
  if (claimed.count === 0) return "skipped";

  try {
    const ok = await sendFor(id);
    await db.governanceNotification.update({
      where: { id },
      data: ok
        ? { emailStatus: "SENT", emailedAt: new Date() }
        : { emailStatus: "SKIPPED" },
    });
    return ok ? "sent" : "skipped";
  } catch (error) {
    console.error(`[governance/email] Sending ${id} failed:`, error);
    await db.governanceNotification
      .update({ where: { id }, data: { emailStatus: "FAILED" } })
      .catch(() => undefined);
    return "failed";
  }
}

/** Returns false when there is nothing to send (no address, meeting gone). */
async function sendFor(id: string): Promise<boolean> {
  const notification = await db.governanceNotification.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      kind: true,
      data: true,
      url: true,
      proposalId: true,
      meetingId: true,
      user: { select: { id: true, email: true, role: true } },
    },
  });
  const to = notification.user.email;
  if (!to) return false;
  const redacted = await findRedactedNotificationIds(db, [notification]);
  if (redacted.has(notification.id)) return false;

  const settingsUrl = absoluteUrl(SETTINGS_PATH);

  if (MEETING_KINDS.has(notification.kind) && notification.meetingId) {
    const meeting = await db.governanceMeeting.findUnique({
      where: { id: notification.meetingId },
      select: {
        id: true,
        title: true,
        type: true,
        startsAt: true,
        endsAt: true,
        locationName: true,
        address: true,
        locationHints: true,
        onlineUrl: true,
        registrationsEnabled: true,
        publishedAt: true,
        registrations: {
          where: { userId: notification.user.id },
          select: { code: true },
        },
      },
    });
    if (!meeting?.publishedAt) return false;

    const registration = meeting.registrations[0] ?? null;
    const role = notification.user.role;
    const showOnlineUrl = canSeeOnlineUrl(
      { canParticipate: canParticipate(role), isStaff: isGovernanceStaff(role) },
      meeting,
      !!registration,
    );

    const result = await sendGovernanceMeetingEmail({
      to,
      variant:
        notification.kind === "MEETING_REMINDER" ? "reminder" : "confirmation",
      meetingTitle: meeting.title,
      timeRange: formatMeetingTimeRange(meeting.startsAt, meeting.endsAt),
      typeLabel: meetingTypeLabel(meeting.type),
      location: meetingLocationText(meeting),
      locationHints: meeting.locationHints,
      onlineUrl: showOnlineUrl ? meeting.onlineUrl : null,
      registrationCode: registration?.code ?? null,
      meetingUrl: absoluteUrl(notification.url),
      calendarUrl: absoluteUrl(`/governance/meetings/${meeting.id}/calendar.ics`),
      settingsUrl,
    });
    if (!result.success) throw new Error("Meeting email was not accepted.");
    return true;
  }

  const rendered = renderNotification(notification.kind, notification.data);
  const result = await sendGovernanceNotificationEmail({
    to,
    title: rendered.title,
    body: rendered.body,
    ctaLabel: rendered.ctaLabel,
    ctaUrl: absoluteUrl(notification.url),
    settingsUrl,
    kind: notification.kind,
  });
  if (!result.success) throw new Error("Notification email was not accepted.");
  return true;
}

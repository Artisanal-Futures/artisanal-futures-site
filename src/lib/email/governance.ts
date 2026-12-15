import { GovernanceMeetingEmail } from "~/emails/governance-meeting";
import { GovernanceNotificationEmail } from "~/emails/governance-notification";

import { EMAIL_FROM, sendEmail } from "./send";

const FROM_NAME = "Artisanal Futures";

export async function sendGovernanceNotificationEmail(params: {
  to: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  settingsUrl: string;
  kind: string;
}) {
  return sendEmail({
    from: EMAIL_FROM.NOREPLY,
    fromName: FROM_NAME,
    to: params.to,
    subject: params.title,
    react: GovernanceNotificationEmail({
      title: params.title,
      body: params.body,
      ctaLabel: params.ctaLabel,
      ctaUrl: params.ctaUrl,
      settingsUrl: params.settingsUrl,
    }),
    tags: [
      { name: "category", value: "governance" },
      { name: "kind", value: params.kind.toLowerCase() },
    ],
  });
}

export async function sendGovernanceMeetingEmail(params: {
  to: string;
  variant: "confirmation" | "reminder";
  meetingTitle: string;
  timeRange: string;
  typeLabel: string;
  location: string | null;
  locationHints: string | null;
  onlineUrl: string | null;
  registrationCode: string | null;
  meetingUrl: string;
  calendarUrl: string;
  settingsUrl: string;
}) {
  const { to, ...props } = params;
  return sendEmail({
    from: EMAIL_FROM.NOREPLY,
    fromName: FROM_NAME,
    to,
    subject:
      params.variant === "confirmation"
        ? `You're registered for ${params.meetingTitle}`
        : `Reminder: ${params.meetingTitle} starts soon`,
    react: GovernanceMeetingEmail(props),
    tags: [
      { name: "category", value: "governance" },
      { name: "kind", value: `meeting_${params.variant}` },
    ],
  });
}

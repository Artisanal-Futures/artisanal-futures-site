import type { NotificationKind } from "../constants";

export type NotificationEmailSettings = {
  emailEnabled: boolean;
  emailComments: boolean;
};

export const DEFAULT_EMAIL_SETTINGS: NotificationEmailSettings = {
  emailEnabled: true,
  emailComments: true,
};

const COMMENT_KINDS: ReadonlySet<NotificationKind> = new Set([
  "COMMENT_CREATED",
  "COMMENT_REPLY",
]);

const RATIFICATION_KINDS: ReadonlySet<NotificationKind> = new Set([
  "RATIFICATION_OPENED",
  "RATIFICATION_CLOSED",
]);

/** Whether a notification of this kind should also go out by email. */
export function shouldEmail(
  kind: NotificationKind,
  settings: NotificationEmailSettings | null | undefined,
): boolean {
  const effective = settings ?? DEFAULT_EMAIL_SETTINGS;
  if (!effective.emailEnabled) return false;
  // Mentions always go out once email is on, even when comment emails are muted.
  if (kind === "COMMENT_MENTION") return true;
  // Member votes are not comments, so only the master email switch applies.
  if (RATIFICATION_KINDS.has(kind)) return true;
  if (COMMENT_KINDS.has(kind)) return effective.emailComments;
  return true;
}

import type { ReportReason } from "./constants";

import { HIDE_THRESHOLD } from "./constants";

export type ModerationState = {
  reportsCount: number;
  hiddenAt: Date | null;
  dismissedAt: Date | null;
};

export type ModerationStatus = "pending" | "hidden" | "dismissed";

export type ModerationTargetKind = "proposal" | "comment" | "meeting";

/**
 * Decides whether a report pushes content over the auto-hide threshold.
 * `moderation` is the state after the new report was counted. Content staff
 * already reviewed (dismissed or unhidden) is never auto-hidden again.
 */
export function afterReport(moderation: ModerationState): { hide: boolean } {
  return {
    hide:
      moderation.hiddenAt === null &&
      moderation.dismissedAt === null &&
      moderation.reportsCount >= HIDE_THRESHOLD,
  };
}

export function moderationStatus(
  moderation: ModerationState,
): ModerationStatus {
  if (moderation.hiddenAt) return "hidden";
  if (moderation.dismissedAt) return "dismissed";
  return "pending";
}

export function moderationTargetKind(moderation: {
  proposalId: string | null;
  commentId: string | null;
  meetingId: string | null;
}): ModerationTargetKind | null {
  if (moderation.proposalId) return "proposal";
  if (moderation.commentId) return "comment";
  if (moderation.meetingId) return "meeting";
  return null;
}

export const REPORT_REASON_LABELS: Record<
  ReportReason,
  { label: string; description: string }
> = {
  SPAM: {
    label: "Spam",
    description: "Advertising, scams or the same thing posted again and again.",
  },
  OFFENSIVE: {
    label: "Offensive",
    description: "Harassment, hate speech or personal attacks.",
  },
  DOES_NOT_BELONG: {
    label: "Does not belong here",
    description: "Off topic, or against the participation guidelines.",
  },
};

export type ReasonCounts = Record<ReportReason, number>;

export function countReasons(
  reports: readonly { reason: ReportReason }[],
): ReasonCounts {
  const counts: ReasonCounts = { SPAM: 0, OFFENSIVE: 0, DOES_NOT_BELONG: 0 };
  for (const report of reports) counts[report.reason] += 1;
  return counts;
}

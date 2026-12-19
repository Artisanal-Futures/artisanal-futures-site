import type {
  GovernancePhase,
  NotificationKind,
  ProposalState,
} from "../constants";

import { formatGovernanceDate } from "../dates";
import { proposalStateLabel } from "../display-state";
import { phaseLabel } from "../phase-rules";

/** Data stored with each notification kind. `actorName` is filled in by `notify`. */
export type NotificationDataMap = {
  PROPOSAL_PUBLISHED_IN_PROCESS: {
    proposalTitle: string;
    reference: string;
    processTitle: string;
  };
  PROPOSAL_STATE_CHANGED: {
    proposalTitle: string;
    reference: string;
    state: ProposalState;
  };
  PROPOSAL_ENDORSED: { proposalTitle: string; reference: string };
  COMMENT_CREATED: { targetTitle: string; excerpt: string; commentId: string };
  COMMENT_REPLY: { targetTitle: string; excerpt: string; commentId: string };
  AMENDMENT_CREATED: {
    proposalTitle: string;
    reference: string;
    emendationReference: string;
  };
  AMENDMENT_ACCEPTED: { proposalTitle: string; emendationReference: string };
  AMENDMENT_REJECTED: { proposalTitle: string; emendationReference: string };
  MEETING_REGISTRATION_CONFIRMED: {
    meetingTitle: string;
    startsAt: string;
    code: string;
  };
  MEETING_REMINDER: { meetingTitle: string; startsAt: string };
  MEETING_CLOSED: { meetingTitle: string };
  PROCESS_PHASE_CHANGED: { processTitle: string; phase: GovernancePhase };
  CONTENT_HIDDEN: {
    contentKind: "proposal" | "comment" | "meeting";
    title: string;
  };
  VALUATOR_ASSIGNED: { proposalTitle: string; reference: string };
  COMMENT_MENTION: { targetTitle: string; excerpt: string; commentId: string };
  IMPLEMENTATION_UPDATED: {
    proposalTitle: string;
    reference: string;
    status: string;
    progress: number;
    updateId: string;
  };
  RATIFICATION_OPENED: {
    proposalTitle: string;
    reference: string;
    closesAt: string;
  };
  RATIFICATION_CLOSED: {
    proposalTitle: string;
    reference: string;
    outcome: string;
    yes: number;
    no: number;
    abstain: number;
  };
};

export type NotificationData<K extends NotificationKind = NotificationKind> =
  NotificationDataMap[K] & { actorName?: string | null };

export type RenderedNotification = {
  title: string;
  body: string;
  ctaLabel: string;
};

function text(
  data: Record<string, unknown>,
  key: string,
  fallback = "",
): string {
  const value = data[key];
  return typeof value === "string" && value.trim() ? value : fallback;
}

function quoted(value: string): string {
  return value ? `"${value}"` : "an item";
}

const CONTENT_KIND_LABELS: Record<string, string> = {
  proposal: "proposal",
  comment: "comment",
  meeting: "meeting",
};

const IMPLEMENTATION_STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

function implementationStatusLabel(status: string): string {
  if (!status) return "Unknown";
  return IMPLEMENTATION_STATUS_LABELS[status] ?? status;
}

/** Vote tally as a whole number; anything unreadable is 0. */
function voteCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

/** "Mar 4, 2027" for a stored ISO date, or "the closing date" when unreadable. */
function closingDateLabel(value: unknown): string {
  if (typeof value !== "string" || !value) return "the closing date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "the closing date";
  return formatGovernanceDate(date);
}

/** Whole-number percentage clamped to 0 to 100; anything unreadable is 0. */
function progressPercent(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

/** Shown in place of a notification whose content was hidden or removed since. */
export const UNAVAILABLE_NOTIFICATION: RenderedNotification = {
  title: "Content no longer available",
  body: "This item was removed or hidden after this notification was sent.",
  ctaLabel: "",
};

/** The comment a COMMENT_* notification points at, when its data records one. */
export function notificationCommentId(rawData: unknown): string | null {
  if (!rawData || typeof rawData !== "object") return null;
  const value = (rawData as Record<string, unknown>).commentId;
  return typeof value === "string" && value ? value : null;
}

/**
 * Title, body and call-to-action for a stored notification. Reads the JSON
 * defensively, since rows outlive the code that wrote them.
 */
export function renderNotification(
  kind: NotificationKind,
  rawData: unknown,
): RenderedNotification {
  const data =
    rawData && typeof rawData === "object"
      ? (rawData as Record<string, unknown>)
      : {};
  const actor = text(data, "actorName", "Someone");

  switch (kind) {
    case "PROPOSAL_PUBLISHED_IN_PROCESS":
      return {
        title: `New proposal in ${text(data, "processTitle", "a process you follow")}`,
        body: `${actor} published ${text(data, "reference")} ${quoted(text(data, "proposalTitle"))}.`.replace(
          /\s+/g,
          " ",
        ),
        ctaLabel: "Read the proposal",
      };
    case "PROPOSAL_STATE_CHANGED": {
      const state = text(data, "state") as ProposalState;
      const label = state ? proposalStateLabel(state) : "";
      return {
        title: label
          ? `Proposal marked ${label.toLowerCase()}`
          : "Proposal status changed",
        body: `${quoted(text(data, "proposalTitle"))} is now ${label ? label.toLowerCase() : "updated"}.`,
        ctaLabel: "See the answer",
      };
    }
    case "PROPOSAL_ENDORSED":
      return {
        title: "Your proposal was endorsed",
        body: `${actor} endorsed ${quoted(text(data, "proposalTitle"))}.`,
        ctaLabel: "View the proposal",
      };
    case "COMMENT_CREATED":
      return {
        title: `New comment on ${quoted(text(data, "targetTitle"))}`,
        body: `${actor} wrote: ${text(data, "excerpt")}`,
        ctaLabel: "Read the comment",
      };
    case "COMMENT_REPLY":
      return {
        title: `${actor} replied to your comment`,
        body: `On ${quoted(text(data, "targetTitle"))}: ${text(data, "excerpt")}`,
        ctaLabel: "Read the reply",
      };
    case "AMENDMENT_CREATED":
      return {
        title: "New amendment to a proposal",
        body: `${actor} suggested ${text(data, "emendationReference", "an amendment")} for ${quoted(text(data, "proposalTitle"))}.`,
        ctaLabel: "Review the amendment",
      };
    case "AMENDMENT_ACCEPTED":
      return {
        title: "Your amendment was accepted",
        body: `${text(data, "emendationReference", "Your amendment")} is now part of ${quoted(text(data, "proposalTitle"))}.`,
        ctaLabel: "View the proposal",
      };
    case "AMENDMENT_REJECTED":
      return {
        title: "Your amendment was not accepted",
        body: `${text(data, "emendationReference", "Your amendment")} to ${quoted(text(data, "proposalTitle"))} was rejected. You can still turn it into its own proposal.`,
        ctaLabel: "View the amendment",
      };
    case "MEETING_REGISTRATION_CONFIRMED":
      return {
        title: `You're registered for ${quoted(text(data, "meetingTitle"))}`,
        body: `Your registration code is ${text(data, "code", "on the meeting page")}.`,
        ctaLabel: "View the meeting",
      };
    case "MEETING_REMINDER":
      return {
        title: `Reminder: ${text(data, "meetingTitle", "your meeting")} is coming up`,
        body: "The meeting starts within the next day.",
        ctaLabel: "View the meeting",
      };
    case "MEETING_CLOSED":
      return {
        title: `Minutes posted for ${quoted(text(data, "meetingTitle"))}`,
        body: "The meeting report and the proposals it covered are now available.",
        ctaLabel: "Read the report",
      };
    case "PROCESS_PHASE_CHANGED": {
      const phase = text(data, "phase") as GovernancePhase;
      const label = phase ? phaseLabel(phase) : "a new phase";
      return {
        title: `${text(data, "processTitle", "A process you follow")} moved to ${label}`,
        body: `The process is now in the ${label} phase.`,
        ctaLabel: "See what changed",
      };
    }
    case "CONTENT_HIDDEN": {
      const contentKind =
        CONTENT_KIND_LABELS[text(data, "contentKind")] ?? "content";
      return {
        title: `Your ${contentKind} was hidden`,
        body: `${quoted(text(data, "title"))} was hidden after reports from the community or a staff review. If you think this was a mistake, get in touch.`,
        ctaLabel: "Contact us",
      };
    }
    case "VALUATOR_ASSIGNED":
      return {
        title: "You were assigned a proposal to evaluate",
        body: `${text(data, "reference")} ${quoted(text(data, "proposalTitle"))}.`.trim(),
        ctaLabel: "Open the evaluation",
      };
    case "COMMENT_MENTION":
      return {
        title: `${actor} mentioned you`,
        body: `In a comment on ${quoted(text(data, "targetTitle"))}: ${text(data, "excerpt")}`,
        ctaLabel: "View comment",
      };
    case "IMPLEMENTATION_UPDATED": {
      const progress = progressPercent(data.progress);
      return {
        title: `Progress update on ${quoted(text(data, "proposalTitle"))}`,
        body: `${text(data, "reference", "This proposal")} is ${progress}% complete. Status: ${implementationStatusLabel(text(data, "status"))}.`,
        ctaLabel: "View progress",
      };
    }
    case "RATIFICATION_OPENED":
      return {
        title: `Member vote open on ${quoted(text(data, "proposalTitle"))}`,
        body: `Vote yes, no or abstain on ${text(data, "reference", "this proposal")} before ${closingDateLabel(data.closesAt)}. Your vote is secret.`,
        ctaLabel: "Vote now",
      };
    case "RATIFICATION_CLOSED": {
      const reference = text(data, "reference", "This proposal");
      const subject = text(data, "reference", "this proposal");
      const outcome = text(data, "outcome");
      const tally = `${voteCount(data.yes)} yes, ${voteCount(data.no)} no, ${voteCount(data.abstain)} abstain`;
      let body: string;
      if (outcome === "PASSED") {
        body = `${reference} was ratified: ${tally}.`;
      } else if (outcome === "FAILED_QUORUM") {
        body = `${reference} was not ratified because too few members voted.`;
      } else if (outcome === "FAILED_VOTE") {
        body = `${reference} was not ratified: ${tally}.`;
      } else {
        body = `The member vote on ${subject} has closed.`;
      }
      return {
        title: `Member vote result for ${quoted(text(data, "proposalTitle"))}`,
        body,
        ctaLabel: "See the result",
      };
    }
  }
}

import type { GovernancePhase } from "./constants";

import { GOVERNANCE_PHASES } from "./constants";
import { phaseLabel } from "./phase-rules";

export const GOVERNANCE_ACTIONS = [
  "process.create",
  "process.update",
  "process.phase_change",
  "process.delete",
  "category.create",
  "category.update",
  "category.delete",
  "category.reorder",
  "meeting.create",
  "meeting.update",
  "meeting.publish",
  "meeting.unpublish",
  "meeting.close",
  "meeting.check_in",
  "meeting.check_in_undo",
  "proposal.valuator_assign",
  "proposal.valuator_unassign",
  "proposal.note_add",
  "proposal.draft_answer_save",
  "proposal.set_evaluating",
  "proposal.answer_publish",
  "proposal.official_create",
  "moderation.hide",
  "moderation.auto_hide",
  "moderation.unhide",
  "moderation.dismiss",
  "user.block",
  "user.unblock",
  "implementation.update_post",
  "implementation.update_edit",
  "implementation.update_delete",
  "ratification.open",
  "ratification.close",
  "ratification.cancel",
] as const;

export type GovernanceAction = (typeof GOVERNANCE_ACTIONS)[number];

export function isGovernanceAction(s: string): s is GovernanceAction {
  return (GOVERNANCE_ACTIONS as readonly string[]).includes(s);
}

export const ACTION_TARGET_TYPES = [
  "process",
  "category",
  "meeting",
  "proposal",
  "comment",
  "user",
  "implementation",
  "registration",
] as const;

export type ActionTargetType = (typeof ACTION_TARGET_TYPES)[number];

type ProcessData = { processTitle: string; changes?: string[] };
type CategoryData = { categoryName: string; processTitle?: string };
type MeetingData = { meetingTitle: string };
type CheckInData = { meetingTitle: string; attendeeName: string | null };
type ProposalRef = { proposalTitle: string; reference: string | null };
type ValuatorData = ProposalRef & { valuatorName: string | null };
type ModerationData = {
  contentKind: "proposal" | "comment" | "meeting";
  excerpt: string;
  reportsCount?: number;
};
type ImplementationData = ProposalRef & { status?: string; progress?: number };
/**
 * Member vote entries. Aggregate counts only: never a ballot choice or
 * anything that ties a member to a choice.
 */
type RatificationData = ProposalRef & {
  ratificationId: string;
  closesAt?: string;
  eligible?: number;
  outcome?: string;
  tallies?: { yes: number; no: number; abstain: number };
  voted?: number;
  reason?: string;
};

export type GovernanceActionDataMap = {
  "process.create": ProcessData;
  "process.update": ProcessData;
  "process.phase_change": { processTitle: string; from: string; to: string };
  "process.delete": ProcessData;
  "category.create": CategoryData;
  "category.update": CategoryData;
  "category.delete": CategoryData;
  "category.reorder": { processTitle: string; count: number };
  "meeting.create": MeetingData;
  "meeting.update": MeetingData;
  "meeting.publish": MeetingData;
  "meeting.unpublish": MeetingData;
  "meeting.close": MeetingData;
  "meeting.check_in": CheckInData;
  "meeting.check_in_undo": CheckInData;
  "proposal.valuator_assign": ValuatorData;
  "proposal.valuator_unassign": ValuatorData;
  "proposal.note_add": ProposalRef;
  "proposal.draft_answer_save": ProposalRef & { draftState: string | null };
  "proposal.set_evaluating": ProposalRef & { from: string };
  "proposal.answer_publish": ProposalRef & { from: string; to: string };
  "proposal.official_create": ProposalRef;
  "moderation.hide": ModerationData;
  "moderation.auto_hide": ModerationData;
  "moderation.unhide": ModerationData;
  "moderation.dismiss": ModerationData;
  "user.block": {
    userName: string | null;
    reason: string | null;
    hiddenCount: number;
  };
  "user.unblock": { userName: string | null; restoredCount: number };
  "implementation.update_post": ImplementationData;
  "implementation.update_edit": ImplementationData;
  "implementation.update_delete": ImplementationData;
  "ratification.open": RatificationData;
  "ratification.close": RatificationData;
  "ratification.cancel": RatificationData;
};

export type ActionGroup =
  | "process"
  | "meeting"
  | "proposal"
  | "moderation"
  | "member"
  | "implementation"
  | "ratification";

export const ACTION_GROUP_LABELS: Record<ActionGroup, string> = {
  process: "Processes",
  meeting: "Meetings",
  proposal: "Proposals",
  moderation: "Moderation",
  member: "Members",
  implementation: "Implementation",
  ratification: "Member votes",
};

export function actionGroup(action: GovernanceAction): ActionGroup {
  const prefix = action.split(".")[0];
  switch (prefix) {
    case "category":
    case "process":
      return "process";
    case "user":
      return "member";
    case "meeting":
    case "proposal":
    case "moderation":
    case "implementation":
    case "ratification":
      return prefix;
    default:
      return "process";
  }
}

export const ACTION_LABELS: Record<GovernanceAction, string> = {
  "process.create": "Created process",
  "process.update": "Updated process",
  "process.phase_change": "Changed process phase",
  "process.delete": "Deleted process",
  "category.create": "Created category",
  "category.update": "Updated category",
  "category.delete": "Deleted category",
  "category.reorder": "Reordered categories",
  "meeting.create": "Created meeting",
  "meeting.update": "Updated meeting",
  "meeting.publish": "Published meeting",
  "meeting.unpublish": "Unpublished meeting",
  "meeting.close": "Closed meeting",
  "meeting.check_in": "Checked in attendee",
  "meeting.check_in_undo": "Undid attendee check-in",
  "proposal.valuator_assign": "Assigned valuator",
  "proposal.valuator_unassign": "Removed valuator",
  "proposal.note_add": "Added evaluation note",
  "proposal.draft_answer_save": "Saved draft answer",
  "proposal.set_evaluating": "Started evaluating proposal",
  "proposal.answer_publish": "Published answer",
  "proposal.official_create": "Created official proposal",
  "moderation.hide": "Hid content",
  "moderation.auto_hide": "Hid content automatically",
  "moderation.unhide": "Restored content",
  "moderation.dismiss": "Dismissed reports",
  "user.block": "Blocked member",
  "user.unblock": "Unblocked member",
  "implementation.update_post": "Posted implementation update",
  "implementation.update_edit": "Edited implementation update",
  "implementation.update_delete": "Deleted implementation update",
  "ratification.open": "Opened member vote",
  "ratification.close": "Closed member vote",
  "ratification.cancel": "Cancelled member vote",
};

function isPhase(value: string): value is GovernancePhase {
  return (GOVERNANCE_PHASES as readonly string[]).includes(value);
}

function phaseText(value: string): string {
  return isPhase(value) ? phaseLabel(value) : value;
}

function actorText(
  entry: { action: string; actorId: string | null },
  actorName: string | null,
): string {
  if (entry.actorId === null) {
    return entry.action === "moderation.auto_hide"
      ? "Automatic (report threshold)"
      : "System";
  }
  return actorName?.trim() ? actorName : "Former member";
}

function str(data: Record<string, unknown>, key: string): string | null {
  const v = data[key];
  return typeof v === "string" && v.trim() ? v : null;
}

function num(data: Record<string, unknown>, key: string): number | null {
  const v = data[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Human labels for GovernanceProcess columns named in process.update logs. */
export const PROCESS_FIELD_LABELS: Record<string, string> = {
  title: "title",
  slug: "slug",
  subtitle: "subtitle",
  description: "description",
  referencePrefix: "reference prefix",
  proposalBodyMaxChars: "maximum proposal length",
  proposalLimitPerUser: "proposal limit per user",
  editWindowMinutes: "edit window",
  supportLimitPerUser: "support limit per user",
  supportThreshold: "support threshold",
  canAccumulateBeyondThreshold: "accumulate beyond threshold",
  hideSupportCountsDuringSupporting: "hide support counts while supporting",
  endorsementsEnabled: "endorsements",
  commentsEnabled: "comments",
  amendmentsEnabled: "amendments",
  officialProposalsEnabled: "official proposals",
  amendmentsVisibility: "amendments visibility",
  answersWithCosts: "answers with costs",
  ratificationEnabled: "member votes",
  ratificationPassRule: "member vote pass rule",
  ratificationQuorumPercent: "member vote quorum",
  collectingStartsAt: "collecting start date",
  collectingEndsAt: "collecting end date",
  supportingStartsAt: "supporting start date",
  supportingEndsAt: "supporting end date",
  evaluatingStartsAt: "evaluating start date",
  evaluatingEndsAt: "evaluating end date",
};

function fieldLabel(name: string): string {
  return Object.hasOwn(PROCESS_FIELD_LABELS, name)
    ? PROCESS_FIELD_LABELS[name]!
    : name;
}

function quoted(value: string | null, fallback: string): string {
  return value ? `"${value}"` : fallback;
}

export function describeAction(
  entry: { action: string; actorId: string | null; data: unknown },
  actorName: string | null,
): string {
  const actor = actorText(entry, actorName);
  if (!isGovernanceAction(entry.action)) {
    return `${actor} performed ${entry.action}.`;
  }
  const d: Record<string, unknown> =
    entry.data && typeof entry.data === "object" && !Array.isArray(entry.data)
      ? (entry.data as Record<string, unknown>)
      : {};

  const process = quoted(str(d, "processTitle"), "a process");
  const meeting = quoted(str(d, "meetingTitle"), "a meeting");
  const proposalTitle = str(d, "proposalTitle");
  const reference = str(d, "reference");
  const proposal = proposalTitle
    ? `"${proposalTitle}"${reference ? ` (${reference})` : ""}`
    : (reference ?? "a proposal");

  switch (entry.action) {
    case "process.create":
      return `${actor} created ${process}.`;
    case "process.update": {
      const changes = Array.isArray(d.changes)
        ? d.changes.filter((c): c is string => typeof c === "string")
        : [];
      return changes.length > 0
        ? `${actor} updated ${process} (${changes.map(fieldLabel).join(", ")}).`
        : `${actor} updated ${process}.`;
    }
    case "process.phase_change": {
      const from = str(d, "from");
      const to = str(d, "to");
      if (from && to) {
        return `${actor} moved ${process} from ${phaseText(from)} to ${phaseText(to)}.`;
      }
      return `${actor} changed the phase of ${process}.`;
    }
    case "process.delete":
      return `${actor} deleted ${process}.`;
    case "category.create":
    case "category.update":
    case "category.delete": {
      const verb = entry.action.split(".")[1] + "d";
      const name = quoted(str(d, "categoryName"), "a category");
      const inProcess = str(d, "processTitle");
      return `${actor} ${verb} category ${name}${inProcess ? ` in "${inProcess}"` : ""}.`;
    }
    case "category.reorder": {
      const count = num(d, "count");
      return count !== null
        ? `${actor} reordered ${count} ${count === 1 ? "category" : "categories"} in ${process}.`
        : `${actor} reordered categories in ${process}.`;
    }
    case "meeting.create":
      return `${actor} created meeting ${meeting}.`;
    case "meeting.update":
      return `${actor} updated meeting ${meeting}.`;
    case "meeting.publish":
      return `${actor} published meeting ${meeting}.`;
    case "meeting.unpublish":
      return `${actor} unpublished meeting ${meeting}.`;
    case "meeting.close":
      return `${actor} closed meeting ${meeting}.`;
    case "meeting.check_in":
    case "meeting.check_in_undo": {
      const attendee = str(d, "attendeeName") ?? "an attendee";
      return entry.action === "meeting.check_in"
        ? `${actor} checked in ${attendee} at ${meeting}.`
        : `${actor} undid the check-in of ${attendee} at ${meeting}.`;
    }
    case "proposal.valuator_assign":
      return `${actor} assigned ${str(d, "valuatorName") ?? "a valuator"} to ${proposal}.`;
    case "proposal.valuator_unassign":
      return `${actor} removed ${str(d, "valuatorName") ?? "a valuator"} from ${proposal}.`;
    case "proposal.note_add":
      return `${actor} added an evaluation note to ${proposal}.`;
    case "proposal.draft_answer_save":
      return `${actor} saved a draft answer for ${proposal}.`;
    case "proposal.set_evaluating":
      return `${actor} started evaluating ${proposal}.`;
    case "proposal.answer_publish": {
      const to = str(d, "to");
      return to
        ? `${actor} published the answer for ${proposal} (${to}).`
        : `${actor} published the answer for ${proposal}.`;
    }
    case "proposal.official_create":
      return `${actor} created official proposal ${proposal}.`;
    case "moderation.hide":
    case "moderation.auto_hide":
    case "moderation.unhide":
    case "moderation.dismiss": {
      const kind = str(d, "contentKind") ?? "content";
      const excerpt = str(d, "excerpt");
      const target = excerpt ? `${kind} "${excerpt}"` : kind;
      switch (entry.action) {
        case "moderation.hide":
          return `${actor} hid ${target}.`;
        case "moderation.auto_hide":
          return `${actor} hid ${target}.`;
        case "moderation.unhide":
          return `${actor} restored ${target}.`;
        default:
          return `${actor} dismissed reports on ${target}.`;
      }
    }
    case "user.block": {
      const name = str(d, "userName") ?? "a member";
      const hidden = num(d, "hiddenCount");
      return hidden !== null
        ? `${actor} blocked ${name} and hid ${hidden} ${hidden === 1 ? "item" : "items"}.`
        : `${actor} blocked ${name}.`;
    }
    case "user.unblock": {
      const name = str(d, "userName") ?? "a member";
      const restored = num(d, "restoredCount");
      return restored !== null
        ? `${actor} unblocked ${name} and restored ${restored} ${restored === 1 ? "item" : "items"}.`
        : `${actor} unblocked ${name}.`;
    }
    case "implementation.update_post":
      return `${actor} posted an implementation update on ${proposal}.`;
    case "implementation.update_edit":
      return `${actor} edited an implementation update on ${proposal}.`;
    case "implementation.update_delete":
      return `${actor} deleted an implementation update on ${proposal}.`;
    case "ratification.open":
      return `${actor} opened a member vote on ${proposal}.`;
    case "ratification.close": {
      const outcome = str(d, "outcome");
      const result =
        outcome === "PASSED"
          ? "ratified"
          : outcome === "FAILED_QUORUM" || outcome === "FAILED_VOTE"
            ? "not ratified"
            : null;
      return result
        ? `${actor} closed the member vote on ${proposal} (${result}).`
        : `${actor} closed the member vote on ${proposal}.`;
    }
    case "ratification.cancel": {
      const reason = str(d, "reason");
      return reason
        ? `${actor} cancelled the member vote on ${proposal} (reason: "${reason}").`
        : `${actor} cancelled the member vote on ${proposal}.`;
    }
  }
}

export function excerptForLog(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > max * 0.5 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

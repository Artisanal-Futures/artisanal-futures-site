/**
 * Governance constants and string-union mirrors of the Prisma enums in
 * `prisma/models/governance.prisma` and `Role` in `prisma/schema.prisma`.
 *
 * Pure: no runtime import of the generated Prisma client or `~/env`, so the
 * rule modules can run under `node --test`. `constants.test.ts` fails if a
 * mirror drifts from the schema.
 */

export const HIDE_THRESHOLD = 3;
export const MAX_COMMENT_DEPTH = 3;
export const COMMENT_MAX_CHARS = 1000;
export const TITLE_MIN = 15;
export const TITLE_MAX = 150;
export const BODY_MIN = 15;
export const PAGE_SIZE = 15;
export const GOVERNANCE_TIME_ZONE = "America/Detroit";
export const GOVERNANCE_FORUM_COMMUNITY = "governance";
export const REFERENCE_ORG_PREFIX = "AF";

export const GOVERNANCE_ROLES = [
  "USER",
  "ADMIN",
  "ARTISAN",
  "DRIVER",
  "GUEST",
  "MANAGER",
] as const;
export type GovernanceRole = (typeof GOVERNANCE_ROLES)[number];

export const GOVERNANCE_PHASES = [
  "DRAFT",
  "COLLECTING",
  "SUPPORTING",
  "EVALUATING",
  "CLOSED",
] as const;
export type GovernancePhase = (typeof GOVERNANCE_PHASES)[number];

export const PROPOSAL_STATES = [
  "NOT_ANSWERED",
  "EVALUATING",
  "ACCEPTED",
  "REJECTED",
] as const;
export type ProposalState = (typeof PROPOSAL_STATES)[number];

export const AMENDMENT_STATES = [
  "DRAFT",
  "EVALUATING",
  "ACCEPTED",
  "REJECTED",
  "WITHDRAWN",
] as const;
export type AmendmentState = (typeof AMENDMENT_STATES)[number];

export const AMENDMENTS_VISIBILITIES = ["ALL", "PARTICIPANTS"] as const;
export type AmendmentsVisibility = (typeof AMENDMENTS_VISIBILITIES)[number];

export const COMMENT_ALIGNMENTS = ["NEUTRAL", "IN_FAVOR", "AGAINST"] as const;
export type CommentAlignment = (typeof COMMENT_ALIGNMENTS)[number];

export const MEETING_TYPES = ["IN_PERSON", "ONLINE", "HYBRID"] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

export const REPORT_REASONS = ["SPAM", "OFFENSIVE", "DOES_NOT_BELONG"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const EMAIL_STATUSES = [
  "PENDING",
  "SENDING",
  "SENT",
  "FAILED",
  "SKIPPED",
] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const NOTIFICATION_KINDS = [
  "PROPOSAL_PUBLISHED_IN_PROCESS",
  "PROPOSAL_STATE_CHANGED",
  "PROPOSAL_ENDORSED",
  "COMMENT_CREATED",
  "COMMENT_REPLY",
  "AMENDMENT_CREATED",
  "AMENDMENT_ACCEPTED",
  "AMENDMENT_REJECTED",
  "MEETING_REGISTRATION_CONFIRMED",
  "MEETING_REMINDER",
  "MEETING_CLOSED",
  "PROCESS_PHASE_CHANGED",
  "CONTENT_HIDDEN",
  "VALUATOR_ASSIGNED",
  "COMMENT_MENTION",
  "IMPLEMENTATION_UPDATED",
  "RATIFICATION_OPENED",
  "RATIFICATION_CLOSED",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

import type { MeetingType } from "./constants";

export type MeetingTiming = "upcoming" | "ongoing" | "past";

export type RegistrationAvailability = "open" | "full" | "closed" | "disabled";

export const REMINDER_LEAD_HOURS = 24;

export function meetingTiming(
  meeting: { startsAt: Date; endsAt: Date },
  now: Date,
): MeetingTiming {
  if (now.getTime() < meeting.startsAt.getTime()) return "upcoming";
  if (now.getTime() <= meeting.endsAt.getTime()) return "ongoing";
  return "past";
}

export function registrationAvailability(
  meeting: {
    registrationsEnabled: boolean;
    capacity: number | null;
    startsAt: Date;
  },
  registrationsCount: number,
  now: Date,
): RegistrationAvailability {
  if (!meeting.registrationsEnabled) return "disabled";
  if (now.getTime() >= meeting.startsAt.getTime()) return "closed";
  if (meeting.capacity !== null && registrationsCount >= meeting.capacity) {
    return "full";
  }
  return "open";
}

/** Places left, or null when the meeting has no capacity limit. */
export function remainingPlaces(
  capacity: number | null,
  registrationsCount: number,
): number | null {
  if (capacity === null) return null;
  return Math.max(0, capacity - registrationsCount);
}

export function hasOnlineComponent(type: MeetingType): boolean {
  return type === "ONLINE" || type === "HYBRID";
}

export function hasInPersonComponent(type: MeetingType): boolean {
  return type === "IN_PERSON" || type === "HYBRID";
}

/**
 * The join link is never public. With registration on, only registered
 * people get it; otherwise any signed-in participant does. Staff always can.
 */
export function canSeeOnlineUrl(
  viewer: { canParticipate: boolean; isStaff: boolean } | null,
  meeting: { type: MeetingType; registrationsEnabled: boolean },
  registered: boolean,
): boolean {
  if (!hasOnlineComponent(meeting.type)) return false;
  if (!viewer) return false;
  if (viewer.isStaff) return true;
  if (!viewer.canParticipate) return false;
  return meeting.registrationsEnabled ? registered : true;
}

export function isDueForReminder(
  startsAt: Date,
  reminderSentAt: Date | null,
  now: Date,
  leadHours = REMINDER_LEAD_HOURS,
): boolean {
  if (reminderSentAt) return false;
  const msUntilStart = startsAt.getTime() - now.getTime();
  return msUntilStart > 0 && msUntilStart <= leadHours * 60 * 60 * 1000;
}

const TYPE_LABELS: Record<MeetingType, string> = {
  IN_PERSON: "In person",
  ONLINE: "Online",
  HYBRID: "In person and online",
};

export function meetingTypeLabel(type: MeetingType): string {
  return TYPE_LABELS[type];
}

const REGISTRATION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REGISTRATION_CODE_LENGTH = 8;

/**
 * Maps random bytes onto an unambiguous alphabet (no 0/O, 1/I). The caller
 * supplies the bytes so this stays pure and testable.
 */
export function registrationCodeFromBytes(bytes: Uint8Array): string {
  let code = "";
  for (const byte of bytes) {
    code +=
      REGISTRATION_CODE_ALPHABET[byte % REGISTRATION_CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Cleans a code typed at the door: uppercases and drops spaces, dashes and
 * any other separator. 0, O, 1 and I are not in the alphabet, so they are kept
 * as typed and fail the shape check rather than guessing a character.
 */
export function normalizeRegistrationCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isRegistrationCodeShape(code: string): boolean {
  if (code.length !== REGISTRATION_CODE_LENGTH) return false;
  for (const char of code) {
    if (!REGISTRATION_CODE_ALPHABET.includes(char)) return false;
  }
  return true;
}

export const CHECK_IN_OPENS_HOURS_BEFORE = 2;
export const CHECK_IN_CLOSES_HOURS_AFTER = 6;

/** Check-in runs from 2 hours before the start to 6 hours after the end, and stops once the meeting is closed. */
export function checkInOpen(
  meeting: { startsAt: Date; endsAt: Date; closedAt: Date | null },
  now: Date,
): boolean {
  if (meeting.closedAt) return false;
  const opensAt =
    meeting.startsAt.getTime() - CHECK_IN_OPENS_HOURS_BEFORE * 60 * 60 * 1000;
  const closesAt =
    meeting.endsAt.getTime() + CHECK_IN_CLOSES_HOURS_AFTER * 60 * 60 * 1000;
  return now.getTime() >= opensAt && now.getTime() <= closesAt;
}

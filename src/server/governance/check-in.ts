import type { PrismaClient } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import {
  checkInOpen,
  isRegistrationCodeShape,
  normalizeRegistrationCode,
} from "~/lib/governance/meetings";

import { logGovernanceAction } from "./activity-log";

type Actor = { id: string; role: string };

export type CheckInResult =
  | { status: "checked_in"; name: string; checkedInAt: Date }
  | { status: "already"; name: string; checkedInAt: Date }
  | { status: "not_found" }
  | { status: "not_open"; when: "before" | "after" | "closed" };

export type UndoResult =
  | { status: "undone"; name: string }
  | { status: "not_checked_in" }
  | { status: "not_found" };

const registrationSelect = {
  id: true,
  checkedInAt: true,
  user: { select: { name: true, username: true } },
} as const;

type RegistrationRow = {
  id: string;
  checkedInAt: Date | null;
  user: { name: string | null; username: string | null };
};

export function registrantName(row: RegistrationRow): string {
  return row.user.name ?? row.user.username ?? "Member";
}

async function loadMeeting(db: PrismaClient, meetingId: string) {
  const meeting = await db.governanceMeeting.findUnique({
    where: { id: meetingId },
    select: {
      id: true,
      title: true,
      processId: true,
      startsAt: true,
      endsAt: true,
      closedAt: true,
    },
  });
  if (!meeting) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found." });
  }
  return meeting;
}

type Meeting = Awaited<ReturnType<typeof loadMeeting>>;

function notOpen(meeting: Meeting, now: Date): CheckInResult | null {
  if (checkInOpen(meeting, now)) return null;
  if (meeting.closedAt) return { status: "not_open", when: "closed" };
  return {
    status: "not_open",
    when: now.getTime() < meeting.startsAt.getTime() ? "before" : "after",
  };
}

async function markCheckedIn(
  db: PrismaClient,
  meeting: Meeting,
  actor: Actor,
  where: { id: string } | { code: string },
): Promise<CheckInResult> {
  const now = new Date();
  return db.$transaction(async (tx) => {
    const { count } = await tx.governanceMeetingRegistration.updateMany({
      where: { meetingId: meeting.id, ...where, checkedInAt: null },
      data: { checkedInAt: now, checkedInById: actor.id },
    });
    const row = await tx.governanceMeetingRegistration.findFirst({
      where: { meetingId: meeting.id, ...where },
      select: registrationSelect,
    });
    if (!row) return { status: "not_found" };
    const name = registrantName(row);
    if (count === 0) {
      return {
        status: "already",
        name,
        checkedInAt: row.checkedInAt ?? now,
      };
    }
    await logGovernanceAction(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "meeting.check_in",
      target: { type: "meeting", id: meeting.id },
      processId: meeting.processId,
      data: { meetingTitle: meeting.title, attendeeName: name },
    });
    return { status: "checked_in", name, checkedInAt: now };
  });
}

export async function checkInByCode(
  db: PrismaClient,
  input: { meetingId: string; code: string; actor: Actor },
): Promise<CheckInResult> {
  const meeting = await loadMeeting(db, input.meetingId);
  const closed = notOpen(meeting, new Date());
  if (closed) return closed;
  const code = normalizeRegistrationCode(input.code);
  if (!isRegistrationCodeShape(code)) return { status: "not_found" };
  return markCheckedIn(db, meeting, input.actor, { code });
}

export async function checkInById(
  db: PrismaClient,
  input: { meetingId: string; registrationId: string; actor: Actor },
): Promise<CheckInResult> {
  const meeting = await loadMeeting(db, input.meetingId);
  const closed = notOpen(meeting, new Date());
  if (closed) return closed;
  return markCheckedIn(db, meeting, input.actor, { id: input.registrationId });
}

export async function undoCheckIn(
  db: PrismaClient,
  input: { meetingId: string; registrationId: string; actor: Actor },
): Promise<UndoResult> {
  const meeting = await loadMeeting(db, input.meetingId);
  return db.$transaction(async (tx) => {
    const row = await tx.governanceMeetingRegistration.findFirst({
      where: { id: input.registrationId, meetingId: meeting.id },
      select: registrationSelect,
    });
    if (!row) return { status: "not_found" };
    const { count } = await tx.governanceMeetingRegistration.updateMany({
      where: {
        id: row.id,
        meetingId: meeting.id,
        checkedInAt: { not: null },
      },
      data: { checkedInAt: null, checkedInById: null },
    });
    if (count === 0) return { status: "not_checked_in" };
    const name = registrantName(row);
    await logGovernanceAction(tx, {
      actorId: input.actor.id,
      actorRole: input.actor.role,
      action: "meeting.check_in_undo",
      target: { type: "meeting", id: meeting.id },
      processId: meeting.processId,
      data: { meetingTitle: meeting.title, attendeeName: name },
    });
    return { status: "undone", name };
  });
}

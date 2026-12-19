import type { Prisma } from "generated/prisma";

import type { GovernanceDb } from "./types";
import type { NotificationKind } from "~/lib/governance/constants";
import type { NotificationDataMap } from "~/lib/governance/notifications/copy";
import { shouldEmail } from "~/lib/governance/notifications/email-policy";
import { resolveRecipients } from "~/lib/governance/notifications/recipients";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";

import { deliverEmails } from "./email-delivery";
import type { FollowTarget } from "./follows";

export type NotificationLinks = {
  processId?: string | null;
  proposalId?: string | null;
  meetingId?: string | null;
};

export type NotifyInput<K extends NotificationKind> = {
  kind: K;
  actorId?: string | null;
  recipients: ReadonlyArray<string | null | undefined>;
  data: NotificationDataMap[K];
  url: string;
  links?: NotificationLinks;
};

/**
 * Writes one in-app notification per recipient and queues the email copy
 * (PENDING) for people whose settings allow it. Returns the ids to email;
 * pass them to `sendQueuedEmails` once the surrounding transaction commits.
 */
export async function notify<K extends NotificationKind>(
  db: GovernanceDb,
  input: NotifyInput<K>,
): Promise<string[]> {
  const userIds = resolveRecipients(input.recipients, input.actorId);
  if (userIds.length === 0) return [];

  const [users, actor] = await Promise.all([
    db.user.findMany({
      where: {
        id: { in: userIds },
        OR: [{ email: null }, { email: { not: DELETED_USER_EMAIL } }],
      },
      select: {
        id: true,
        email: true,
        governanceNotificationSettings: {
          select: { emailEnabled: true, emailComments: true },
        },
      },
    }),
    input.actorId
      ? db.user.findUnique({
          where: { id: input.actorId },
          select: { name: true, username: true },
        })
      : null,
  ]);
  if (users.length === 0) return [];

  const actorName = actor?.name?.trim() ?? actor?.username ?? null;
  const data = {
    ...input.data,
    actorName,
  } as unknown as Prisma.InputJsonValue;

  const rows = await db.governanceNotification.createManyAndReturn({
    data: users.map((user) => ({
      userId: user.id,
      kind: input.kind,
      actorId: input.actorId ?? null,
      data,
      url: input.url,
      processId: input.links?.processId ?? null,
      proposalId: input.links?.proposalId ?? null,
      meetingId: input.links?.meetingId ?? null,
      emailStatus:
        user.email && shouldEmail(input.kind, user.governanceNotificationSettings)
          ? ("PENDING" as const)
          : ("SKIPPED" as const),
    })),
    select: { id: true, emailStatus: true },
  });

  return rows.filter((row) => row.emailStatus === "PENDING").map((row) => row.id);
}

/** User ids following a process, proposal or meeting. */
export async function followerIds(
  db: GovernanceDb,
  target: FollowTarget,
): Promise<string[]> {
  const rows = await db.governanceFollow.findMany({
    where: target,
    select: { userId: true },
  });
  return rows.map((row) => row.userId);
}

/** User ids of every governance admin. */
export async function adminIds(db: GovernanceDb): Promise<string[]> {
  const rows = await db.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

/**
 * Starts email delivery without holding up the request. Call after the
 * transaction that wrote the notifications has committed; failures stay
 * queued for the cron sweep.
 */
export function sendQueuedEmails(ids: readonly string[]): void {
  if (ids.length === 0) return;
  void deliverEmails([...ids]).catch((error: unknown) => {
    console.error("[governance/notify] Email delivery failed:", error);
  });
}

import type { GovernanceDb } from "./types";

export type FollowTarget =
  | { processId: string }
  | { proposalId: string }
  | { meetingId: string };

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}

export async function isFollowing(
  db: GovernanceDb,
  userId: string,
  target: FollowTarget,
): Promise<boolean> {
  const row = await db.governanceFollow.findFirst({
    where: { userId, ...target },
    select: { id: true },
  });
  return !!row;
}

export async function follow(
  db: GovernanceDb,
  userId: string,
  target: FollowTarget,
): Promise<void> {
  if (await isFollowing(db, userId, target)) return;
  try {
    await db.governanceFollow.create({ data: { userId, ...target } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}

export async function unfollow(
  db: GovernanceDb,
  userId: string,
  target: FollowTarget,
): Promise<void> {
  await db.governanceFollow.deleteMany({ where: { userId, ...target } });
}

/** Follow on the user's behalf after they author, comment or register. */
export const autoFollow = follow;

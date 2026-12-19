import type { Prisma, PrismaClient } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { GovernanceRole } from "~/lib/governance/constants";
import { denyMessage } from "~/lib/governance/abilities";
import { canBlockUser, canUnblockUser } from "~/lib/governance/blocking";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";

import { logGovernanceAction } from "./activity-log";
import { setCommentHidden } from "./comment-target";
import { isUniqueViolation } from "./transactions";

type Tx = Prisma.TransactionClient;

export type BlockActor = { id: string; role: string | null | undefined };

export async function isGovernanceBlocked(
  db: GovernanceDb,
  userId: string,
): Promise<boolean> {
  const row = await db.governanceUserBlock.findUnique({
    where: { userId },
    select: { userId: true },
  });
  return row !== null;
}

/**
 * Content moderation has not hidden on its own. Unblocking restores only
 * these rows, so a moderation hide always survives a block and unblock
 * (see `shouldBeHidden` in ~/lib/governance/blocking).
 */
const notModerationHidden = {
  OR: [{ moderation: null }, { moderation: { hiddenAt: null } }],
};

const commentTargetSelect = {
  id: true,
  proposalId: true,
  meetingId: true,
} as const;

/** Hides every visible published proposal and live comment by the user. */
export async function hideBlockedUserContent(
  tx: Tx,
  userId: string,
  now: Date,
): Promise<{ proposals: number; comments: number }> {
  // Proposal visibility is not denormalized anywhere else: process counts
  // are computed at query time with `hiddenAt: null`.
  const proposals = await tx.governanceProposal.updateMany({
    where: { authorId: userId, publishedAt: { not: null }, hiddenAt: null },
    data: { hiddenAt: now },
  });

  const comments = await tx.governanceComment.findMany({
    where: { authorId: userId, hiddenAt: null, deletedAt: null },
    select: commentTargetSelect,
  });
  let hiddenComments = 0;
  for (const comment of comments) {
    if (await setCommentHidden(tx, comment, now)) hiddenComments++;
  }

  return { proposals: proposals.count, comments: hiddenComments };
}

/** Restores the user's hidden content, except what moderation hid. */
export async function restoreBlockedUserContent(
  tx: Tx,
  userId: string,
): Promise<{ proposals: number; comments: number }> {
  const proposals = await tx.governanceProposal.updateMany({
    where: {
      authorId: userId,
      publishedAt: { not: null },
      hiddenAt: { not: null },
      ...notModerationHidden,
    },
    data: { hiddenAt: null },
  });

  const comments = await tx.governanceComment.findMany({
    where: {
      authorId: userId,
      hiddenAt: { not: null },
      ...notModerationHidden,
    },
    select: commentTargetSelect,
  });
  let restoredComments = 0;
  for (const comment of comments) {
    if (await setCommentHidden(tx, comment, null)) restoredComments++;
  }

  return { proposals: proposals.count, comments: restoredComments };
}

async function loadBlockTarget(db: GovernanceDb, userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      governanceBlock: { select: { userId: true } },
    },
  });
  if (!user) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  }
  return user;
}

function assertAbility(ability: ReturnType<typeof canBlockUser>): void {
  if (!ability.ok) {
    throw new TRPCError({
      code: ability.reason === "not_staff" ? "FORBIDDEN" : "BAD_REQUEST",
      message: denyMessage(ability.reason),
    });
  }
}

const alreadyBlocked = () =>
  new TRPCError({ code: "CONFLICT", message: denyMessage("already_blocked") });

export async function blockUser(
  db: PrismaClient,
  input: { userId: string; actor: BlockActor; reason?: string | null },
): Promise<{ hiddenProposals: number; hiddenComments: number }> {
  const target = await loadBlockTarget(db, input.userId);
  if (target.email?.toLowerCase() === DELETED_USER_EMAIL) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "The Deleted User placeholder account can't be blocked.",
    });
  }
  assertAbility(
    canBlockUser(input.actor, {
      id: target.id,
      role: target.role as GovernanceRole,
      blocked: target.governanceBlock !== null,
    }),
  );

  const reason = input.reason?.trim() ? input.reason.trim() : null;
  try {
    return await db.$transaction(
      async (tx) => {
        const now = new Date();
        await tx.governanceUserBlock.create({
          data: { userId: target.id, blockedById: input.actor.id, reason },
        });
        const hidden = await hideBlockedUserContent(tx, target.id, now);
        await logGovernanceAction(tx, {
          actorId: input.actor.id,
          actorRole: input.actor.role ?? null,
          action: "user.block",
          target: { type: "user", id: target.id },
          data: {
            userName: target.name ?? target.username ?? null,
            reason,
            hiddenCount: hidden.proposals + hidden.comments,
          },
        });
        return {
          hiddenProposals: hidden.proposals,
          hiddenComments: hidden.comments,
        };
      },
      { timeout: 30_000 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw alreadyBlocked();
    throw error;
  }
}

export async function unblockUser(
  db: PrismaClient,
  input: { userId: string; actor: BlockActor },
): Promise<{ restoredProposals: number; restoredComments: number }> {
  const target = await loadBlockTarget(db, input.userId);
  assertAbility(
    canUnblockUser(input.actor, {
      id: target.id,
      role: target.role as GovernanceRole,
      blocked: target.governanceBlock !== null,
    }),
  );

  return db.$transaction(
    async (tx) => {
      // deleteMany so a concurrent unblock reports "not blocked" instead of P2025.
      const { count } = await tx.governanceUserBlock.deleteMany({
        where: { userId: target.id },
      });
      if (count === 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: denyMessage("not_blocked"),
        });
      }
      const restored = await restoreBlockedUserContent(tx, target.id);
      await logGovernanceAction(tx, {
        actorId: input.actor.id,
        actorRole: input.actor.role ?? null,
        action: "user.unblock",
        target: { type: "user", id: target.id },
        data: {
          userName: target.name ?? target.username ?? null,
          restoredCount: restored.proposals + restored.comments,
        },
      });
      return {
        restoredProposals: restored.proposals,
        restoredComments: restored.comments,
      };
    },
    { timeout: 30_000 },
  );
}

/**
 * Cron sweep: hides published proposals and live comments that blocked
 * users still have visible, e.g. content committed while the block
 * transaction ran. Idempotent; cheap when there is nothing to do.
 */
export async function reconcileBlockedContent(
  db: PrismaClient,
): Promise<{ proposals: number; comments: number }> {
  const blockedAuthor = { author: { governanceBlock: { isNot: null } } };
  const now = new Date();

  const proposals = await db.governanceProposal.updateMany({
    where: { publishedAt: { not: null }, hiddenAt: null, ...blockedAuthor },
    data: { hiddenAt: now },
  });

  const comments = await db.governanceComment.findMany({
    where: { hiddenAt: null, deletedAt: null, ...blockedAuthor },
    select: commentTargetSelect,
  });
  let hiddenComments = 0;
  for (const comment of comments) {
    const changed = await db.$transaction((tx) =>
      setCommentHidden(tx, comment, now),
    );
    if (changed) hiddenComments++;
  }

  return { proposals: proposals.count, comments: hiddenComments };
}

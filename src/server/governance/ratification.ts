import type { Prisma, PrismaClient } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { Viewer } from "~/lib/governance/abilities";
import type {
  BallotChoice,
  OpenDenyReason,
  RatificationOutcome,
  RatificationStatus,
} from "~/lib/governance/ratification";
import {
  canOpenRatification,
  countsByChoice,
  isOverdue,
  latestClosedRatification,
  OPEN_DENY_COPY,
  tallyOutcome,
  validateClosesAt,
  VOTE_DENY_COPY,
} from "~/lib/governance/ratification";
import { formatReference } from "~/lib/governance/reference";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";

import { logGovernanceAction } from "./activity-log";
import { DEV_MIN_WINDOW_MS, devVoterIds } from "./dev-voters";
import { followerIds, notify, sendQueuedEmails } from "./notify";
import { ensureBaselineVersion } from "./proposal-text";
import { withSerializableRetry } from "./transactions";

/*
 * Member votes (ratification) on accepted proposals.
 *
 * Ballot secrecy: a ballot row has no voter id and no timestamp. The only
 * place a member's id and their choice are in scope together is the body of
 * `castBallot`, and nothing there logs, notifies, returns or rethrows
 * anything that carries the choice.
 */

/** Notification fan-out is written in chunks to keep `IN (...)` lists small. */
const NOTIFY_CHUNK = 500;
/** Closing writes one notification per voter, so it gets more than the 5s default. */
const CLOSE_TX_TIMEOUT_MS = 60_000;
/** Overdue votes closed per cron run or admin list load. */
const CLOSE_BATCH = 25;

type Actor = { id: string; role: string };

const proposalForVoteSelect = {
  id: true,
  title: true,
  body: true,
  categoryId: true,
  number: true,
  version: true,
  authorId: true,
  processId: true,
  state: true,
  answerPublishedAt: true,
  publishedAt: true,
  withdrawnAt: true,
  hiddenAt: true,
  isEmendation: true,
  process: {
    select: {
      referencePrefix: true,
      ratificationEnabled: true,
      ratificationPassRule: true,
      ratificationQuorumPercent: true,
    },
  },
} satisfies Prisma.GovernanceProposalSelect;

function referenceOf(proposal: {
  number: number | null;
  process: { referencePrefix: string };
}): string | null {
  return proposal.number == null
    ? null
    : formatReference(proposal.process.referencePrefix, proposal.number);
}

/**
 * The vote that decides what staff may do next: an OPEN one if any, else
 * the newest CLOSED one (so a cancelled re-run never hides a PASSED result),
 * else the newest.
 */
export function governingRatification<
  T extends { status: RatificationStatus; outcome: RatificationOutcome | null },
>(newestFirst: readonly T[]): T | null {
  return (
    newestFirst.find((row) => row.status === "OPEN") ??
    latestClosedRatification(newestFirst) ??
    newestFirst[0] ??
    null
  );
}

function openDenied(reason: OpenDenyReason): TRPCError {
  const code =
    reason === "not_staff"
      ? "FORBIDDEN"
      : reason === "already_open" || reason === "already_passed"
        ? "CONFLICT"
        : "BAD_REQUEST";
  return new TRPCError({ code, message: OPEN_DENY_COPY[reason] });
}

/** Writes one notification per recipient in chunks; returns ids to email. */
async function notifyMany(
  db: GovernanceDb,
  recipients: readonly string[],
  build: (chunk: string[]) => Parameters<typeof notify>[1],
): Promise<string[]> {
  const unique = [...new Set(recipients)];
  const emailIds: string[] = [];
  for (let i = 0; i < unique.length; i += NOTIFY_CHUNK) {
    const chunk = unique.slice(i, i + NOTIFY_CHUNK);
    emailIds.push(...(await notify(db, build(chunk))));
  }
  return emailIds;
}

/* ------------------------------------------------------------------ */
/* Open                                                                */
/* ------------------------------------------------------------------ */

/**
 * Opens a member vote on an accepted proposal and snapshots the voter list
 * (ARTISAN and ADMIN accounts, not the deleted-user sentinel).
 *
 * One OPEN vote per proposal: the transaction is Serializable and starts by
 * locking the proposal row, so two staff opening at once queue on that lock
 * and the second one re-reads (after a serialization retry) and sees the
 * first vote as already open. `publishAnswer` takes the same lock before it
 * moves an answer away from ACCEPTED.
 */
export async function openRatification(
  db: PrismaClient,
  input: {
    proposalId: string;
    closesAt: Date;
    actor: Actor;
    viewer: Viewer;
    now?: Date;
  },
): Promise<{ ratificationId: string; eligibleCount: number }> {
  const now = input.now ?? new Date();
  const devVoters = devVoterIds();
  const window = validateClosesAt(
    input.closesAt,
    now,
    devVoters ? { minMs: DEV_MIN_WINDOW_MS } : undefined,
  );
  if (!window.ok) {
    throw new TRPCError({ code: "BAD_REQUEST", message: window.message });
  }

  const opened = await withSerializableRetry(db, async (tx) => {
    await lockProposal(tx, input.proposalId);
    const proposal = await tx.governanceProposal.findUnique({
      where: { id: input.proposalId },
      select: proposalForVoteSelect,
    });
    if (!proposal) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Proposal not found.",
      });
    }

    const previous = await tx.governanceRatification.findMany({
      where: { proposalId: proposal.id },
      orderBy: { createdAt: "desc" },
      select: { status: true, outcome: true },
    });
    const ability = canOpenRatification({
      viewer: input.viewer,
      process: proposal.process,
      proposal,
      latest: governingRatification(previous),
    });
    if (!ability.ok) throw openDenied(ability.reason);

    const voters = await tx.user.findMany({
      where: {
        role: { in: ["ARTISAN", "ADMIN"] },
        OR: [{ email: null }, { email: { not: DELETED_USER_EMAIL } }],
        ...(devVoters ? { id: { in: devVoters } } : {}),
      },
      select: { id: true },
    });
    if (voters.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "There are no members on the voter list yet.",
      });
    }

    const proposalVersion = await ensureBaselineVersion(tx, proposal);

    const ratification = await tx.governanceRatification.create({
      data: {
        proposalId: proposal.id,
        processId: proposal.processId,
        proposalVersion,
        status: "OPEN",
        passRule: proposal.process.ratificationPassRule,
        quorumPercent: proposal.process.ratificationQuorumPercent,
        opensAt: now,
        closesAt: input.closesAt,
        openedById: input.actor.id,
        eligibleCount: voters.length,
      },
      select: { id: true },
    });
    await tx.governanceRatificationVoter.createMany({
      data: voters.map((voter) => ({
        ratificationId: ratification.id,
        userId: voter.id,
      })),
    });

    const reference = referenceOf(proposal);
    await logGovernanceAction(tx, {
      actorId: input.actor.id,
      actorRole: input.actor.role,
      action: "ratification.open",
      target: { type: "proposal", id: proposal.id },
      processId: proposal.processId,
      data: {
        proposalTitle: proposal.title,
        reference,
        ratificationId: ratification.id,
        closesAt: input.closesAt.toISOString(),
        eligible: voters.length,
      },
    });

    return {
      ratificationId: ratification.id,
      eligibleCount: voters.length,
      voterIds: voters.map((voter) => voter.id),
      proposal: {
        id: proposal.id,
        title: proposal.title,
        processId: proposal.processId,
        reference,
      },
    };
  });

  // The vote is open either way; a failed fan-out is logged, not surfaced.
  try {
    const emailIds = await notifyMany(db, opened.voterIds, (recipients) => ({
      kind: "RATIFICATION_OPENED",
      actorId: input.actor.id,
      recipients,
      data: {
        proposalTitle: opened.proposal.title,
        reference: opened.proposal.reference ?? "",
        closesAt: input.closesAt.toISOString(),
      },
      url: `/governance/proposals/${opened.proposal.id}`,
      links: {
        processId: opened.proposal.processId,
        proposalId: opened.proposal.id,
      },
    }));
    sendQueuedEmails(emailIds);
  } catch (error) {
    console.error(
      `[governance/ratification] Could not queue vote notifications for ${opened.ratificationId}:`,
      error,
    );
  }

  return {
    ratificationId: opened.ratificationId,
    eligibleCount: opened.eligibleCount,
  };
}

/** Row lock on the proposal; see `openRatification`. */
export async function lockProposal(
  tx: Prisma.TransactionClient,
  proposalId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "GovernanceProposal" WHERE id = ${proposalId} FOR UPDATE`;
}

/* ------------------------------------------------------------------ */
/* Cast                                                                */
/* ------------------------------------------------------------------ */

const BALLOT_FAILED_MESSAGE =
  "Your vote could not be recorded. Please try again.";

/**
 * Records one secret ballot. Blocked members may vote, so eligibility is the
 * voter row only.
 *
 * Races:
 * - The first write bumps `votedCount` on the ratification with a guard on
 *   OPEN and the window. That row lock orders every cast against close and
 *   cancel (which update the same row): a cast that gets the lock first
 *   commits its ballot before the closer counts; one that waits re-checks
 *   and finds the vote closed.
 * - The voter row is claimed with `votedAt: null` in the guard, so a double
 *   submit matches 0 rows the second time and rolls back.
 *
 * Returns nothing about the choice. Errors are rethrown without the
 * underlying cause so no message can carry query arguments.
 */
export async function castBallot(
  db: PrismaClient,
  input: {
    ratificationId: string;
    userId: string;
    choice: BallotChoice;
    now?: Date;
  },
): Promise<{ voted: true }> {
  const now = input.now ?? new Date();
  try {
    // Read Committed on purpose: every cast updates the same ratification
    // row, which under Serializable makes simultaneous voters fail and retry.
    // The guarded updates below are enough: a waiting cast re-checks the
    // WHERE clause against the committed row once the lock frees up.
    await db.$transaction(async (tx) => {
      const counted = await tx.governanceRatification.updateMany({
        where: {
          id: input.ratificationId,
          status: "OPEN",
          closesAt: { gt: now },
        },
        data: { votedCount: { increment: 1 } },
      });
      if (counted.count === 0) {
        const exists = await tx.governanceRatification.findUnique({
          where: { id: input.ratificationId },
          select: { id: true },
        });
        throw exists
          ? new TRPCError({ code: "CONFLICT", message: VOTE_DENY_COPY.closed })
          : new TRPCError({ code: "NOT_FOUND", message: "Vote not found." });
      }

      const claimed = await tx.governanceRatificationVoter.updateMany({
        where: {
          ratificationId: input.ratificationId,
          userId: input.userId,
          votedAt: null,
        },
        data: { votedAt: now },
      });
      if (claimed.count === 0) {
        const voter = await tx.governanceRatificationVoter.findUnique({
          where: {
            ratificationId_userId: {
              ratificationId: input.ratificationId,
              userId: input.userId,
            },
          },
          select: { votedAt: true },
        });
        throw voter
          ? new TRPCError({
              code: "CONFLICT",
              message: VOTE_DENY_COPY.already_voted,
            })
          : new TRPCError({
              code: "FORBIDDEN",
              message: VOTE_DENY_COPY.not_eligible,
            });
      }

      await tx.governanceBallot.create({
        data: { ratificationId: input.ratificationId, choice: input.choice },
        select: { ratificationId: true },
      });
    });
  } catch (error) {
    if (error instanceof TRPCError) {
      throw new TRPCError({ code: error.code, message: error.message });
    }
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "unknown";
    console.error(
      `[governance/ratification] Ballot write failed for ${input.ratificationId} (code ${code}).`,
    );
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: BALLOT_FAILED_MESSAGE,
    });
  }
  return { voted: true };
}

/* ------------------------------------------------------------------ */
/* Close                                                               */
/* ------------------------------------------------------------------ */

/**
 * Closes a vote whose window has ended, counts the ballots and notifies
 * voters, followers and the author. Idempotent and safe to call from the
 * cron, from a page read and from several places at once: the status is
 * claimed with a guarded update, so exactly one caller counts.
 *
 * Read Committed is enough: the claim waits on any cast holding the
 * ratification row, and the ballot count is a later statement, so it sees
 * every ballot whose cast committed before the claim.
 *
 * Notifications are written in the same transaction (so a closed vote never
 * misses its result notice); call `sendQueuedEmails` with the returned ids
 * after it resolves, or leave them to the cron email sweep.
 */
export async function closeRatification(
  db: PrismaClient,
  ratificationId: string,
  options: { now?: Date; actorId?: string | null } = {},
): Promise<{ closed: boolean; emailIds: string[] }> {
  const now = options.now ?? new Date();
  return db.$transaction(
    async (tx) => {
      const claimed = await tx.governanceRatification.updateMany({
        where: { id: ratificationId, status: "OPEN", closesAt: { lte: now } },
        data: {
          status: "CLOSED",
          closedAt: now,
          closedById: options.actorId ?? null,
        },
      });
      if (claimed.count === 0) return { closed: false, emailIds: [] };

      const ratification = await tx.governanceRatification.findUniqueOrThrow({
        where: { id: ratificationId },
        select: {
          id: true,
          eligibleCount: true,
          votedCount: true,
          quorumPercent: true,
          passRule: true,
          proposal: {
            select: {
              id: true,
              title: true,
              number: true,
              authorId: true,
              processId: true,
              hiddenAt: true,
              process: { select: { referencePrefix: true } },
            },
          },
        },
      });

      const grouped = await tx.governanceBallot.groupBy({
        by: ["choice"],
        where: { ratificationId },
        _count: { _all: true },
      });
      const counts = countsByChoice(
        grouped.map((group) => ({
          choice: group.choice,
          count: group._count._all,
        })),
      );
      const result = tallyOutcome({
        eligible: ratification.eligibleCount,
        quorumPercent: ratification.quorumPercent,
        passRule: ratification.passRule,
        ...counts,
      });

      await tx.governanceRatification.update({
        where: { id: ratificationId },
        data: {
          yesCount: counts.yes,
          noCount: counts.no,
          abstainCount: counts.abstain,
          outcome: result.outcome,
        },
      });

      const { proposal } = ratification;
      const reference = referenceOf(proposal);
      await logGovernanceAction(tx, {
        actorId: options.actorId ?? null,
        action: "ratification.close",
        target: { type: "proposal", id: proposal.id },
        processId: proposal.processId,
        data: {
          proposalTitle: proposal.title,
          reference,
          ratificationId,
          outcome: result.outcome,
          tallies: counts,
          eligible: ratification.eligibleCount,
          voted: result.cast,
        },
      });

      // Hidden proposals keep their title out of inboxes.
      if (proposal.hiddenAt) return { closed: true, emailIds: [] };

      const [voterRows, followers] = await Promise.all([
        tx.governanceRatificationVoter.findMany({
          where: { ratificationId },
          select: { userId: true },
        }),
        followerIds(tx, { proposalId: proposal.id }),
      ]);
      const emailIds = await notifyMany(
        tx,
        [
          proposal.authorId,
          ...followers,
          ...voterRows.map((row) => row.userId),
        ],
        (recipients) => ({
          kind: "RATIFICATION_CLOSED",
          actorId: null,
          recipients,
          data: {
            proposalTitle: proposal.title,
            reference: reference ?? "",
            outcome: result.outcome,
            ...counts,
          },
          url: `/governance/proposals/${proposal.id}`,
          links: { processId: proposal.processId, proposalId: proposal.id },
        }),
      );
      return { closed: true, emailIds };
    },
    { timeout: CLOSE_TX_TIMEOUT_MS },
  );
}

/** Closes the vote if it is OPEN and past its window, then sends emails. */
export async function closeIfOverdue(
  db: PrismaClient,
  ratification: { id: string; status: RatificationStatus; closesAt: Date },
  now = new Date(),
): Promise<boolean> {
  if (!isOverdue(ratification, now)) return false;
  const { closed, emailIds } = await closeRatification(db, ratification.id, {
    now,
  });
  sendQueuedEmails(emailIds);
  return closed;
}

/**
 * Cron step: closes OPEN votes whose window has ended. Returns the queued
 * email ids; the cron leaves them to its delivery sweep, other callers pass
 * them to `sendQueuedEmails`. A failure on one vote is logged and does not
 * stop the others.
 */
export async function closeDueRatifications(
  db: PrismaClient,
  now = new Date(),
): Promise<{ closed: number; failed: number; emailIds: string[] }> {
  const due = await db.governanceRatification.findMany({
    where: { status: "OPEN", closesAt: { lte: now } },
    orderBy: { closesAt: "asc" },
    take: CLOSE_BATCH,
    select: { id: true },
  });
  let closed = 0;
  let failed = 0;
  const emailIds: string[] = [];
  for (const { id } of due) {
    try {
      const result = await closeRatification(db, id, { now });
      if (result.closed) closed++;
      emailIds.push(...result.emailIds);
    } catch (error) {
      failed++;
      console.error(
        `[governance/ratification] Could not close vote ${id}:`,
        error,
      );
    }
  }
  return { closed, failed, emailIds };
}

/* ------------------------------------------------------------------ */
/* Cancel                                                              */
/* ------------------------------------------------------------------ */

/**
 * Cancels an OPEN vote that is still inside its window. Ballots already cast
 * stay in the table but are never counted or shown. A vote whose window has
 * ended is closed instead, so its result can't be withdrawn.
 */
export async function cancelRatification(
  db: PrismaClient,
  input: {
    ratificationId: string;
    reason: string;
    actor: Actor;
    now?: Date;
  },
): Promise<void> {
  const now = input.now ?? new Date();
  const cancelled = await db.$transaction(async (tx) => {
    const claimed = await tx.governanceRatification.updateMany({
      where: {
        id: input.ratificationId,
        status: "OPEN",
        closesAt: { gt: now },
      },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledById: input.actor.id,
        cancelReason: input.reason,
      },
    });
    if (claimed.count === 0) return false;

    const ratification = await tx.governanceRatification.findUniqueOrThrow({
      where: { id: input.ratificationId },
      select: {
        proposal: {
          select: {
            id: true,
            title: true,
            number: true,
            processId: true,
            process: { select: { referencePrefix: true } },
          },
        },
      },
    });
    const { proposal } = ratification;
    await logGovernanceAction(tx, {
      actorId: input.actor.id,
      actorRole: input.actor.role,
      action: "ratification.cancel",
      target: { type: "proposal", id: proposal.id },
      processId: proposal.processId,
      data: {
        proposalTitle: proposal.title,
        reference: referenceOf(proposal),
        ratificationId: input.ratificationId,
        reason: input.reason,
      },
    });
    return true;
  });
  if (cancelled) return;

  const current = await db.governanceRatification.findUnique({
    where: { id: input.ratificationId },
    select: { id: true, status: true, closesAt: true },
  });
  if (!current) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Vote not found." });
  }
  if (await closeIfOverdue(db, current, now)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This vote has already ended, so its result is now published.",
    });
  }
  throw new TRPCError({
    code: "CONFLICT",
    message: "This vote is no longer open.",
  });
}

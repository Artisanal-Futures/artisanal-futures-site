import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type {
  RatificationSummary,
  VoteDenyReason,
} from "~/lib/governance/ratification";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import {
  canOpenRatification,
  canVote,
  isOverdue,
  latestClosedRatification,
  OPEN_DENY_COPY,
  ratificationStanding,
  ratificationStatusFor,
  summarizeRatification,
  VOTE_DENY_COPY,
} from "~/lib/governance/ratification";
import { formatReference } from "~/lib/governance/reference";
import { isGovernanceStaff } from "~/lib/governance/roles";
import {
  cancelRatificationSchema,
  castBallotSchema,
  openRatificationSchema,
  ratificationAdminListSchema,
  ratificationForProposalSchema,
} from "~/lib/validators/governance-ratification";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
  staffProcedure,
} from "~/server/api/trpc";
import { DEV_MIN_WINDOW_MS, devVoterIds } from "~/server/governance/dev-voters";
import { sendQueuedEmails } from "~/server/governance/notify";
import { assertProposalVisible } from "~/server/governance/proposal-view";
import {
  cancelRatification,
  castBallot,
  closeDueRatifications,
  closeIfOverdue,
  governingRatification,
  openRatification,
} from "~/server/governance/ratification";
import { toViewer } from "~/server/governance/types";
import { checkRateLimit } from "~/server/lib/rate-limit";

/** Never select ballot rows here: reads only ever see aggregate columns. */
const ratificationSelect = {
  id: true,
  status: true,
  outcome: true,
  proposalVersion: true,
  passRule: true,
  quorumPercent: true,
  opensAt: true,
  closesAt: true,
  closedAt: true,
  cancelledAt: true,
  cancelReason: true,
  eligibleCount: true,
  votedCount: true,
  yesCount: true,
  noCount: true,
  abstainCount: true,
  createdAt: true,
} satisfies Prisma.GovernanceRatificationSelect;

type SerializedVoteAbility =
  | { ok: true; reason: null; message: null }
  | { ok: false; reason: VoteDenyReason | "sign_in"; message: string };

function rateLimitVote(userId: string) {
  if (
    !checkRateLimit(`governance-ratification-vote:${userId}`, {
      limit: 10,
      windowMs: 60_000,
    })
  ) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many tries. Wait a minute and try again.",
    });
  }
}

export const governanceRatificationRouter = createTRPCRouter({
  /**
   * Public, with the usual proposal visibility rules. Closes an overdue vote
   * before reading so the result shows as soon as the window ends.
   */
  forProposal: publicProcedure
    .input(ratificationForProposalSchema)
    .query(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session);
      const isStaff = !!viewer && isGovernanceStaff(viewer.role);
      const now = new Date();

      const proposal = await ctx.db.governanceProposal.findUnique({
        where: { id: input.proposalId },
        select: {
          id: true,
          authorId: true,
          state: true,
          answerPublishedAt: true,
          publishedAt: true,
          withdrawnAt: true,
          hiddenAt: true,
          isEmendation: true,
          process: true,
          emendationOf: {
            select: { amendable: { select: { authorId: true } } },
          },
        },
      });
      if (!proposal) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Proposal not found.",
        });
      }
      assertProposalVisible(viewer, proposal);

      const loadRows = () =>
        ctx.db.governanceRatification.findMany({
          where: { proposalId: proposal.id },
          orderBy: { createdAt: "desc" },
          select: ratificationSelect,
        });
      let rows = await loadRows();
      const newest = rows[0];
      if (newest && isOverdue(newest, now)) {
        await closeIfOverdue(ctx.db, newest, now);
        rows = await loadRows();
      }

      const { process } = proposal;
      const rules = getEffectiveRules(process);
      // Votes follow the answer: hidden while answers are not public.
      if (!rules.answersVisible && !isStaff) rows = [];

      const latestRow = rows[0] ?? null;
      const latest = latestRow ? summarizeRatification(latestRow) : null;
      const history: RatificationSummary[] = rows
        .slice(1)
        .map((row) => summarizeRatification(row));

      let voter: { votedAt: Date | null } | null = null;
      if (viewer && latestRow) {
        voter = await ctx.db.governanceRatificationVoter.findUnique({
          where: {
            ratificationId_userId: {
              ratificationId: latestRow.id,
              userId: viewer.id,
            },
          },
          select: { votedAt: true },
        });
      }

      let canVoteResult: SerializedVoteAbility | null = null;
      if (latestRow) {
        const ability = canVote({ ratification: latestRow, voter, now });
        if (ability.ok) {
          canVoteResult = { ok: true, reason: null, message: null };
        } else if (!viewer && ability.reason === "not_eligible") {
          canVoteResult = {
            ok: false,
            reason: "sign_in",
            message: "Sign in to vote.",
          };
        } else {
          canVoteResult = {
            ok: false,
            reason: ability.reason,
            message: VOTE_DENY_COPY[ability.reason],
          };
        }
      }

      let staff: {
        canOpen:
          | { ok: true; reason: null; message: null }
          | { ok: false; reason: string; message: string };
        canCancel: boolean;
        /** Dev test mode (GOVERNANCE_DEV_VOTER_IDS); always null in production. */
        devTestMode: { voterCount: number; minWindowMs: number } | null;
      } | null = null;
      if (isStaff) {
        const devVoters = devVoterIds();
        const open = canOpenRatification({
          viewer,
          process,
          proposal,
          latest: governingRatification(rows),
        });
        staff = {
          canOpen: open.ok
            ? { ok: true, reason: null, message: null }
            : {
                ok: false,
                reason: open.reason,
                message: OPEN_DENY_COPY[open.reason],
              },
          canCancel:
            !!latestRow &&
            latestRow.status === "OPEN" &&
            !isOverdue(latestRow, now),
          devTestMode: devVoters
            ? { voterCount: devVoters.length, minWindowMs: DEV_MIN_WINDOW_MS }
            : null,
        };
      }

      return {
        process: {
          ratificationEnabled: process.ratificationEnabled,
          passRule: process.ratificationPassRule,
          quorumPercent: process.ratificationQuorumPercent,
        },
        displayStatus: ratificationStatusFor(latestRow),
        /** Result of the newest closed vote; drives the "Not ratified" badge. */
        standing: ratificationStanding(process, latestClosedRatification(rows)),
        latest,
        history,
        viewer: {
          signedIn: !!viewer,
          eligible: voter !== null,
          voted: !!voter?.votedAt,
          canVote: canVoteResult,
        },
        staff,
      };
    }),

  /** Signed in, blocked members included. The voter row decides eligibility. */
  cast: protectedProcedure
    .input(castBallotSchema)
    .mutation(async ({ ctx, input }) => {
      rateLimitVote(ctx.session.user.id);
      await castBallot(ctx.db, {
        ratificationId: input.ratificationId,
        userId: ctx.session.user.id,
        choice: input.choice,
      });
      return {
        voted: true as const,
        message: "Your vote is recorded. Your choice is secret.",
      };
    }),

  open: staffProcedure
    .input(openRatificationSchema)
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      const result = await openRatification(ctx.db, {
        proposalId: input.proposalId,
        closesAt: input.closesAt,
        actor: { id: user.id, role: user.role },
        viewer: toViewer(ctx.session),
      });
      return { ...result, message: "Member vote opened." };
    }),

  cancel: staffProcedure
    .input(cancelRatificationSchema)
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      await cancelRatification(ctx.db, {
        ratificationId: input.ratificationId,
        reason: input.reason,
        actor: { id: user.id, role: user.role },
      });
      return { message: "Member vote cancelled." };
    }),

  /** Staff. Every vote, newest first, for the admin list page. */
  adminList: staffProcedure
    .input(ratificationAdminListSchema)
    .query(async ({ ctx, input }) => {
      const due = await closeDueRatifications(ctx.db);
      sendQueuedEmails(due.emailIds);

      const where: Prisma.GovernanceRatificationWhereInput = {
        ...(input.status && { status: input.status }),
        ...(input.processId && { processId: input.processId }),
      };
      const [total, rows] = await Promise.all([
        ctx.db.governanceRatification.count({ where }),
        ctx.db.governanceRatification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          select: {
            ...ratificationSelect,
            proposal: { select: { id: true, title: true, number: true } },
            process: {
              select: { id: true, title: true, referencePrefix: true },
            },
          },
        }),
      ]);

      return {
        items: rows.map(({ proposal, process, ...row }) => ({
          ...summarizeRatification(row),
          displayStatus: ratificationStatusFor(row),
          proposal: {
            id: proposal.id,
            title: proposal.title,
            reference:
              proposal.number == null
                ? null
                : formatReference(process.referencePrefix, proposal.number),
          },
          process: { id: process.id, title: process.title },
        })),
        total,
        page: input.page,
        pageSize: input.pageSize,
      };
    }),
});

import type { Prisma } from "generated/prisma";
import { TRPCError } from "@trpc/server";

import type { GovernanceRole } from "~/lib/governance/constants";
import type {
  ModerationStatus,
  ModerationTargetKind,
  ReasonCounts,
} from "~/lib/governance/moderation";
import type { PublicUser } from "~/lib/public-user";
import { canReport } from "~/lib/governance/abilities";
import {
  countReasons,
  moderationStatus,
  moderationTargetKind,
} from "~/lib/governance/moderation";
import { excerpt } from "~/lib/governance/plain-text";
import { formatReference } from "~/lib/governance/reference";
import { isGovernanceStaff } from "~/lib/governance/roles";
import { tiptapPlainText } from "~/lib/governance/tiptap-text";
import { publicUserSelect } from "~/lib/public-user";
import {
  moderationIdSchema,
  moderationQueueSchema,
  moderationTargetSchema,
  reportSchema,
} from "~/lib/validators/governance-moderation";
import {
  createTRPCRouter,
  participantProcedure,
  publicProcedure,
  staffProcedure,
} from "~/server/api/trpc";
import {
  alreadyReportedError,
  dismissModeration,
  hasReported,
  hideModeration,
  loadReportTarget,
  reportContent,
  unhideModeration,
} from "~/server/governance/moderation";
import { notifyContentHidden } from "~/server/governance/notification-events";
import { sendQueuedEmails } from "~/server/governance/notify";
import { forbidden, serializeAbility } from "~/server/governance/proposal-view";
import { isUniqueViolation } from "~/server/governance/transactions";
import { toViewer } from "~/server/governance/types";
import { loadViewer } from "~/server/governance/viewer";
import { DELETED_USER_EMAIL } from "~/server/lib/deleted-user";
import { checkRateLimit } from "~/server/lib/rate-limit";

const QUEUE_LIMIT = 100;

const pendingWhere = {
  reportsCount: { gt: 0 },
  hiddenAt: null,
  dismissedAt: null,
};

export type ModerationQueueItem = {
  id: string;
  kind: ModerationTargetKind;
  status: ModerationStatus;
  reportsCount: number;
  reasons: ReasonCounts;
  details: { text: string; createdAt: Date }[];
  lastReportedAt: Date;
  hiddenAt: Date | null;
  autoHidden: boolean;
  title: string;
  context: string;
  excerpt: string;
  author: string | null;
  /** Participant author, for "Block author"; null for meetings. */
  authorId: string | null;
  /** False for staff authors and the deleted-user placeholder. */
  authorBlockable: boolean;
  authorBlocked: boolean;
  publicUrl: string;
  adminUrl: string | null;
};

function authorName(author: PublicUser | null): string | null {
  if (!author) return null;
  return author.name ?? author.username ?? "Member";
}

/** Server-only author fields; role and email never reach the client. */
const queueAuthorSelect = {
  ...publicUserSelect,
  role: true,
  email: true,
  governanceBlock: { select: { userId: true } },
} satisfies Prisma.UserSelect;

type QueueAuthor = Prisma.UserGetPayload<{ select: typeof queueAuthorSelect }>;

function authorFields(author: QueueAuthor) {
  return {
    author: authorName(author),
    authorId: author.id,
    authorBlockable:
      !isGovernanceStaff(author.role as GovernanceRole) &&
      author.email?.toLowerCase() !== DELETED_USER_EMAIL,
    authorBlocked: author.governanceBlock !== null,
  };
}

const noAuthor = {
  author: null,
  authorId: null,
  authorBlockable: false,
  authorBlocked: false,
};

export const governanceModerationRouter = createTRPCRouter({
  reportStatus: publicProcedure
    .input(moderationTargetSchema)
    .query(async ({ ctx, input }) => {
      const viewer = await loadViewer(ctx.db, ctx.session);
      const target = await loadReportTarget(ctx.db, input, viewer);
      const alreadyReported = viewer
        ? await hasReported(ctx.db, target, viewer.id)
        : false;
      return serializeAbility(canReport(viewer, target, { alreadyReported }));
    }),

  report: participantProcedure
    .input(reportSchema)
    .mutation(async ({ ctx, input }) => {
      const viewer = toViewer(ctx.session)!;
      if (
        !checkRateLimit(`governance-report:${viewer.id}`, {
          limit: 5,
          windowMs: 60_000,
        })
      ) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message:
            "You are sending reports too quickly. Wait a minute and try again.",
        });
      }

      const target = await loadReportTarget(ctx.db, input.target, viewer);
      forbidden(
        canReport(viewer, target, {
          alreadyReported: await hasReported(ctx.db, target, viewer.id),
        }),
      );

      try {
        const { emailIds, ...result } = await ctx.db.$transaction(
          async (tx) => {
            const reported = await reportContent(tx, {
              target,
              reporterId: viewer.id,
              reason: input.reason,
              details: input.details,
            });
            const emailIds = await notifyContentHidden(tx, reported.hidden);
            return { ...reported, emailIds };
          },
        );
        sendQueuedEmails(emailIds);
        return {
          ...result,
          message: "Thanks. Moderators will review your report.",
        };
      } catch (error) {
        if (isUniqueViolation(error)) throw alreadyReportedError();
        throw error;
      }
    }),

  pendingCount: staffProcedure.query(({ ctx }) =>
    ctx.db.governanceModeration.count({ where: pendingWhere }),
  ),

  queue: staffProcedure
    .input(moderationQueueSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.governanceModeration.findMany({
        where:
          input.status === "pending"
            ? pendingWhere
            : { hiddenAt: { not: null } },
        orderBy:
          input.status === "pending"
            ? { updatedAt: "desc" }
            : { hiddenAt: "desc" },
        take: QUEUE_LIMIT,
        include: {
          reports: {
            select: { reason: true, details: true, createdAt: true },
            orderBy: { createdAt: "desc" },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              body: true,
              number: true,
              isEmendation: true,
              process: { select: { referencePrefix: true } },
              author: { select: queueAuthorSelect },
            },
          },
          comment: {
            select: {
              id: true,
              body: true,
              deletedAt: true,
              author: { select: queueAuthorSelect },
              proposal: { select: { id: true, title: true } },
              meeting: { select: { id: true, title: true } },
            },
          },
          meeting: { select: { id: true, title: true, description: true } },
        },
      });

      return rows.flatMap((row): ModerationQueueItem[] => {
        const kind = moderationTargetKind(row);
        if (!kind) return [];

        const base = {
          id: row.id,
          kind,
          status: moderationStatus(row),
          reportsCount: row.reportsCount,
          reasons: countReasons(row.reports),
          details: row.reports
            .filter((report) => report.details)
            .slice(0, 5)
            .map((report) => ({
              text: report.details!,
              createdAt: report.createdAt,
            })),
          lastReportedAt: row.reports[0]?.createdAt ?? row.createdAt,
          hiddenAt: row.hiddenAt,
          autoHidden: row.hiddenAt !== null && row.hiddenById === null,
        };

        if (kind === "proposal" && row.proposal) {
          const p = row.proposal;
          return [
            {
              ...base,
              title: p.title,
              context: p.number
                ? `${p.isEmendation ? "Amendment" : "Proposal"} ${formatReference(p.process.referencePrefix, p.number)}`
                : p.isEmendation
                  ? "Amendment"
                  : "Proposal",
              excerpt: excerpt(p.body, 240),
              ...authorFields(p.author),
              publicUrl: `/governance/proposals/${p.id}`,
              adminUrl: `/admin/governance/proposals/${p.id}`,
            },
          ];
        }

        if (kind === "meeting" && row.meeting) {
          const m = row.meeting;
          return [
            {
              ...base,
              title: m.title,
              context: "Meeting",
              excerpt: excerpt(tiptapPlainText(m.description), 240),
              ...noAuthor,
              publicUrl: `/governance/meetings/${m.id}`,
              adminUrl: `/admin/governance/meetings/${m.id}`,
            },
          ];
        }

        if (kind === "comment" && row.comment) {
          const c = row.comment;
          const parent = c.proposal ?? c.meeting;
          const publicUrl = c.proposal
            ? `/governance/proposals/${c.proposal.id}`
            : `/governance/meetings/${c.meeting?.id}`;
          return [
            {
              ...base,
              title: parent ? `Comment on ${parent.title}` : "Comment",
              context: c.deletedAt
                ? "Comment, since deleted by its author"
                : "Comment",
              excerpt: excerpt(c.body, 240),
              ...authorFields(c.author),
              publicUrl,
              adminUrl: null,
            },
          ];
        }

        return [];
      });
    }),

  hide: staffProcedure
    .input(moderationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const { emailIds, ...result } = await ctx.db.$transaction(async (tx) => {
        const hidden = await hideModeration(
          tx,
          input.moderationId,
          ctx.session.user.id,
          ctx.session.user.role,
        );
        const emailIds = await notifyContentHidden(
          tx,
          hidden,
          ctx.session.user.id,
        );
        return { ...hidden, emailIds };
      });
      sendQueuedEmails(emailIds);
      return {
        ...result,
        message: result.newlyHidden ? "Hidden." : "This was already hidden.",
      };
    }),

  unhide: staffProcedure
    .input(moderationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.$transaction((tx) =>
        unhideModeration(tx, input.moderationId, {
          id: ctx.session.user.id,
          role: ctx.session.user.role,
        }),
      );
      return {
        ...result,
        message: !result.changed
          ? "This was not hidden."
          : result.keptHiddenForBlock
            ? "Moderation hide lifted. It stays hidden while its author is blocked."
            : "Visible again.",
      };
    }),

  dismiss: staffProcedure
    .input(moderationIdSchema)
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.$transaction((tx) =>
        dismissModeration(tx, input.moderationId, {
          id: ctx.session.user.id,
          role: ctx.session.user.role,
        }),
      );
      return {
        ...result,
        message: result.changed
          ? "Reports dismissed. The content stays visible."
          : "These reports were already handled.",
      };
    }),
});

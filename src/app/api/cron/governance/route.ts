import { NextResponse } from "next/server";

import { env } from "~/env";
import { db } from "~/server/db";
import { sweepOrphanAttachments } from "~/server/governance/attachments";
import { reconcileBlockedContent } from "~/server/governance/blocking";
import { deliverEmails } from "~/server/governance/email-delivery";
import { queueMeetingReminders } from "~/server/governance/meeting-reminders";
import { closeDueRatifications } from "~/server/governance/ratification";
import { authorizeCronRequest } from "~/server/lib/cron-auth";
import { checkRateLimit, getClientIp } from "~/server/lib/rate-limit";

/**
 * Governance housekeeping.
 *
 *   POST /api/cron/governance
 *   Authorization: Bearer <CRON_SECRET>
 *
 * 1. Hides any published proposal or live comment by a governance-blocked
 *    member that is still visible (content committed while the block was
 *    being applied). Idempotent.
 * 2. Queues meeting reminders for registrations whose meeting starts within
 *    the next 24 hours (once per registration).
 * 3. Closes member votes whose window has ended, counts the ballots and
 *    queues the result notifications (at most 25 a run). Idempotent: each
 *    vote is claimed with a conditional update.
 * 4. Sends queued notification emails, retrying earlier failures up to three
 *    attempts in all.
 * 5. Deletes proposal attachment uploads under `governance/proposals/` that
 *    are over 24 hours old and were never registered (at most 200 a run).
 *
 * Driven by a Coolify Scheduled Task on the app resource:
 *
 *   curl -fsS --max-time 300 -X POST \
 *     -H "Authorization: Bearer $CRON_SECRET" \
 *     http://localhost:3000/api/cron/governance
 *
 * Suggested schedule: `0,15,30,45 * * * *` (every 15 minutes). Steps 2 to 4 claim rows
 * with conditional updates, so an overlapping run cannot send twice.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  if (!checkRateLimit(getClientIp(req), { limit: 5, windowMs: 60_000 })) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  if (!env.CRON_SECRET) {
    console.error(
      "[cron/governance] CRON_SECRET is not set. Refusing to run; set it in the Coolify dashboard.",
    );
    return NextResponse.json(
      {
        error:
          "Scheduled governance tasks are not configured on this deployment.",
      },
      { status: 503 },
    );
  }

  if (
    !authorizeCronRequest(req.headers.get("authorization"), env.CRON_SECRET)
  ) {
    console.warn("[cron/governance] Rejected an unauthorized request.");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const blocked = await reconcileBlockedContent(db);
    const reminders = await queueMeetingReminders(db);
    // Result emails stay PENDING and go out with the sweep below.
    const closing = await closeDueRatifications(db);
    const ratifications = { closed: closing.closed, failed: closing.failed };
    const emails = await deliverEmails();
    // Storage trouble must not fail the database steps above.
    const attachments = await sweepOrphanAttachments(db).catch((err) => {
      console.error("[cron/governance] Attachment sweep failed:", err);
      return null;
    });
    console.log(
      `[cron/governance] Queued ${reminders.queued} reminders; closed ${ratifications.closed} member votes (${ratifications.failed} failed); sent ${emails.sent}, failed ${emails.failed}, reset ${emails.reset} emails; hid ${blocked.proposals} proposals and ${blocked.comments} comments by blocked members.`,
    );
    if (attachments?.deleted) {
      console.log(
        `[cron/governance] Deleted ${attachments.deleted} orphaned attachment uploads.`,
      );
    }
    return NextResponse.json({
      ok: true,
      reminders,
      ratifications,
      emails,
      blocked,
      attachments,
    });
  } catch (err) {
    console.error("[cron/governance] Run failed:", err);
    return NextResponse.json(
      { ok: false, error: "Governance tasks failed. See server logs." },
      { status: 500 },
    );
  }
}

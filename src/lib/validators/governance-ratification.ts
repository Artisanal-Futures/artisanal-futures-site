import { z } from "zod";

import {
  BALLOT_CHOICES,
  RATIFICATION_STATUSES,
} from "~/lib/governance/ratification";

export const RATIFICATION_CANCEL_REASON_MAX = 500;

const id = z.string().min(1);

export const ratificationForProposalSchema = z.object({ proposalId: id });

export const castBallotSchema = z.object({
  ratificationId: id,
  choice: z.enum(BALLOT_CHOICES),
});
export type CastBallotInput = z.infer<typeof castBallotSchema>;

/** The window itself is checked with `validateClosesAt` on the server. */
export const openRatificationSchema = z.object({
  proposalId: id,
  closesAt: z.date({ required_error: "Pick a closing time." }),
});
export type OpenRatificationInput = z.infer<typeof openRatificationSchema>;

export const cancelRatificationSchema = z.object({
  ratificationId: id,
  reason: z
    .string()
    .trim()
    .min(1, "Say why the vote is cancelled.")
    .max(
      RATIFICATION_CANCEL_REASON_MAX,
      `Keep the reason under ${RATIFICATION_CANCEL_REASON_MAX} characters.`,
    ),
});
export type CancelRatificationInput = z.infer<typeof cancelRatificationSchema>;

export const ratificationAdminListSchema = z.object({
  status: z.enum(RATIFICATION_STATUSES).optional(),
  processId: id.optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
});

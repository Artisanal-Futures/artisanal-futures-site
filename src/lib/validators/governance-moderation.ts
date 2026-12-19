import { z } from "zod";

import { REPORT_REASONS } from "~/lib/governance/constants";

const id = z.string().min(1);

export const REPORT_DETAILS_MAX = 500;

export const moderationTargetSchema = z.union([
  z.object({ proposalId: id }).strict(),
  z.object({ commentId: id }).strict(),
  z.object({ meetingId: id }).strict(),
]);
export type ModerationTargetInput = z.infer<typeof moderationTargetSchema>;

export const reportSchema = z.object({
  target: moderationTargetSchema,
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .trim()
    .max(
      REPORT_DETAILS_MAX,
      `Keep details under ${REPORT_DETAILS_MAX} characters.`,
    )
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export const moderationQueueSchema = z.object({
  status: z.enum(["pending", "hidden"]).default("pending"),
});

export const moderationIdSchema = z.object({ moderationId: id });

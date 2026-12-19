import { z } from "zod";

export const BLOCK_REASON_MAX = 500;

export const blockUserSchema = z.object({
  userId: z.string().min(1),
  reason: z
    .string()
    .trim()
    .max(
      BLOCK_REASON_MAX,
      `Keep the note under ${BLOCK_REASON_MAX} characters.`,
    )
    .optional(),
});

export const unblockUserSchema = z.object({ userId: z.string().min(1) });

export const blockSearchSchema = z.object({
  q: z.string().trim().min(1).max(100),
});

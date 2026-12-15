import { z } from "zod";

import { proposalBodySchema, proposalTitleSchema } from "./governance";

export const amendmentContentSchema = z.object({
  title: proposalTitleSchema,
  body: proposalBodySchema,
});
export type AmendmentContent = z.infer<typeof amendmentContentSchema>;

export const amendmentCreateSchema = amendmentContentSchema.extend({
  amendableId: z.string().min(1),
});

export const amendmentUpdateSchema = amendmentContentSchema.extend({
  emendationId: z.string().min(1),
});

export const emendationIdSchema = z.object({
  emendationId: z.string().min(1),
});

export const amendableIdSchema = z.object({
  amendableId: z.string().min(1),
});

/** Accepting pins the amendable's version the owner reviewed. */
export const amendmentAcceptSchema = emendationIdSchema.extend({
  expectedVersion: z.number().int().min(0),
});

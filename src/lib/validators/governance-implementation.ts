import { z } from "zod";

import { IMPLEMENTATION_STATUSES } from "~/lib/governance/implementation";

export const IMPLEMENTATION_UPDATE_MAX_CHARS = 2000;

const id = z.string().min(1);

export const implementationBodySchema = z
  .string()
  .trim()
  .min(1, "Write an update first.")
  .max(
    IMPLEMENTATION_UPDATE_MAX_CHARS,
    `Keep updates under ${IMPLEMENTATION_UPDATE_MAX_CHARS} characters.`,
  );

export const implementationStatusSchema = z.enum(IMPLEMENTATION_STATUSES);

export const postImplementationUpdateSchema = z.object({
  proposalId: id,
  body: implementationBodySchema,
  status: implementationStatusSchema,
  progress: z.number().int().min(0).max(100),
  notifyFollowers: z.boolean().default(true),
});
export type PostImplementationUpdateInput = z.infer<
  typeof postImplementationUpdateSchema
>;

export const editImplementationUpdateSchema = z.object({
  updateId: id,
  body: implementationBodySchema,
});

export const deleteImplementationUpdateSchema = z.object({ updateId: id });

export const implementationForProposalSchema = z.object({ proposalId: id });
export const implementationForProcessSchema = z.object({
  processSlug: z.string().min(1),
});

import { z } from "zod";

import {
  AMENDMENTS_VISIBILITIES,
  BODY_MIN,
  GOVERNANCE_PHASES,
  TITLE_MAX,
  TITLE_MIN,
} from "~/lib/governance/constants";
import { etiquetteErrors } from "~/lib/governance/etiquette";
import { PASS_RULES } from "~/lib/governance/ratification";
import { optionalCents } from "~/lib/validators/optional-cents";

const optionalDate = z.date().nullable().optional();
const optionalPositiveInt = z.number().int().min(1).nullable().optional();

export const processSlugSchema = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(60, "Use at most 60 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single hyphens",
  );

export const processFormSchema = z.object({
  slug: processSlugSchema,
  title: z.string().trim().min(3, "Title is required").max(150),
  subtitle: z.string().trim().max(200).nullable().optional(),
  description: z.unknown().nullable().optional(),
  referencePrefix: z
    .string()
    .trim()
    .min(1, "Prefix is required")
    .max(16, "Use at most 16 characters")
    .regex(/^[A-Za-z0-9]+$/, "Use letters and numbers only"),
  collectingStartsAt: optionalDate,
  collectingEndsAt: optionalDate,
  supportingStartsAt: optionalDate,
  supportingEndsAt: optionalDate,
  evaluatingStartsAt: optionalDate,
  evaluatingEndsAt: optionalDate,
  proposalBodyMaxChars: z.number().int().min(100).max(10000),
  proposalLimitPerUser: optionalPositiveInt,
  editWindowMinutes: optionalPositiveInt,
  supportLimitPerUser: optionalPositiveInt,
  supportThreshold: optionalPositiveInt,
  canAccumulateBeyondThreshold: z.boolean(),
  hideSupportCountsDuringSupporting: z.boolean(),
  endorsementsEnabled: z.boolean(),
  commentsEnabled: z.boolean(),
  amendmentsEnabled: z.boolean(),
  officialProposalsEnabled: z.boolean(),
  amendmentsVisibility: z.enum(AMENDMENTS_VISIBILITIES),
  answersWithCosts: z.boolean(),
  // Optional so older forms still submit; the column defaults apply on create
  // and the stored value is kept on update when a field is left out.
  ratificationEnabled: z.boolean().optional(),
  ratificationPassRule: z.enum(PASS_RULES).optional(),
  ratificationQuorumPercent: z
    .number()
    .int("Use a whole number")
    .min(1, "Use at least 1%")
    .max(100, "Use at most 100%")
    .optional(),
});

export type ProcessFormData = z.infer<typeof processFormSchema>;

export const processUpdateSchema = processFormSchema.extend({
  id: z.string().min(1),
});

export const setPhaseSchema = z.object({
  id: z.string().min(1),
  phase: z.enum(GOVERNANCE_PHASES),
});

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  description: z.string().trim().max(300).nullable().optional(),
});

export const categoryCreateSchema = categoryFormSchema.extend({
  processId: z.string().min(1),
});

export const categoryUpdateSchema = categoryFormSchema.extend({
  id: z.string().min(1),
});

const withEtiquette = (schema: z.ZodString) =>
  schema.superRefine((value, ctx) => {
    for (const message of etiquetteErrors(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    }
  });

export const proposalTitleSchema = withEtiquette(
  z
    .string()
    .trim()
    .min(TITLE_MIN, `Use at least ${TITLE_MIN} characters`)
    .max(TITLE_MAX, `Use at most ${TITLE_MAX} characters`),
);

/** The per-process maximum length is checked on the server and in the form. */
export const proposalBodySchema = withEtiquette(
  z
    .string()
    .trim()
    .min(BODY_MIN, `Use at least ${BODY_MIN} characters`)
    .max(10000, "This is too long"),
);

export const proposalFormSchema = z.object({
  title: proposalTitleSchema,
  body: proposalBodySchema,
  categoryId: z.string().min(1).nullable().optional(),
});
export type ProposalFormData = z.infer<typeof proposalFormSchema>;

export const proposalCreateSchema = proposalFormSchema.extend({
  processId: z.string().min(1),
});

export const proposalUpdateSchema = proposalFormSchema.extend({
  id: z.string().min(1),
});

/** Editing a published proposal: pinned to the version the author loaded. */
export const proposalEditSchema = proposalUpdateSchema.extend({
  expectedVersion: z.number().int().min(0),
});

export const officialProposalSchema = proposalCreateSchema.extend({
  meetingId: z.string().min(1).nullable().optional(),
});

const answerStates = z.enum(["EVALUATING", "ACCEPTED", "REJECTED"]);

export const draftAnswerSchema = z.object({
  proposalId: z.string().min(1),
  state: answerStates,
  answer: z.string().trim().max(5000).nullable().optional(),
  costCents: optionalCents.optional(),
});

export const publishAnswerSchema = draftAnswerSchema.extend({
  costReport: z.string().trim().max(2000).nullable().optional(),
  executionPeriod: z.string().trim().max(200).nullable().optional(),
});

export const evaluationNoteSchema = z.object({
  proposalId: z.string().min(1),
  body: z.string().trim().min(1, "Write a note").max(2000),
});

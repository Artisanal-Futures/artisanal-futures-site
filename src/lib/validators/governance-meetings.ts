import { z } from "zod";

import { MEETING_TYPES } from "~/lib/governance/constants";
import {
  hasInPersonComponent,
  hasOnlineComponent,
} from "~/lib/governance/meetings";

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

const meetingBaseSchema = z.object({
  title: z.string().trim().min(3, "Title is required").max(150),
  description: z.unknown().nullable().optional(),
  type: z.enum(MEETING_TYPES),
  processId: z.string().min(1).nullable().optional(),
  locationName: optionalText(150),
  address: optionalText(300),
  locationHints: optionalText(500),
  onlineUrl: z
    .string()
    .trim()
    .url("Enter a full link, starting with https://")
    .max(500)
    .nullable()
    .optional()
    .or(z.literal("")),
  startsAt: z.date({ required_error: "Choose a start time" }),
  endsAt: z.date({ required_error: "Choose an end time" }),
  registrationsEnabled: z.boolean(),
  capacity: z.number().int().min(1).nullable().optional(),
  registrationTerms: optionalText(2000),
  commentsEnabled: z.boolean(),
});

type MeetingBase = z.infer<typeof meetingBaseSchema>;

function checkMeeting(data: MeetingBase, ctx: z.RefinementCtx) {
  if (data.endsAt.getTime() <= data.startsAt.getTime()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endsAt"],
      message: "The end must be after the start",
    });
  }
  if (
    hasInPersonComponent(data.type) &&
    !data.address?.trim() &&
    !data.locationName?.trim()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["address"],
      message: "Add a place name or address for in-person meetings",
    });
  }
  if (hasOnlineComponent(data.type) && !data.onlineUrl?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["onlineUrl"],
      message: "Add the link people use to join",
    });
  }
}

export const meetingFormSchema = meetingBaseSchema.superRefine(checkMeeting);
export type MeetingFormData = z.infer<typeof meetingFormSchema>;

export const meetingUpdateSchema = meetingBaseSchema
  .extend({ id: z.string().min(1) })
  .superRefine(checkMeeting);

export const meetingCloseSchema = z.object({
  id: z.string().min(1),
  minutes: z.unknown().nullable().optional(),
  attendeesCount: z.number().int().min(0).nullable().optional(),
  contributingOrganizations: optionalText(500),
  linkedProposalIds: z.array(z.string().min(1)).max(100),
});
export type MeetingCloseData = z.infer<typeof meetingCloseSchema>;

export const meetingListSchema = z.object({
  when: z.enum(["upcoming", "past"]).default("upcoming"),
  processId: z.string().min(1).optional(),
  type: z.enum(MEETING_TYPES).optional(),
});

export const meetingRegisterSchema = z.object({
  meetingId: z.string().min(1),
  acceptTerms: z.boolean(),
});

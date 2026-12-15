import { z } from "zod";

import { MAX_ATTACHMENTS } from "~/lib/governance/attachments";

const proposalId = z.string().trim().min(1).max(64);

/** Client metadata for the `governanceAttachment` upload route. */
export const attachmentUploadMetadataSchema = z.object({ proposalId });

export const attachmentRegisterSchema = z.object({
  proposalId,
  files: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        fileName: z.string().max(500),
      }),
    )
    .min(1)
    .max(
      MAX_ATTACHMENTS,
      `A proposal can have at most ${MAX_ATTACHMENTS} files.`,
    ),
});
export type AttachmentRegisterInput = z.infer<typeof attachmentRegisterSchema>;

export const attachmentRemoveSchema = z.object({
  id: z.string().min(1).max(64),
});

export const attachmentListSchema = z.object({ proposalId });

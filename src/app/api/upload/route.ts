import type { Router } from "@better-upload/server";
import { RejectUpload, route } from "@better-upload/server";
import { toRouteHandler } from "@better-upload/server/adapters/next";

import { env } from "~/env";
import {
  ALLOWED_TYPES,
  isAttachmentType,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  remainingSlots,
} from "~/lib/governance/attachments";
import { s3Client } from "~/lib/s3/client";
import { attachmentUploadMetadataSchema } from "~/lib/validators/governance-attachments";
import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import {
  checkAttachmentManager,
  newAttachmentKey,
} from "~/server/governance/attachments";
import { loadViewer } from "~/server/governance/viewer";
import { checkRateLimit } from "~/server/lib/rate-limit";

const router: Router = {
  client: s3Client,
  bucketName: env.NEXT_PUBLIC_STORAGE_BUCKET_NAME,
  routes: {
    image: route({
      fileTypes: ["image/*"],
      multipleFiles: false,
      onBeforeUpload: async ({ req, file }) => {
        const user = await auth.api.getSession({ headers: req.headers });
        if (user?.user.role !== "ADMIN") {
          throw new RejectUpload("You are not allowed to upload images.");
        }
        return {
          objectInfo: {
            key: `${file.name}`,
            metadata: {
              pathname: `https://${env.MINIO_ENDPOINT}/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/${file.name}`,
            },
          },
        };
      },
      onAfterSignedUrl: async ({ metadata }) => {
        return { metadata: { ...metadata } };
      },
    }),

    shopImage: route({
      fileTypes: ["image/*"],
      multipleFiles: false,
      onBeforeUpload: async ({ req, file, clientMetadata }) => {
        const { businessSlug } = clientMetadata as { businessSlug?: string };

        const user = await auth.api.getSession({ headers: req.headers });
        if (!user) {
          throw new RejectUpload("Not logged in!");
        }

        return {
          objectInfo: {
            key: `${businessSlug ?? "shops"}/${file.name}`,
            metadata: {
              pathname: `https://storage.artisanalfutures.org/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/${businessSlug}/${file.name}`,
            },
          },
        };
      },
      onAfterSignedUrl: async ({ metadata }) => {
        return { metadata: { ...metadata } };
      },
    }),

    postImage: route({
      fileTypes: ["image/*"],
      multipleFiles: false,
      onBeforeUpload: async ({ req, file }) => {
        const user = await auth.api.getSession({ headers: req.headers });
        if (!user) {
          throw new RejectUpload("Not logged in!");
        }
        return {
          objectInfo: {
            key: `${file.name}`,
            metadata: {
              pathname: `https://${env.MINIO_ENDPOINT}/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/posts/${file.name}`,
            },
          },
        };
      },
      onAfterSignedUrl: async ({ metadata }) => {
        return { metadata: { ...metadata } };
      },
    }),

    avatar: route({
      fileTypes: ["image/*"],
      multipleFiles: false,
      onBeforeUpload: async ({ req, file }) => {
        const session = await auth.api.getSession({ headers: req.headers });
        if (!session) {
          throw new RejectUpload("Not logged in!");
        }
        return {
          objectInfo: {
            key: `avatars/${session.user.id}/${file.name}`,
            metadata: {
              pathname: `https://${env.MINIO_ENDPOINT}/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/avatars/${session.user.id}/${file.name}`,
            },
          },
        };
      },
      onAfterSignedUrl: async ({ metadata }) => {
        return { metadata: { ...metadata } };
      },
    }),

    onboardingArtisan: route({
      fileTypes: ["image/*"],
      multipleFiles: true,
      maxFiles: 2,
      onBeforeUpload: async ({ clientMetadata }) => {
        const { businessSlug } = clientMetadata as { businessSlug?: string };

        return {
          generateObjectInfo: ({ file }) => {
            const key = `$${file.name}`;

            return {
              key,
              metadata: {
                pathName: `https://${env.NEXT_PUBLIC_STORAGE_URL}/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/${businessSlug}/${file.name}`,
              },
            };
          },
        };
      },
    }),

    onboardingImage: route({
      fileTypes: ["image/*"],
      multipleFiles: false,
      onBeforeUpload: async ({ file, clientMetadata }) => {
        const { businessSlug } = clientMetadata as { businessSlug?: string };

        return {
          objectInfo: {
            key: `${businessSlug ?? "shops"}/${file.name}`,
            metadata: {
              pathname: `https://${env.MINIO_ENDPOINT}/${env.NEXT_PUBLIC_STORAGE_BUCKET_NAME}/${businessSlug}/${file.name}`,
            },
          },
        };
      },
      onAfterSignedUrl: async ({ metadata }) => {
        return { metadata: { ...metadata } };
      },
    }),

    /**
     * Proposal attachments. Keys are server-generated UUIDs under the
     * proposal's prefix; the client registers them afterwards through
     * `governance.attachment.register`, which re-checks size, type and
     * magic bytes. Unregistered uploads are removed by the cron sweep.
     */
    governanceAttachment: route({
      fileTypes: [...ALLOWED_TYPES],
      maxFileSize: MAX_ATTACHMENT_BYTES,
      multipleFiles: true,
      maxFiles: MAX_ATTACHMENTS,
      clientMetadataSchema: attachmentUploadMetadataSchema,
      onBeforeUpload: async ({ req, files, clientMetadata }) => {
        const session = await auth.api.getSession({ headers: req.headers });
        const viewer = await loadViewer(db, session);
        if (!viewer) throw new RejectUpload("Sign in to add files.");
        if (
          !checkRateLimit(`governance-attachment-upload:${viewer.id}`, {
            limit: 10,
            windowMs: 60_000,
          })
        ) {
          throw new RejectUpload(
            "You are uploading too quickly. Wait a minute and try again.",
          );
        }

        const check = await checkAttachmentManager(
          db,
          viewer,
          clientMetadata.proposalId,
        );
        if (!check.ok) throw new RejectUpload(check.message);

        const remaining = remainingSlots(check.count);
        if (files.length > remaining) {
          throw new RejectUpload(
            remaining === 0
              ? `This proposal already has ${MAX_ATTACHMENTS} files. Remove one to add another.`
              : `You can add ${remaining} more ${remaining === 1 ? "file" : "files"}.`,
          );
        }
        if (files.some((f) => !isAttachmentType(f.type) || f.size <= 0)) {
          throw new RejectUpload(
            "Only JPEG, PNG, WEBP and PDF files can be added.",
          );
        }

        return {
          generateObjectInfo: ({ file }) => ({
            key: newAttachmentKey(
              check.proposalId,
              file.type as (typeof ALLOWED_TYPES)[number],
            ),
            cacheControl: "private, max-age=300",
          }),
        };
      },
    }),
  },
};
export const { POST } = toRouteHandler(router);

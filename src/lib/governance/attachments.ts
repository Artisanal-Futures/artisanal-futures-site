import type {
  Ability,
  ProcessForAbilities,
  ProposalForAbilities,
  Viewer,
} from "./abilities";

import { canEditProposal } from "./abilities";
import { canAuthorProposals, canParticipate } from "./roles";

/**
 * Proposal attachments: images and PDFs the author adds to a proposal.
 *
 * Object keys are generated on the server and never contain the uploaded
 * file name, so two uploads can't overwrite each other and a crafted name
 * can't escape the proposal's prefix. The file name is kept separately,
 * sanitized, for display only.
 *
 * Pure: callers load the data and pass plain values in.
 */

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** No SVG: it can carry script. */
export const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export type AttachmentType = (typeof ALLOWED_TYPES)[number];
export type AttachmentKind = "IMAGE" | "PDF";

export const ATTACHMENT_PREFIX = "governance/proposals/";

/** Unregistered uploads younger than this are left alone by the sweep. */
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/** Lifetime of the presigned download URL the serving route redirects to. */
export const ATTACHMENT_URL_TTL_SECONDS = 5 * 60;

const EXTENSIONS: Record<AttachmentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const TYPE_BY_EXTENSION = Object.fromEntries(
  Object.entries(EXTENSIONS).map(([type, ext]) => [ext, type]),
) as Record<string, AttachmentType>;

export function isAttachmentType(type: string): type is AttachmentType {
  return (ALLOWED_TYPES as readonly string[]).includes(type);
}

export function attachmentKind(type: AttachmentType): AttachmentKind {
  return type === "application/pdf" ? "PDF" : "IMAGE";
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `governance/proposals/{proposalId}/{uuid}.{ext}`. Throws on bad parts. */
export function attachmentKey(
  proposalId: string,
  uuid: string,
  type: AttachmentType,
): string {
  if (!ID_PATTERN.test(proposalId)) throw new Error("Invalid proposal id.");
  if (!UUID_PATTERN.test(uuid)) throw new Error("Invalid upload id.");
  if (!isAttachmentType(type)) throw new Error("Unsupported file type.");
  return `${ATTACHMENT_PREFIX}${proposalId}/${uuid}.${EXTENSIONS[type]}`;
}

const KEY_PATTERN =
  /^governance\/proposals\/([A-Za-z0-9_-]{1,64})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png|webp|pdf)$/;

export type ParsedAttachmentKey = {
  proposalId: string;
  uuid: string;
  contentType: AttachmentType;
};

/** The parts of a key built by `attachmentKey`, or null for anything else. */
export function parseAttachmentKey(key: string): ParsedAttachmentKey | null {
  const match = KEY_PATTERN.exec(key);
  if (!match) return null;
  const contentType = TYPE_BY_EXTENSION[match[3]!];
  if (!contentType) return null;
  return { proposalId: match[1]!, uuid: match[2]!, contentType };
}

const FILE_NAME_MAX = 120;

/**
 * A display-safe file name: no path, no control or bidi override
 * characters (which can disguise an extension), no characters that
 * filesystems reject, and at most 120 characters with the extension kept.
 */
export function sanitizeFileName(name: string): string {
  const base = name.normalize("NFC").split(/[/\\]/).pop() ?? "";
  const cleaned = base
    // C0/C1 controls, bidi overrides and isolates, zero-width characters.
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,
      "",
    )
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "");

  if (!cleaned) return "attachment";
  const chars = Array.from(cleaned);
  if (chars.length <= FILE_NAME_MAX) return cleaned;

  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? Array.from(cleaned.slice(dot)) : [];
  if (ext.length === 0 || ext.length > 10) {
    return chars.slice(0, FILE_NAME_MAX).join("").trim();
  }
  const stem = Array.from(cleaned.slice(0, dot));
  return (
    stem
      .slice(0, FILE_NAME_MAX - ext.length)
      .join("")
      .trim() + ext.join("")
  );
}

/** Bytes needed by `sniffType`. */
export const SNIFF_BYTES = 12;

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length &&
  signature.every((b, i) => bytes[offset + i] === b);

/** The real type from the file's magic bytes, or null when not allowed. */
export function sniffType(bytes: Uint8Array): AttachmentType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "application/pdf";
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  return null;
}

export function remainingSlots(count: number): number {
  return Math.max(0, MAX_ATTACHMENTS - count);
}

const OK: Ability = { ok: true };

/**
 * The author manages a proposal's files: while it is their unpublished
 * draft, and after publishing on the same terms as `canEditProposal`.
 * Amendments have no attachments.
 */
export function canManageAttachments(
  viewer: Viewer,
  process: ProcessForAbilities,
  proposal: ProposalForAbilities,
  now: Date,
): Ability {
  if (!viewer) return { ok: false, reason: "sign_in" };
  if (!canParticipate(viewer.role))
    return { ok: false, reason: "guest_account" };
  if (viewer.blocked) return { ok: false, reason: "blocked" };
  if (!canAuthorProposals(viewer.role)) {
    return { ok: false, reason: "not_author_role" };
  }
  if (proposal.isEmendation) return { ok: false, reason: "is_emendation" };
  if (viewer.id !== proposal.authorId)
    return { ok: false, reason: "not_owner" };
  if (!proposal.publishedAt) return OK;
  return canEditProposal(viewer, process, proposal, now);
}

/** Whether the sweep may delete an object that has no attachment row. */
export function isOrphanCandidate(
  key: string,
  lastModified: Date,
  now: Date,
): boolean {
  return (
    parseAttachmentKey(key) !== null &&
    now.getTime() - lastModified.getTime() >= ORPHAN_MIN_AGE_MS
  );
}

/**
 * Content-Disposition for the download response. Kept free of spaces so
 * it survives as a presigned query parameter unchanged.
 */
export function contentDisposition(
  fileName: string,
  disposition: "inline" | "attachment",
): string {
  const safe = sanitizeFileName(fileName);
  const ascii = safe.replace(/[^\x21-\x7e]/g, "_").replace(/["\\%;]/g, "_");
  const encoded = encodeURIComponent(safe).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition};filename="${ascii}";filename*=UTF-8''${encoded}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

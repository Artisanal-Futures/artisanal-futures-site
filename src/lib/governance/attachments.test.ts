/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
  ProcessForAbilities,
  ProposalForAbilities,
  Viewer,
} from "./abilities";

import {
  ALLOWED_TYPES,
  attachmentKey,
  attachmentKind,
  canManageAttachments,
  contentDisposition,
  formatFileSize,
  isAttachmentType,
  isOrphanCandidate,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  ORPHAN_MIN_AGE_MS,
  parseAttachmentKey,
  remainingSlots,
  sanitizeFileName,
  sniffType,
} from "./attachments";

const UUID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

describe("constants", () => {
  it("caps at 5 files of 10 MB", () => {
    assert.equal(MAX_ATTACHMENTS, 5);
    assert.equal(MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024);
  });
  it("allows images and PDFs but never SVG", () => {
    assert.deepEqual([...ALLOWED_TYPES].sort(), [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    assert.equal(isAttachmentType("image/svg+xml"), false);
    assert.equal(isAttachmentType("text/html"), false);
    assert.equal(isAttachmentType("image/png"), true);
  });
  it("maps types to kinds", () => {
    assert.equal(attachmentKind("application/pdf"), "PDF");
    assert.equal(attachmentKind("image/webp"), "IMAGE");
  });
});

describe("attachmentKey", () => {
  it("builds a key from the proposal id, a uuid and the type", () => {
    assert.equal(
      attachmentKey("cm1abc", UUID, "image/jpeg"),
      `governance/proposals/cm1abc/${UUID}.jpg`,
    );
    assert.equal(
      attachmentKey("cm1abc", UUID, "application/pdf"),
      `governance/proposals/cm1abc/${UUID}.pdf`,
    );
  });
  it("rejects ids that could escape the prefix", () => {
    assert.throws(() => attachmentKey("../x", UUID, "image/png"));
    assert.throws(() => attachmentKey("a/b", UUID, "image/png"));
    assert.throws(() => attachmentKey("", UUID, "image/png"));
  });
  it("rejects a uuid that is not a uuid", () => {
    assert.throws(() => attachmentKey("cm1abc", "photo.png", "image/png"));
  });
  it("rejects a type that is not allowed", () => {
    assert.throws(() =>
      attachmentKey("cm1abc", UUID, "image/svg+xml" as "image/png"),
    );
  });
});

describe("parseAttachmentKey", () => {
  it("round-trips attachmentKey", () => {
    for (const type of ALLOWED_TYPES) {
      const key = attachmentKey("cm1abc", UUID, type);
      assert.deepEqual(parseAttachmentKey(key), {
        proposalId: "cm1abc",
        uuid: UUID,
        contentType: type,
      });
    }
  });
  it("rejects keys outside the layout", () => {
    for (const key of [
      `governance/proposals/cm1abc/${UUID}.svg`,
      `governance/proposals/cm1abc/${UUID}.PNG`,
      `governance/proposals/cm1abc/photo.png`,
      `governance/proposals/cm1abc/sub/${UUID}.png`,
      `governance/proposals/../${UUID}.png`,
      `avatars/cm1abc/${UUID}.png`,
      `/governance/proposals/cm1abc/${UUID}.png`,
      `governance/proposals/cm1abc/${UUID}.png.exe`,
      "",
    ]) {
      assert.equal(parseAttachmentKey(key), null, key);
    }
  });
});

describe("sanitizeFileName", () => {
  it("keeps ordinary names", () => {
    assert.equal(sanitizeFileName("Budget 2027.pdf"), "Budget 2027.pdf");
    assert.equal(sanitizeFileName("café menu.png"), "café menu.png");
  });
  it("drops path components", () => {
    assert.equal(sanitizeFileName("../../etc/passwd"), "passwd");
    assert.equal(sanitizeFileName("C:\\Users\\me\\plan.pdf"), "plan.pdf");
  });
  it("strips control and bidi override characters", () => {
    assert.equal(sanitizeFileName("a\u0000b\nc.pdf"), "abc.pdf");
    assert.equal(sanitizeFileName("invoice\u202Efdp.exe"), "invoicefdp.exe");
  });
  it("replaces reserved characters and collapses whitespace", () => {
    assert.equal(sanitizeFileName('a<b>:"c|?*.png'), "a_b___c___.png");
    assert.equal(sanitizeFileName("  a   b  .pdf "), "a b .pdf");
  });
  it("removes leading dots and trailing dots or spaces", () => {
    assert.equal(sanitizeFileName(".hidden.pdf"), "hidden.pdf");
    assert.equal(sanitizeFileName("name.pdf. . "), "name.pdf");
  });
  it("falls back when nothing is left", () => {
    assert.equal(sanitizeFileName(""), "attachment");
    assert.equal(sanitizeFileName("..."), "attachment");
    assert.equal(sanitizeFileName("dir/"), "attachment");
  });
  it("shortens long names and keeps the extension", () => {
    const result = sanitizeFileName(`${"a".repeat(300)}.pdf`);
    assert.equal(result.length, 120);
    assert.ok(result.endsWith(".pdf"));
  });
  it("shortens long names without an extension", () => {
    assert.equal(sanitizeFileName("b".repeat(300)).length, 120);
  });
});

describe("sniffType", () => {
  const bytes = (...b: number[]) => new Uint8Array(b);
  const ascii = (s: string) => new TextEncoder().encode(s);

  it("detects PDF", () => {
    assert.equal(sniffType(ascii("%PDF-1.7\n%")), "application/pdf");
  });
  it("detects PNG", () => {
    assert.equal(
      sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)),
      "image/png",
    );
  });
  it("detects JPEG", () => {
    assert.equal(
      sniffType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10)),
      "image/jpeg",
    );
  });
  it("detects WEBP", () => {
    const webp = new Uint8Array([
      ...ascii("RIFF"),
      1,
      2,
      3,
      4,
      ...ascii("WEBP"),
    ]);
    assert.equal(sniffType(webp), "image/webp");
  });
  it("rejects other RIFF files", () => {
    const wav = new Uint8Array([
      ...ascii("RIFF"),
      1,
      2,
      3,
      4,
      ...ascii("WAVE"),
    ]);
    assert.equal(sniffType(wav), null);
  });
  it("rejects executables, SVG, HTML and short input", () => {
    assert.equal(sniffType(bytes(0x4d, 0x5a, 0x90, 0x00)), null);
    assert.equal(sniffType(ascii("<svg xmlns=")), null);
    assert.equal(sniffType(ascii("<!DOCTYPE html>")), null);
    assert.equal(sniffType(bytes(0xff, 0xd8)), null);
    assert.equal(sniffType(new Uint8Array()), null);
  });
});

describe("remainingSlots", () => {
  it("counts down to zero and never below", () => {
    assert.equal(remainingSlots(0), 5);
    assert.equal(remainingSlots(2), 3);
    assert.equal(remainingSlots(5), 0);
    assert.equal(remainingSlots(7), 0);
  });
});

describe("canManageAttachments", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const process: ProcessForAbilities = {
    phase: "COLLECTING",
    endorsementsEnabled: true,
    commentsEnabled: true,
    amendmentsEnabled: true,
    officialProposalsEnabled: true,
    hideSupportCountsDuringSupporting: false,
    proposalLimitPerUser: null,
    editWindowMinutes: null,
    supportLimitPerUser: null,
    supportThreshold: null,
    canAccumulateBeyondThreshold: true,
  };
  const proposal = (
    over: Partial<ProposalForAbilities> = {},
  ): ProposalForAbilities => ({
    authorId: "author",
    publishedAt: null,
    withdrawnAt: null,
    hiddenAt: null,
    state: "NOT_ANSWERED",
    supportsCount: 0,
    isEmendation: false,
    isOfficial: false,
    meetingId: null,
    ...over,
  });
  const v = (role: string, id = "author", blocked = false): Viewer =>
    ({ id, role, blocked }) as Viewer;
  const reason = (a: { ok: boolean; reason?: string }) =>
    a.ok ? null : a.reason;

  it("lets the author manage their draft", () => {
    assert.equal(
      reason(canManageAttachments(v("ARTISAN"), process, proposal(), now)),
      null,
    );
    assert.equal(
      reason(canManageAttachments(v("ADMIN"), process, proposal(), now)),
      null,
    );
  });
  it("denies everyone else", () => {
    assert.equal(
      reason(canManageAttachments(null, process, proposal(), now)),
      "sign_in",
    );
    assert.equal(
      reason(canManageAttachments(v("GUEST"), process, proposal(), now)),
      "guest_account",
    );
    assert.equal(
      reason(canManageAttachments(v("USER"), process, proposal(), now)),
      "not_author_role",
    );
    assert.equal(
      reason(
        canManageAttachments(v("ARTISAN", "other"), process, proposal(), now),
      ),
      "not_owner",
    );
    assert.equal(
      reason(
        canManageAttachments(v("ADMIN", "staff"), process, proposal(), now),
      ),
      "not_owner",
    );
  });
  it("denies a blocked author", () => {
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN", "author", true),
          process,
          proposal(),
          now,
        ),
      ),
      "blocked",
    );
  });
  it("denies amendments", () => {
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN"),
          process,
          proposal({ isEmendation: true }),
          now,
        ),
      ),
      "is_emendation",
    );
  });
  it("follows canEditProposal once published", () => {
    const published = new Date("2026-12-14T11:00:00Z");
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN"),
          process,
          proposal({ publishedAt: published }),
          now,
        ),
      ),
      null,
    );
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN"),
          { ...process, editWindowMinutes: 30 },
          proposal({ publishedAt: published }),
          now,
        ),
      ),
      "edit_window_expired",
    );
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN"),
          process,
          proposal({ publishedAt: published, state: "ACCEPTED" }),
          now,
        ),
      ),
      "already_answered",
    );
    assert.equal(
      reason(
        canManageAttachments(
          v("ARTISAN"),
          process,
          proposal({ publishedAt: published, withdrawnAt: published }),
          now,
        ),
      ),
      "withdrawn",
    );
  });
});

describe("isOrphanCandidate", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const key = attachmentKey("cm1abc", UUID, "image/png");
  it("waits 24 hours", () => {
    assert.equal(
      isOrphanCandidate(
        key,
        new Date(now.getTime() - ORPHAN_MIN_AGE_MS + 1),
        now,
      ),
      false,
    );
    assert.equal(
      isOrphanCandidate(key, new Date(now.getTime() - ORPHAN_MIN_AGE_MS), now),
      true,
    );
  });
  it("only touches attachment keys", () => {
    assert.equal(
      isOrphanCandidate("governance/proposals/x/notes.txt", new Date(0), now),
      false,
    );
  });
});

describe("contentDisposition", () => {
  it("encodes the name without spaces", () => {
    const value = contentDisposition("Budget plan.pdf", "attachment");
    assert.equal(
      value,
      `attachment;filename="Budget_plan.pdf";filename*=UTF-8''Budget%20plan.pdf`,
    );
    assert.ok(!value.includes(" "));
  });
  it("keeps quotes and non-ASCII out of the plain filename", () => {
    assert.equal(
      contentDisposition('café "menu".png', "inline"),
      `inline;filename="caf___menu_.png";filename*=UTF-8''caf%C3%A9%20_menu_.png`,
    );
  });
});

describe("formatFileSize", () => {
  it("formats bytes, KB and MB", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(2048), "2 KB");
    assert.equal(formatFileSize(1.5 * 1024 * 1024), "1.5 MB");
    assert.equal(formatFileSize(10 * 1024 * 1024), "10 MB");
  });
});

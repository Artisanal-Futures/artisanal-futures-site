/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  AMENDMENT_STATES,
  AMENDMENTS_VISIBILITIES,
  COMMENT_ALIGNMENTS,
  EMAIL_STATUSES,
  GOVERNANCE_PHASES,
  GOVERNANCE_ROLES,
  MEETING_TYPES,
  NOTIFICATION_KINDS,
  PROPOSAL_STATES,
  REPORT_REASONS,
} from "./constants";

const governanceSchema = readFileSync(
  new URL("../../../prisma/models/governance.prisma", import.meta.url),
  "utf8",
);
const coreSchema = readFileSync(
  new URL("../../../prisma/schema.prisma", import.meta.url),
  "utf8",
);

function enumValues(schema: string, name: string): string[] {
  const match = new RegExp(`enum ${name} \\{([^}]*)\\}`).exec(schema);
  assert.ok(match?.[1], `enum ${name} not found`);
  return match[1]
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter(Boolean);
}

describe("governance enum mirrors match the Prisma schema", () => {
  const cases: Array<[string, readonly string[], string]> = [
    ["GovernancePhase", GOVERNANCE_PHASES, governanceSchema],
    ["GovernanceProposalState", PROPOSAL_STATES, governanceSchema],
    ["GovernanceAmendmentState", AMENDMENT_STATES, governanceSchema],
    ["GovernanceAmendmentsVisibility", AMENDMENTS_VISIBILITIES, governanceSchema],
    ["GovernanceCommentAlignment", COMMENT_ALIGNMENTS, governanceSchema],
    ["GovernanceMeetingType", MEETING_TYPES, governanceSchema],
    ["GovernanceReportReason", REPORT_REASONS, governanceSchema],
    ["GovernanceEmailStatus", EMAIL_STATUSES, governanceSchema],
    ["GovernanceNotificationKind", NOTIFICATION_KINDS, governanceSchema],
    ["Role", GOVERNANCE_ROLES, coreSchema],
  ];
  for (const [name, mirror, schema] of cases) {
    it(`${name}`, () => {
      assert.deepEqual([...mirror], enumValues(schema, name));
    });
  }
});

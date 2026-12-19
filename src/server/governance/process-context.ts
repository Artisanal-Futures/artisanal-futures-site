import { TRPCError } from "@trpc/server";

import type { GovernanceDb } from "./types";
import type { Viewer } from "~/lib/governance/abilities";
import { getEffectiveRules } from "~/lib/governance/phase-rules";
import { isGovernanceStaff } from "~/lib/governance/roles";

type ProcessKey = { id: string } | { slug: string };

/**
 * Loads a process with its effective phase rules. DRAFT processes are
 * reported as missing to anyone who is not governance staff.
 */
export async function loadProcess(
  db: GovernanceDb,
  key: ProcessKey,
  viewer: Viewer,
) {
  const process = await db.governanceProcess.findUnique({ where: key });
  const isStaff = !!viewer && isGovernanceStaff(viewer.role);

  if (!process || (process.phase === "DRAFT" && !isStaff)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Process not found." });
  }

  return { process, rules: getEffectiveRules(process) };
}

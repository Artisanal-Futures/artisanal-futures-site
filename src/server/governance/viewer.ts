import type { GovernanceDb } from "./types";
import type { Viewer } from "~/lib/governance/abilities";

import { isGovernanceBlocked } from "./blocking";
import { toViewer } from "./types";

/**
 * `toViewer` plus the governance block, for queries that serialize
 * abilities to the UI: a blocked user then sees why an action is
 * unavailable instead of a control that fails on submit.
 */
export async function loadViewer(
  db: GovernanceDb,
  session: Parameters<typeof toViewer>[0],
): Promise<Viewer> {
  const viewer = toViewer(session);
  if (!viewer) return null;
  return { ...viewer, blocked: await isGovernanceBlocked(db, viewer.id) };
}

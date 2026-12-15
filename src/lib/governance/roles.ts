import type { GovernanceRole } from "./constants";

type MaybeRole = GovernanceRole | null | undefined;

/** Signed in and not a GUEST: may support, endorse, follow, comment, report. */
export function canParticipate(role: MaybeRole): boolean {
  return role != null && role !== "GUEST";
}

/** May create proposals and amendments. */
export function canAuthorProposals(role: MaybeRole): boolean {
  return role === "ARTISAN" || role === "ADMIN";
}

/** May moderate and valuate (assign, notes, draft answers, set evaluating). */
export function isGovernanceStaff(role: MaybeRole): boolean {
  return role === "ADMIN" || role === "MANAGER";
}

/** May manage processes, meetings, categories and publish final answers. */
export function isGovernanceAdmin(role: MaybeRole): boolean {
  return role === "ADMIN";
}

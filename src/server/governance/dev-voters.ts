import { env } from "~/env";

/** Shortest voting window allowed in dev test mode. */
export const DEV_MIN_WINDOW_MS = 2 * 60 * 1000;

/**
 * Dev test mode for member votes: the user ids in GOVERNANCE_DEV_VOTER_IDS,
 * or null when unset. Always null in production, so a stray variable can
 * never shrink a real voter list.
 */
export function devVoterIds(): string[] | null {
  if (env.NODE_ENV === "production") return null;
  const ids = (env.GOVERNANCE_DEV_VOTER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : null;
}

/** Support limit and threshold helpers shared by the server and the UI. */

/** Supports left for a user in a process, or null when there is no limit. */
export function remainingSupports(
  limit: number | null,
  used: number,
): number | null {
  if (limit === null) return null;
  return Math.max(0, limit - used);
}

/** True when the threshold stops further supports on a proposal. */
export function blockedByThreshold(
  count: number,
  threshold: number | null,
  canAccumulate: boolean,
): boolean {
  if (threshold === null || canAccumulate) return false;
  return count >= threshold;
}

/** Percent of the threshold reached, capped at 100; null without a threshold. */
export function thresholdProgress(
  count: number,
  threshold: number | null,
): number | null {
  if (threshold === null || threshold <= 0) return null;
  return Math.min(100, Math.round((count / threshold) * 100));
}

/** The count to show, or null while counts are hidden. */
export function visibleCount(
  rules: { supportCountsVisible: boolean },
  count: number,
): number | null {
  return rules.supportCountsVisible ? count : null;
}

/**
 * Whether an author can still edit a published proposal.
 * `minutes === null` means there is no time limit.
 */
export function isWithinEditWindow(
  publishedAt: Date,
  minutes: number | null,
  now: Date,
): boolean {
  if (minutes === null) return true;
  return now.getTime() - publishedAt.getTime() < minutes * 60_000;
}

/** Milliseconds left in the edit window, or null when unlimited. */
export function editWindowRemainingMs(
  publishedAt: Date,
  minutes: number | null,
  now: Date,
): number | null {
  if (minutes === null) return null;
  return Math.max(0, publishedAt.getTime() + minutes * 60_000 - now.getTime());
}

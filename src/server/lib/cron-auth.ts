import { timingSafeCompare } from "~/server/lib/partner-auth";

/**
 * Constant-time bearer check shared by the cron routes. The secret is passed
 * in rather than read from `~/env`, so this stays testable without Next's
 * request plumbing. Returns false for a missing or malformed header rather
 * than throwing, so the caller can answer a flat 401 without revealing which
 * part failed.
 */
export function authorizeCronRequest(
  authHeader: string | null,
  secret: string,
): boolean {
  if (!authHeader || !secret) return false;
  return timingSafeCompare(authHeader, `Bearer ${secret}`);
}

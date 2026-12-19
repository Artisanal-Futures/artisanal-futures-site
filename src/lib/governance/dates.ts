import { formatInTimeZone } from "date-fns-tz";

import { GOVERNANCE_TIME_ZONE } from "./constants";

/** "Mar 4, 2027" in the governance time zone. */
export function formatGovernanceDate(date: Date): string {
  return formatInTimeZone(date, GOVERNANCE_TIME_ZONE, "MMM d, yyyy");
}

/** "Mar 4, 2027, 6:30 PM EST" in the governance time zone. */
export function formatGovernanceDateTime(date: Date): string {
  return formatInTimeZone(
    date,
    GOVERNANCE_TIME_ZONE,
    "MMM d, yyyy, h:mm a zzz",
  );
}

/** "Mar 4 to Apr 1, 2027"; either end may be missing. */
export function formatDateRange(
  start: Date | null | undefined,
  end: Date | null | undefined,
): string | null {
  if (start && end) {
    return `${formatGovernanceDate(start)} to ${formatGovernanceDate(end)}`;
  }
  if (start) return `From ${formatGovernanceDate(start)}`;
  if (end) return `Until ${formatGovernanceDate(end)}`;
  return null;
}

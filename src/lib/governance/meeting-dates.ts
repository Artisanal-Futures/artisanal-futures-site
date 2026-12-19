import { formatInTimeZone } from "date-fns-tz";

import { GOVERNANCE_TIME_ZONE } from "./constants";

const DAY = "EEE, MMM d, yyyy";
const TIME = "h:mm a";

/**
 * "Thu, Mar 4, 2027, 6:00 PM to 8:00 PM EST" in the governance time zone,
 * or both full dates when the meeting spans several days.
 */
export function formatMeetingTimeRange(start: Date, end: Date): string {
  const tz = GOVERNANCE_TIME_ZONE;
  const sameDay =
    formatInTimeZone(start, tz, "yyyy-MM-dd") ===
    formatInTimeZone(end, tz, "yyyy-MM-dd");

  if (sameDay) {
    return `${formatInTimeZone(start, tz, `${DAY}, ${TIME}`)} to ${formatInTimeZone(
      end,
      tz,
      `${TIME} zzz`,
    )}`;
  }
  return `${formatInTimeZone(start, tz, `${DAY}, ${TIME}`)} to ${formatInTimeZone(
    end,
    tz,
    `${DAY}, ${TIME} zzz`,
  )}`;
}

/** Parts for a compact date block: { month: "Mar", day: "4" }. */
export function meetingDateParts(date: Date): { month: string; day: string } {
  return {
    month: formatInTimeZone(date, GOVERNANCE_TIME_ZONE, "MMM"),
    day: formatInTimeZone(date, GOVERNANCE_TIME_ZONE, "d"),
  };
}

import { formatInTimeZone } from "date-fns-tz";

import type { RouterOutputs } from "~/trpc/react";
import { GOVERNANCE_TIME_ZONE } from "~/lib/governance/constants";

// byCode and byId return the same result shape.
type CheckInResult = RouterOutputs["governance"]["checkIn"]["byCode"];

export type DoorMessage = {
  tone: "success" | "warning" | "error";
  text: string;
};

/** "18:42" in the governance time zone. */
export function formatCheckInTime(date: Date): string {
  return formatInTimeZone(date, GOVERNANCE_TIME_ZONE, "HH:mm");
}

export function messageForCheckIn(result: CheckInResult): DoorMessage {
  switch (result.status) {
    case "checked_in":
      return { tone: "success", text: `Checked in: ${result.name}` };
    case "already":
      return {
        tone: "warning",
        text: `${result.name} was already checked in at ${formatCheckInTime(result.checkedInAt)}`,
      };
    case "not_found":
      return {
        tone: "error",
        text: "No registration with that code for this meeting",
      };
    case "not_open":
      return {
        tone: "error",
        text:
          result.when === "before"
            ? "Check-in opens 2 hours before the meeting"
            : result.when === "after"
              ? "Check-in ended 6 hours after the meeting"
              : "This meeting is closed, so check-in is over",
      };
  }
}

import Link from "next/link";
import { CalendarCheck, MapPin, Monitor } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";
import { meetingDateParts, formatMeetingTimeRange } from "~/lib/governance/meeting-dates";
import {
  hasInPersonComponent,
  meetingTypeLabel,
} from "~/lib/governance/meetings";

type Item = RouterOutputs["governance"]["meeting"]["list"][number];

function placeLine(item: Item): string {
  if (!hasInPersonComponent(item.type)) return meetingTypeLabel(item.type);
  const place = item.locationName ?? item.address;
  return place
    ? `${meetingTypeLabel(item.type)}: ${place}`
    : meetingTypeLabel(item.type);
}

function registrationLine(item: Item): string | null {
  if (item.viewerRegistered) return "You are registered";
  if (item.timing !== "upcoming") return null;
  switch (item.availability) {
    case "open":
      return item.capacity === null
        ? "Registration open"
        : `Registration open, ${Math.max(0, item.capacity - item.registrationsCount)} places left`;
    case "full":
      return "Full";
    default:
      return null;
  }
}

export function MeetingList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-border divide-y rounded-lg border">
      {items.map((item) => {
        const { month, day } = meetingDateParts(item.startsAt);
        const registration = registrationLine(item);
        const PlaceIcon = hasInPersonComponent(item.type) ? MapPin : Monitor;
        return (
          <li key={item.id} className="flex gap-4 p-4 sm:gap-5 sm:p-5">
            <div
              className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-md border"
              aria-hidden
            >
              <span className="text-muted-foreground text-sm">{month}</span>
              <span className="text-xl font-semibold tabular-nums">{day}</span>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h3 className="text-lg font-semibold">
                <Link
                  href={`/governance/meetings/${item.id}`}
                  className="hover:text-primary underline-offset-2 hover:underline"
                >
                  {item.title}
                </Link>
              </h3>
              <p className="text-sm">
                {formatMeetingTimeRange(item.startsAt, item.endsAt)}
                {item.timing === "ongoing" && (
                  <span className="font-medium"> (happening now)</span>
                )}
              </p>
              <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1">
                  <PlaceIcon className="size-4" aria-hidden />
                  {placeLine(item)}
                </span>
                {item.process && <span>{item.process.title}</span>}
                {registration && (
                  <span className="text-foreground inline-flex items-center gap-1 font-medium">
                    <CalendarCheck className="size-4" aria-hidden />
                    {registration}
                  </span>
                )}
                {item.closedAt && <span>Minutes available</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

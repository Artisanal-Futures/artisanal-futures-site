import { CalendarPlus } from "lucide-react";

import { formatIcsDate } from "~/lib/governance/ics";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";

type Props = {
  meetingId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  pageUrl: string;
};

/** Public calendar links. The online join link is never included. */
export function AddToCalendar({
  meetingId,
  title,
  startsAt,
  endsAt,
  location,
  pageUrl,
}: Props) {
  const google = new URL("https://calendar.google.com/calendar/render");
  google.searchParams.set("action", "TEMPLATE");
  google.searchParams.set("text", title);
  google.searchParams.set(
    "dates",
    `${formatIcsDate(startsAt)}/${formatIcsDate(endsAt)}`,
  );
  google.searchParams.set("details", `Meeting details: ${pageUrl}`);
  if (location) google.searchParams.set("location", location);

  const linkClass = cn(
    buttonVariants({ variant: "outline" }),
    "h-11 w-full justify-start",
  );

  return (
    <div className="space-y-2">
      <a
        href={`/governance/meetings/${meetingId}/calendar.ics`}
        download
        className={linkClass}
      >
        <CalendarPlus className="mr-2 size-4" aria-hidden />
        Download calendar file
      </a>
      <a
        href={google.toString()}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        <CalendarPlus className="mr-2 size-4" aria-hidden />
        Add to Google Calendar
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}

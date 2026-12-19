import Link from "next/link";

import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";

export const metadata = { title: "Check-in" };

export default async function GovernanceCheckInPage() {
  await requireStaff();
  const meetings = await api.governance.checkIn.meetings();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Check-in" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Check-in</h1>
            <p>Choose the meeting you are working the door for.</p>
          </div>
        </div>
        {meetings.length === 0 ? (
          <p className="text-muted-foreground py-6 text-sm">
            No upcoming meetings take registrations. Publish a meeting with
            registration turned on and it will show up here.
          </p>
        ) : (
          <ul className="divide-border border-border max-w-3xl divide-y rounded-md border">
            {meetings.map((meeting) => (
              <li key={meeting.id}>
                <Link
                  href={`/admin/governance/check-in/${meeting.id}`}
                  className="hover:bg-muted focus-visible:ring-ring flex min-h-14 flex-col gap-1 px-4 py-3 focus-visible:ring-2 focus-visible:outline-none"
                >
                  <span className="font-medium">{meeting.title}</span>
                  <span className="text-muted-foreground text-sm">
                    {formatGovernanceDateTime(meeting.startsAt)}
                    {meeting.locationName ? `, ${meeting.locationName}` : ""}
                  </span>
                  <span className="text-sm">
                    {meeting.checkedInCount} of {meeting.registrationsCount}{" "}
                    checked in
                    {meeting.checkInOpen
                      ? ""
                      : ". Check-in opens 2 hours before the start."}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

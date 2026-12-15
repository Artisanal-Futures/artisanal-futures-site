import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { api } from "~/trpc/server";

import { MeetingForm } from "../_components/meeting-form";
import { MeetingStatusPanel } from "../_components/meeting-status-panel";
import { RegistrationsTable } from "../_components/registrations-table";
import { TrailHeader } from "../../../_components/trail-header";
import { requireAdmin } from "../../../_lib/require-admin";

type Props = {
  params: Promise<{ id: string }>;
};

const getMeeting = cache((id: string) =>
  api.governance.meeting.adminGet({ id }),
);

export default async function EditGovernanceMeetingPage({ params }: Props) {
  await requireAdmin();
  const { id } = await params;
  const meeting = await getMeeting(id);
  if (!meeting) notFound();

  const [processes, registrations] = await Promise.all([
    api.governance.process.adminList(),
    meeting.registrationsEnabled || meeting.registrationsCount > 0
      ? api.governance.meeting.registrations({ id: meeting.id })
      : Promise.resolve(null),
  ]);

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Meetings", href: "/admin/governance/meetings" },
          { label: meeting.title },
        ]}
      />
      <MeetingForm
        key={meeting.updatedAt.toISOString()}
        initialData={meeting}
        processes={processes.map((p) => ({ id: p.id, title: p.title }))}
        aside={
          <>
            {meeting.hiddenAt && (
              <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                Hidden by moderators. Only staff can see this meeting.{" "}
                <Link
                  href="/admin/governance/moderation?status=hidden"
                  className="underline underline-offset-2"
                >
                  Review in moderation
                </Link>
              </p>
            )}
            <MeetingStatusPanel
              meetingId={meeting.id}
              publishedAt={meeting.publishedAt}
              closedAt={meeting.closedAt}
              startsAt={meeting.startsAt}
              registrationsCount={meeting.registrationsCount}
            />
            {registrations && (
              <RegistrationsTable
                registrations={registrations}
                capacity={meeting.capacity}
              />
            )}
          </>
        }
      />
    </>
  );
}

export const generateMetadata = async ({ params }: Props) => {
  const { id } = await params;
  const meeting = await getMeeting(id).catch(() => null);
  return { title: meeting ? `Edit ${meeting.title}` : "Meeting not found" };
};

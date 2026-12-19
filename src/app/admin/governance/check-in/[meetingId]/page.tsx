import { notFound } from "next/navigation";

import { api } from "~/trpc/server";

import { CheckInDoor } from "../_components/check-in-door";
import { TrailHeader } from "../../../_components/trail-header";
import { requireStaff } from "../../../_lib/require-staff";

type Props = {
  params: Promise<{ meetingId: string }>;
};

export const metadata = { title: "Check-in" };

export default async function GovernanceCheckInMeetingPage({ params }: Props) {
  await requireStaff();
  const { meetingId } = await params;
  const roster = await api.governance.checkIn
    .roster({ meetingId })
    .catch(() => null);
  if (!roster) notFound();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Check-in", href: "/admin/governance/check-in" },
          { label: roster.meeting.title },
        ]}
      />
      <CheckInDoor meetingId={meetingId} initialRoster={roster} />
    </>
  );
}

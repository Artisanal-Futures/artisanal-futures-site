import { notFound, redirect } from "next/navigation";

import { api } from "~/trpc/server";

import { CloseMeetingForm } from "../../_components/close-meeting-form";
import { TrailHeader } from "../../../../_components/trail-header";
import { requireAdmin } from "../../../../_lib/require-admin";

type Props = {
  params: Promise<{ id: string }>;
};

export const metadata = { title: "Close meeting" };

export default async function CloseGovernanceMeetingPage({ params }: Props) {
  await requireAdmin();
  const { id } = await params;
  const meeting = await api.governance.meeting.adminGet({ id });
  if (!meeting) notFound();
  if (meeting.startsAt.getTime() > Date.now()) {
    redirect(`/admin/governance/meetings/${meeting.id}`);
  }

  const [proposals, roster] = await Promise.all([
    api.governance.meeting.linkableProposals({ processId: meeting.processId }),
    meeting.registrationsEnabled || meeting.registrationsCount > 0
      ? api.governance.checkIn.roster({ meetingId: meeting.id })
      : Promise.resolve(null),
  ]);
  const checkInCount =
    roster && roster.checkedInCount > 0 ? roster.checkedInCount : null;

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Meetings", href: "/admin/governance/meetings" },
          {
            label: meeting.title,
            href: `/admin/governance/meetings/${meeting.id}`,
          },
          { label: meeting.closedAt ? "Closing report" : "Close" },
        ]}
      />
      <CloseMeetingForm
        meeting={{
          id: meeting.id,
          title: meeting.title,
          processId: meeting.processId,
          closedAt: meeting.closedAt,
          minutes: meeting.minutes,
          attendeesCount: meeting.attendeesCount ?? checkInCount,
          attendeesFromCheckIns:
            meeting.attendeesCount === null && checkInCount !== null,
          contributingOrganizations: meeting.contributingOrganizations,
          linkedProposalIds: meeting.linkedProposals.map((p) => p.id),
        }}
        proposals={proposals}
      />
    </>
  );
}

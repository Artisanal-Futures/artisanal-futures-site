import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireAdmin } from "../../_lib/require-admin";
import { MeetingsClient } from "./_components/meetings-client";

export const metadata = {
  title: "Governance meetings",
};

export default async function AdminGovernanceMeetingsPage() {
  await requireAdmin();
  const meetings = await api.governance.meeting.adminList();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Meetings" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Meetings</h1>
            <p>
              Assemblies and working sessions. New meetings start as drafts
              until you publish them.
            </p>
          </div>
        </div>
        <MeetingsClient meetings={meetings} />
      </div>
    </>
  );
}

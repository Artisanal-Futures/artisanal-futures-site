import { api } from "~/trpc/server";

import { MeetingForm } from "../_components/meeting-form";
import { TrailHeader } from "../../../_components/trail-header";
import { requireAdmin } from "../../../_lib/require-admin";

export const metadata = {
  title: "New meeting",
};

export default async function NewGovernanceMeetingPage() {
  await requireAdmin();
  const processes = await api.governance.process.adminList();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Meetings", href: "/admin/governance/meetings" },
          { label: "New meeting" },
        ]}
      />
      <MeetingForm
        initialData={null}
        processes={processes.map((p) => ({ id: p.id, title: p.title }))}
      />
    </>
  );
}

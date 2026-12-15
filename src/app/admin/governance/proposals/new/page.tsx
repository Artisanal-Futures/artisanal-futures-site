import { api } from "~/trpc/server";

import { TrailHeader } from "../../../_components/trail-header";
import { requireAdmin } from "../../../_lib/require-admin";
import { OfficialProposalForm } from "../_components/official-proposal-form";

export const metadata = { title: "New official proposal" };

type Props = {
  searchParams: Promise<{ process?: string; meeting?: string }>;
};

const OPEN_PHASES = new Set(["COLLECTING", "SUPPORTING", "EVALUATING"]);

export default async function NewOfficialProposalPage({ searchParams }: Props) {
  await requireAdmin();
  const { process: processParam, meeting: meetingId } = await searchParams;
  const [all, meetingRow] = await Promise.all([
    api.governance.process.adminList(),
    meetingId ? api.governance.meeting.adminGet({ id: meetingId }) : null,
  ]);
  const meeting = meetingRow
    ? { id: meetingRow.id, title: meetingRow.title }
    : null;
  const process = processParam ?? meetingRow?.processId ?? undefined;
  const processes = all.filter(
    (p) => OPEN_PHASES.has(p.phase) && p.officialProposalsEnabled,
  );

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Proposals", href: "/admin/governance/proposals" },
          { label: "New official proposal" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>New official proposal</h1>
            <p>
              Official proposals come from the organization rather than a
              member. They are published right away.
            </p>
          </div>
        </div>
        <div className="py-4">
          <OfficialProposalForm
            processes={processes}
            initialProcessId={
              processes.some((p) => p.id === process) ? process! : null
            }
            meeting={meeting}
          />
        </div>
      </div>
    </>
  );
}

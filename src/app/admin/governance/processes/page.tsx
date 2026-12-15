import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireAdmin } from "../../_lib/require-admin";
import { ProcessClient } from "./_components/process-client";

export const metadata = {
  title: "Governance processes",
};

export default async function AdminGovernanceProcessesPage() {
  await requireAdmin();
  const processes = await api.governance.process.adminList();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Processes" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Processes</h1>
            <p>
              Each process groups proposals and meetings around one decision and
              moves through phases.
            </p>
          </div>
        </div>
        <ProcessClient processes={processes} />
      </div>
    </>
  );
}

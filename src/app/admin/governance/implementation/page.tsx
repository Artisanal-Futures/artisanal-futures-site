import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { ImplementationClient } from "./_components/implementation-client";

export const metadata = { title: "Governance implementation" };

export default async function AdminGovernanceImplementationPage() {
  await requireStaff();
  const rows = await api.governance.implementation.adminList();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Implementation" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Implementation</h1>
            <p>
              Track how accepted proposals are being carried out. Open a
              proposal to post an update.
            </p>
          </div>
        </div>
        <ImplementationClient rows={rows} />
      </div>
    </>
  );
}

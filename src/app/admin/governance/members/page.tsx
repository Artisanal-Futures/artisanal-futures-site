import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { MembersClient } from "./_components/members-client";

export const metadata = { title: "Blocked members" };

export default async function AdminBlockedMembersPage() {
  await requireStaff();
  const rows = await api.governance.block.list();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Blocked members" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Blocked members</h1>
            <p>
              Blocked members can still sign in and use the marketplace, but
              cannot take part in governance. Their proposals and comments are
              hidden until you unblock them.
            </p>
          </div>
        </div>
        <MembersClient rows={rows} />
      </div>
    </>
  );
}

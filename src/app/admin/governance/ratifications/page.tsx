import { RATIFICATION_STATUSES } from "~/lib/governance/ratification";
import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { RatificationsClient } from "./_components/ratifications-client";

export const metadata = { title: "Member votes" };

type Props = {
  searchParams: Promise<{ page?: string; status?: string }>;
};

export default async function AdminGovernanceRatificationsPage({
  searchParams,
}: Props) {
  await requireStaff();
  const sp = await searchParams;
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const status = RATIFICATION_STATUSES.find((s) => s === sp.status);

  const result = await api.governance.ratification.adminList({ page, status });

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Member votes" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Member votes</h1>
            <p>
              Secret votes on accepted proposals. Open a proposal to start or
              cancel a vote.
            </p>
          </div>
        </div>
        <RatificationsClient {...result} status={status} />
      </div>
    </>
  );
}

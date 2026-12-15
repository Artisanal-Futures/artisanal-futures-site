import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { ActivityClient } from "./_components/activity-client";

export const metadata = { title: "Governance activity" };

const GROUPS = [
  "process",
  "meeting",
  "proposal",
  "moderation",
  "member",
  "implementation",
] as const;

type Props = {
  searchParams: Promise<{
    page?: string;
    group?: string;
    actor?: string;
    targetId?: string;
  }>;
};

export default async function AdminGovernanceActivityPage({
  searchParams,
}: Props) {
  await requireStaff();
  const sp = await searchParams;
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const group = GROUPS.find((g) => g === sp.group);
  const actorId = sp.actor?.trim() === "" ? undefined : sp.actor;
  const targetId = sp.targetId?.trim() === "" ? undefined : sp.targetId;

  const [result, actors] = await Promise.all([
    api.governance.activity.list({ page, group, actorId, targetId }),
    api.governance.activity.actors(),
  ]);

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Activity" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Activity</h1>
            <p>A record of what staff and the system changed in governance.</p>
          </div>
        </div>
        <ActivityClient
          {...result}
          actors={actors}
          group={group}
          actorId={actorId}
          targetId={targetId}
        />
      </div>
    </>
  );
}

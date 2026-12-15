import Link from "next/link";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { ProposalsClient } from "./_components/proposals-client";

export const metadata = { title: "Governance proposals" };

type Props = {
  searchParams: Promise<{ assigned?: string }>;
};

export default async function AdminGovernanceProposalsPage({
  searchParams,
}: Props) {
  const session = await requireStaff();
  const { assigned } = await searchParams;
  const assignedToMe = assigned === "me";
  const rows = await api.governance.valuation.list({ assignedToMe });

  const tabClass = (active: boolean) =>
    cn(
      "inline-flex h-11 items-center border-b-2 px-3 text-sm font-medium",
      active
        ? "border-primary text-foreground"
        : "text-muted-foreground hover:text-foreground border-transparent",
    );

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Proposals" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Proposals</h1>
            <p>
              Assign evaluators, keep notes and prepare answers. Administrators
              publish final answers.
            </p>
          </div>
        </div>
        <nav aria-label="Proposal views" className="flex gap-2 border-b">
          <Link
            href="/admin/governance/proposals"
            className={tabClass(!assignedToMe)}
            aria-current={!assignedToMe ? "page" : undefined}
          >
            All proposals
          </Link>
          <Link
            href="/admin/governance/proposals?assigned=me"
            className={tabClass(assignedToMe)}
            aria-current={assignedToMe ? "page" : undefined}
          >
            Assigned to me
          </Link>
        </nav>
        <ProposalsClient
          rows={rows}
          isAdmin={session.user.role === "ADMIN"}
        />
      </div>
    </>
  );
}

import { ProcessForm } from "../_components/process-form";
import { TrailHeader } from "../../../_components/trail-header";
import { requireAdmin } from "../../../_lib/require-admin";

export const metadata = {
  title: "New process",
};

export default async function NewGovernanceProcessPage() {
  await requireAdmin();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Processes", href: "/admin/governance/processes" },
          { label: "New process" },
        ]}
      />
      <ProcessForm initialData={null} />
    </>
  );
}

import { cache } from "react";
import { notFound } from "next/navigation";

import { api } from "~/trpc/server";

import { PhasePanel } from "../_components/phase-panel";
import { ProcessCategories } from "../_components/process-categories";
import { ProcessForm } from "../_components/process-form";
import { TrailHeader } from "../../../_components/trail-header";
import { requireAdmin } from "../../../_lib/require-admin";

type Props = {
  params: Promise<{ id: string }>;
};

const getProcess = cache((id: string) =>
  api.governance.process.adminGet({ id }),
);

export default async function EditGovernanceProcessPage({ params }: Props) {
  await requireAdmin();
  const { id } = await params;
  const process = await getProcess(id);
  if (!process) notFound();

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Processes", href: "/admin/governance/processes" },
          { label: process.title },
        ]}
      />
      <ProcessForm
        key={process.updatedAt.toISOString()}
        initialData={process}
        aside={
          <>
            <PhasePanel
              processId={process.id}
              phase={process.phase}
              publishedCount={process.publishedCount}
            />
            <ProcessCategories
              processId={process.id}
              categories={process.categories}
            />
          </>
        }
      />
    </>
  );
}

export const generateMetadata = async ({ params }: Props) => {
  const { id } = await params;
  const process = await getProcess(id).catch(() => null);
  return { title: process ? `Edit ${process.title}` : "Process not found" };
};

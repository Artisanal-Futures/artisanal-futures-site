import { notFound, redirect } from "next/navigation";

import { api } from "~/trpc/server";

import { AttachmentsField } from "../../_components/attachments-field";
import { EditProposalForm } from "../../_components/draft-forms";
import { getProposal } from "../../_lib/load-proposal";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Edit proposal", robots: { index: false } };

export default async function EditProposalPage({ params }: Props) {
  const { id } = await params;
  const data = await getProposal(id);
  if (!data?.viewer.isAuthor) notFound();
  if (!data.proposal.publishedAt) {
    redirect(`/governance/proposals/${id}/complete`);
  }
  if (!data.abilities.edit.ok) redirect(`/governance/proposals/${id}`);

  const categories = await api.governance.category.list({
    processId: data.process.id,
  });

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Edit proposal</h1>
          {data.proposal.reference && (
            <p className="description">{data.proposal.reference}</p>
          )}
        </div>
      </header>
      <section className="site-section space-y-10">
        <EditProposalForm
          proposal={{
            id: data.proposal.id,
            title: data.proposal.title,
            body: data.proposal.body,
            categoryId: data.proposal.category?.id ?? null,
            version: data.proposal.version,
          }}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          maxChars={data.process.proposalBodyMaxChars}
        />
        {!data.proposal.isEmendation && (
          <div className="max-w-3xl border-t pt-8">
            <AttachmentsField proposalId={data.proposal.id} />
          </div>
        )}
      </section>
    </>
  );
}

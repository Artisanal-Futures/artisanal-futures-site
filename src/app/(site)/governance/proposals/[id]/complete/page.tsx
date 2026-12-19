import { api } from "~/trpc/server";

import { CompleteDraftForm } from "../../_components/draft-forms";
import { WizardSteps } from "../../_components/wizard-steps";
import { loadDraft } from "../../_lib/load-proposal";

type Props = { params: Promise<{ id: string }> };

export const metadata = {
  title: "Complete your proposal",
  robots: { index: false },
};

export default async function CompleteProposalPage({ params }: Props) {
  const { id } = await params;
  const { proposal, process } = await loadDraft(id);
  const categories = await api.governance.category.list({
    processId: process.id,
  });

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Complete your proposal</h1>
          <p className="description">
            Review the text and choose a category. You can preview it before
            publishing.
          </p>
        </div>
      </header>
      <section className="site-section space-y-8">
        <WizardSteps current="Complete" />
        <CompleteDraftForm
          draft={{
            id: proposal.id,
            title: proposal.title,
            body: proposal.body,
            categoryId: proposal.category?.id ?? null,
          }}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          maxChars={process.proposalBodyMaxChars}
        />
      </section>
    </>
  );
}

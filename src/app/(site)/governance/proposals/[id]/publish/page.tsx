import { AttachmentsList } from "../../_components/attachments-list";
import { PublishDraftActions } from "../../_components/draft-forms";
import { PlainTextBody } from "../../_components/plain-text-body";
import { WizardSteps } from "../../_components/wizard-steps";
import { loadDraft } from "../../_lib/load-proposal";

type Props = { params: Promise<{ id: string }> };

export const metadata = {
  title: "Publish your proposal",
  robots: { index: false },
};

export default async function PublishProposalPage({ params }: Props) {
  const { id } = await params;
  const { proposal, process } = await loadDraft(id);

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Publish your proposal</h1>
          <p className="description">
            This is how your proposal will look. Once published it gets a
            reference number in {process.title}.
          </p>
        </div>
      </header>
      <section className="site-section space-y-8">
        <WizardSteps current="Publish" />
        <article className="max-w-3xl space-y-4 rounded-lg border p-6">
          <h2 className="text-2xl font-semibold">{proposal.title}</h2>
          {proposal.category && (
            <p className="text-muted-foreground text-sm">
              Category: {proposal.category.name}
            </p>
          )}
          <PlainTextBody body={proposal.body} />
          <AttachmentsList proposalId={proposal.id} headingAs="h3" />
        </article>
        <PublishDraftActions id={proposal.id} />
      </section>
    </>
  );
}

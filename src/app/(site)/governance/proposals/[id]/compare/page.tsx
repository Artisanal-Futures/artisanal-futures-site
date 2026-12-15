import Link from "next/link";
import { redirect } from "next/navigation";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";

import { WizardSteps } from "../../_components/wizard-steps";
import { loadDraft } from "../../_lib/load-proposal";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Similar proposals", robots: { index: false } };

export default async function CompareProposalPage({ params }: Props) {
  const { id } = await params;
  const { proposal, process } = await loadDraft(id);

  const similar = await api.governance.proposal.similar({
    processId: process.id,
    title: proposal.title,
    body: proposal.body,
    excludeId: proposal.id,
  });
  if (similar.length === 0) {
    redirect(`/governance/proposals/${id}/complete`);
  }

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Similar proposals</h1>
          <p className="description">
            These proposals look like yours. If one already covers your idea,
            consider supporting or commenting on it instead.
          </p>
        </div>
      </header>
      <section className="site-section space-y-8">
        <WizardSteps current="Compare" />
        <ul className="divide-border max-w-3xl divide-y rounded-lg border">
          {similar.map((p) => (
            <li key={p.id} className="space-y-1 p-5">
              <span className="text-muted-foreground font-mono text-sm">
                {p.reference}
              </span>
              <h2 className="text-lg font-semibold">
                <Link
                  href={`/governance/proposals/${p.id}`}
                  target="_blank"
                  className="hover:text-primary underline-offset-2 hover:underline"
                >
                  {p.title}
                  <span className="sr-only"> (opens in a new tab)</span>
                </Link>
              </h2>
              <p className="text-foreground/80 text-sm">{p.excerpt}</p>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/governance/proposals/${id}/complete`}
            className={cn(buttonVariants(), "h-11")}
          >
            My proposal is different, continue
          </Link>
        </div>
      </section>
    </>
  );
}

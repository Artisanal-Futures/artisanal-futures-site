import Link from "next/link";
import { redirect } from "next/navigation";

import { phaseLabel } from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { getSession } from "~/server/better-auth/server";
import { api } from "~/trpc/server";

import { NewProposalForm } from "../_components/draft-forms";
import { WizardSteps } from "../_components/wizard-steps";

type Props = {
  searchParams: Promise<{ process?: string | string[] }>;
};

export async function generateMetadata() {
  return buildPageMetadata({
    title: "New proposal",
    path: "/governance/proposals/new",
    noIndex: true,
  });
}

export default async function NewProposalPage({ searchParams }: Props) {
  const { process: rawProcess } = await searchParams;
  const processSlug = Array.isArray(rawProcess) ? rawProcess[0] : rawProcess;
  const selfHref = `/governance/proposals/new${
    processSlug ? `?process=${encodeURIComponent(processSlug)}` : ""
  }`;

  const session = await getSession();
  if (!session) {
    redirect(`/auth/sign-in?callbackUrl=${encodeURIComponent(selfHref)}`);
  }

  const ctx = await api.governance.proposal.newContext({
    process: processSlug,
  });

  if (ctx.process && ctx.draftId) {
    redirect(`/governance/proposals/${ctx.draftId}/complete`);
  }

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={
              ctx.process
                ? `/governance/proposals?process=${ctx.process.slug}`
                : "/governance/proposals"
            }
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Proposals
          </Link>
          <h1>New proposal</h1>
          {ctx.process && (
            <p className="description">{ctx.process.title}</p>
          )}
        </div>
      </header>

      <section className="site-section space-y-8">
        {!ctx.process ? (
          <div className="space-y-4">
            <p>Choose the process this proposal belongs to.</p>
            <ul className="divide-border divide-y rounded-lg border">
              {ctx.processes.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/governance/proposals/new?process=${p.slug}`}
                    className="hover:bg-accent flex flex-col gap-1 p-5"
                  >
                    <span className="text-lg font-semibold">{p.title}</span>
                    <span className="text-muted-foreground text-sm">
                      {phaseLabel(p.phase)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : !ctx.ability.ok ? (
          <div className="max-w-2xl space-y-4">
            <p className="text-lg">{ctx.ability.message}</p>
            <Link
              href={`/governance/proposals?process=${ctx.process.slug}`}
              className="text-primary underline underline-offset-2"
            >
              Back to proposals
            </Link>
          </div>
        ) : (
          <>
            <WizardSteps current="Create" />
            <NewProposalForm
              processId={ctx.process.id}
              categories={ctx.categories}
              maxChars={ctx.process.proposalBodyMaxChars}
            />
          </>
        )}
      </section>
    </>
  );
}

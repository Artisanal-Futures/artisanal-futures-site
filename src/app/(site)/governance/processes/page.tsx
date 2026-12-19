import Link from "next/link";
import { redirect } from "next/navigation";

import { phaseLabel } from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

export async function generateMetadata() {
  return buildPageMetadata({
    title: "Governance processes",
    description:
      "Participatory processes where Artisanal Futures members propose, support and decide.",
    path: "/governance/processes",
  });
}

export default async function GovernanceProcessesPage() {
  const processes = await api.governance.process.listPublic();
  if (processes.length === 1) {
    redirect(`/governance/processes/${processes[0]!.slug}`);
  }

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Processes</h1>
          <p className="description">
            Each process gathers proposals around one decision and moves through
            phases: collecting, supporting, evaluating and results.
          </p>
        </div>
      </header>

      <section className="site-section">
        {processes.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No open processes yet</EmptyTitle>
              <EmptyDescription>
                When a new process opens, it will appear here.{" "}
                <Link href="/governance" className="underline">
                  Back to governance
                </Link>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="divide-y rounded-lg border">
            {processes.map((process) => (
              <li key={process.id}>
                <Link
                  href={`/governance/processes/${process.slug}`}
                  className="hover:bg-accent/50 focus-visible:ring-ring block p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none sm:p-6"
                >
                  <h2 className="text-xl font-semibold">{process.title}</h2>
                  {process.subtitle && (
                    <p className="text-foreground/80">{process.subtitle}</p>
                  )}
                  <p className="text-muted-foreground mt-1 text-sm">
                    {phaseLabel(process.phase)} · {process._count.proposals}{" "}
                    {process._count.proposals === 1 ? "proposal" : "proposals"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

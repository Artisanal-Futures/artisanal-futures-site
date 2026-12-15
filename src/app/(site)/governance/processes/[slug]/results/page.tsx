import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";

import {
  ImplementationProgress,
  ImplementationStatusBadge,
} from "../../../proposals/_components/implementation-status";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  try {
    return await api.governance.implementation.listForProcess({
      processSlug: slug,
    });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const data = await load(slug);
  return buildPageMetadata({
    title: data ? `Results: ${data.process.title}` : "Results not found",
    path: `/governance/processes/${slug}/results`,
  });
}

export default async function GovernanceResultsPage({ params }: Props) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data?.visible) notFound();

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={`/governance/processes/${data.process.slug}`}
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            {data.process.title}
          </Link>
          <h1>Results</h1>
          <p className="description">
            Accepted proposals and how far along each one is.
          </p>
        </div>
      </header>

      <section className="site-section">
        {data.items.length === 0 ? (
          <p className="text-muted-foreground">
            No proposals have been accepted yet.
          </p>
        ) : (
          <ul className="divide-border max-w-3xl divide-y">
            {data.items.map((item) => (
              <li key={item.proposalId} className="space-y-3 py-5">
                <div className="space-y-1">
                  <p className="text-muted-foreground font-mono text-sm">
                    {item.reference}
                  </p>
                  <Link
                    href={`/governance/proposals/${item.proposalId}`}
                    className="inline-flex min-h-11 items-center text-lg font-medium underline-offset-2 hover:underline"
                  >
                    {item.title}
                  </Link>
                </div>
                <ImplementationStatusBadge status={item.status} />
                <ImplementationProgress progress={item.progress} />
                {item.lastUpdate && (
                  <p className="text-foreground/80 text-sm">
                    Latest update: {item.lastUpdate.excerpt}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import { formatGovernanceDate } from "~/lib/governance/dates";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";

import { getProposal } from "../../_lib/load-proposal";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const data = await getProposal(id);
  return buildPageMetadata({
    title: data
      ? `Version history: ${data.proposal.title}`
      : "Proposal not found",
    path: `/governance/proposals/${id}/versions`,
    noIndex: true,
  });
}

export default async function ProposalVersionsPage({ params }: Props) {
  const { id } = await params;
  const data = await getProposal(id);
  if (!data) notFound();

  let versions;
  try {
    versions = await api.governance.version.list({ proposalId: id });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const newestFirst = [...versions].sort((a, b) => b.number - a.number);

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={`/governance/proposals/${id}`}
            className="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center text-sm underline-offset-2 hover:underline"
          >
            Back to {data.proposal.title}
          </Link>
          <h1>Version history</h1>
          <p className="description">
            Every published version of this proposal. Select one to see what
            changed.
          </p>
        </div>
      </header>
      <section className="site-section">
        {newestFirst.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            This proposal has no published versions yet.
          </p>
        ) : (
          <ol className="divide-border max-w-3xl divide-y rounded-lg border">
            {newestFirst.map((v) => (
              <li key={v.number}>
                <Link
                  href={`/governance/proposals/${id}/versions/${v.number}`}
                  className="hover:bg-muted flex min-h-11 flex-col gap-1 p-4"
                >
                  <span className="font-medium">Version {v.number}</span>
                  <span className="text-muted-foreground text-sm">
                    {formatGovernanceDate(v.createdAt)}, {v.sourceLabel}
                    {v.authorName && `, by ${v.authorName}`}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

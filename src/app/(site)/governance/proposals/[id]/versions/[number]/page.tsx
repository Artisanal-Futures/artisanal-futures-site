import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import { formatGovernanceDate } from "~/lib/governance/dates";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";

import { AmendmentDiff } from "../../../_components/diff-view";
import { PlainTextBody } from "../../../_components/plain-text-body";

type Props = { params: Promise<{ id: string; number: string }> };

async function loadVersion(id: string, rawNumber: string) {
  const number = Number(rawNumber);
  if (!Number.isInteger(number) || number < 1) return null;
  try {
    return await api.governance.version.get({ proposalId: id, number });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  const { id, number } = await params;
  const data = await loadVersion(id, number);
  return buildPageMetadata({
    title: data
      ? `Version ${data.version.number}: ${data.version.title}`
      : "Version not found",
    path: `/governance/proposals/${id}/versions/${number}`,
    noIndex: true,
  });
}

export default async function ProposalVersionPage({ params }: Props) {
  const { id, number } = await params;
  const data = await loadVersion(id, number);
  if (!data) notFound();

  const { version, previous, total, numbers, categoryNames } = data;
  const index = numbers.indexOf(version.number);
  const prevNumber = index > 0 ? numbers[index - 1] : undefined;
  const nextNumber =
    index >= 0 && index < numbers.length - 1 ? numbers[index + 1] : undefined;
  const categoryChanged =
    previous !== null && previous.categoryId !== version.categoryId;
  const linkClass =
    "text-primary inline-flex h-11 items-center text-sm underline underline-offset-2";

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={`/governance/proposals/${id}/versions`}
            className="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center text-sm underline-offset-2 hover:underline"
          >
            Version history
          </Link>
          <h1>
            Version {version.number} of {total}
          </h1>
          <p className="text-muted-foreground text-sm">
            {version.sourceLabel}
            {version.authorName && `, by ${version.authorName}`},{" "}
            {formatGovernanceDate(version.createdAt)}
          </p>
        </div>
      </header>
      <section className="site-section space-y-6">
        {previous ? (
          <AmendmentDiff
            before={{ title: previous.title, body: previous.body }}
            after={{ title: version.title, body: version.body }}
          />
        ) : (
          <div className="max-w-3xl space-y-4">
            <p className="text-muted-foreground text-sm">
              This is the first version.
            </p>
            <h2 className="text-xl font-semibold">{version.title}</h2>
            <PlainTextBody body={version.body} />
          </div>
        )}

        {categoryChanged && (
          <p className="text-sm">
            Category changed from {categoryNames.before ?? "no category"} to{" "}
            {categoryNames.after ?? "no category"}.
          </p>
        )}

        <nav aria-label="Versions" className="flex flex-wrap gap-6">
          {prevNumber !== undefined && (
            <Link
              href={`/governance/proposals/${id}/versions/${prevNumber}`}
              className={linkClass}
            >
              Previous version
            </Link>
          )}
          {nextNumber !== undefined && (
            <Link
              href={`/governance/proposals/${id}/versions/${nextNumber}`}
              className={linkClass}
            >
              Next version
            </Link>
          )}
        </nav>
      </section>
    </>
  );
}

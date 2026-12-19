import Link from "next/link";
import { notFound } from "next/navigation";

import {
  formatGovernanceDate,
  formatGovernanceDateTime,
} from "~/lib/governance/dates";
import { phaseLabel } from "~/lib/governance/phase-rules";
import { api } from "~/trpc/server";
import { PlainTextBody } from "~/app/(site)/governance/proposals/_components/plain-text-body";

import { ImplementationPanel } from "../_components/implementation-panel";
import { RatificationPanel } from "../_components/ratification-panel";
import {
  AnswerPanel,
  NotesPanel,
  ValuatorsPanel,
} from "../_components/valuation-panels";
import { TrailHeader } from "../../../_components/trail-header";
import { requireStaff } from "../../../_lib/require-staff";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Evaluate proposal" };

export default async function AdminProposalPage({ params }: Props) {
  await requireStaff();
  const { id } = await params;
  const data = await api.governance.valuation.get({ proposalId: id });
  if (!data) notFound();
  const { proposal, process } = data;
  const implementation = await api.governance.implementation.adminGet({
    proposalId: proposal.id,
  });
  const ratification = proposal.isEmendation
    ? null
    : await api.governance.ratification.forProposal({
        proposalId: proposal.id,
      });
  const activity = await api.governance.activity.list({
    targetId: proposal.id,
    pageSize: 10,
  });

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Proposals", href: "/admin/governance/proposals" },
          { label: proposal.reference },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <p className="text-muted-foreground font-mono text-sm">
              {proposal.reference}
            </p>
            <h1>{proposal.title}</h1>
            <p>
              {process.title}, {phaseLabel(process.phase)}.{" "}
              {proposal.isOfficial
                ? "Official proposal"
                : `By ${proposal.author.name ?? proposal.author.username ?? "a member"}`}
              {proposal.publishedAt &&
                `, published ${formatGovernanceDate(proposal.publishedAt)}`}
              . {proposal.supportsCount}{" "}
              {proposal.supportsCount === 1 ? "support" : "supports"},{" "}
              {proposal.commentsCount}{" "}
              {proposal.commentsCount === 1 ? "comment" : "comments"}.
            </p>
            <Link
              href={`/governance/proposals/${proposal.id}`}
              className="text-primary inline-flex h-11 items-center text-sm underline underline-offset-2"
            >
              View public page
            </Link>
            {proposal.hiddenAt && (
              <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                Hidden by moderators. Only staff can see this proposal.{" "}
                <Link
                  href="/admin/governance/moderation?status=hidden"
                  className="underline underline-offset-2"
                >
                  Review in moderation
                </Link>
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-6 py-4 lg:grid-cols-[1fr_24rem]">
          <div className="space-y-6">
            <section
              aria-label="Proposal text"
              className="rounded-lg border p-5"
            >
              <PlainTextBody body={proposal.body} />
            </section>
            <AnswerPanel data={data} />
            {ratification && (
              <RatificationPanel
                proposalId={proposal.id}
                processId={process.id}
                initialData={ratification}
              />
            )}
            <ImplementationPanel
              proposalId={proposal.id}
              data={implementation}
            />
          </div>
          <div className="space-y-6">
            <ValuatorsPanel data={data} />
            <NotesPanel data={data} />
          </div>
        </div>

        <section aria-labelledby="proposal-activity" className="space-y-3 pb-8">
          <h2 id="proposal-activity" className="text-lg font-semibold">
            Activity
          </h2>
          {activity.items.length === 0 ? (
            <p className="text-muted-foreground text-sm">No activity yet.</p>
          ) : (
            <ul className="divide-border max-w-3xl divide-y text-sm">
              {activity.items.map((entry) => (
                <li key={entry.id} className="space-y-1 py-3">
                  <p>{entry.description}</p>
                  <p className="text-muted-foreground">
                    {formatGovernanceDateTime(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {activity.total > 0 && (
            <Link
              href={`/admin/governance/activity?targetId=${proposal.id}`}
              className="text-primary inline-flex h-11 items-center text-sm underline underline-offset-2"
            >
              See all activity
            </Link>
          )}
        </section>
      </div>
    </>
  );
}

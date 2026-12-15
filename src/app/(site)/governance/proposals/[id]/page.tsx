import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  formatGovernanceDate,
  formatGovernanceDateTime,
} from "~/lib/governance/dates";
import {
  displayState,
  formatCents,
  proposalStateLabel,
} from "~/lib/governance/display-state";
import { phaseLabel } from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";

import {
  AmendmentPanel,
  AmendmentSidebar,
} from "../_components/amendment-panel";
import { AmendmentStateBadge } from "../_components/amendment-state-badge";
import { AmendmentsSection } from "../_components/amendments-section";
import { AttachmentsList } from "../_components/attachments-list";
import { AuthorActions } from "../_components/author-actions";
import { ImplementationSection } from "../_components/implementation-section";
import { PlainTextBody } from "../_components/plain-text-body";
import { RatificationBadge } from "../_components/ratification-parts";
import { RatificationSection } from "../_components/ratification-section";
import { StateBadge } from "../_components/state-badge";
import { SupportWidget } from "../_components/support-widget";
import { getProposal } from "../_lib/load-proposal";
import { CommentsSection } from "../../_components/comments/comments-section";
import { EndorseButton } from "../../_components/endorse-button";
import { FollowButton } from "../../_components/follow-button";
import { ReportDialog } from "../../_components/report-dialog";
import { getReportStatus } from "../../_lib/report-status";
import { ProposalMeetings } from "../../meetings/_components/proposal-meetings";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const data = await getProposal(id);
  const published = !!data?.proposal.publishedAt;
  return buildPageMetadata({
    title: data && published ? data.proposal.title : "Proposal not found",
    description:
      data && published ? data.proposal.body.slice(0, 160) : undefined,
    path: `/governance/proposals/${id}`,
    noIndex: !published || !!data?.proposal.hiddenAt,
  });
}

function authorName(author: { name: string | null; username: string | null }) {
  return author.name ?? author.username ?? "Member";
}

export default async function ProposalPage({ params }: Props) {
  const { id } = await params;
  const data = await getProposal(id);
  if (!data) notFound();

  const { proposal, process, rules, viewer, abilities } = data;
  if (!proposal.publishedAt && viewer.isAuthor) {
    redirect(
      proposal.amendment
        ? `/governance/proposals/${proposal.amendment.amendableId}/amend`
        : `/governance/proposals/${id}/complete`,
    );
  }

  const reportStatus =
    proposal.publishedAt && viewer.signedIn
      ? await getReportStatus({ proposalId: proposal.id })
      : null;
  const state = displayState(proposal);
  const ratification =
    proposal.publishedAt && !proposal.isEmendation
      ? await api.governance.ratification.forProposal({
          proposalId: proposal.id,
        })
      : null;
  const returnTo = `/governance/proposals/${proposal.id}`;
  const signInHref = `/auth/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`;
  const hasAnswer = proposal.state !== "NOT_ANSWERED" && rules.answersVisible;
  const byline = proposal.meeting
    ? "Proposed in a meeting"
    : proposal.isOfficial
      ? "Official proposal"
      : `By ${authorName(proposal.author)}`;

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={`/governance/proposals?process=${process.slug}`}
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Proposals in {process.title}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            {proposal.reference && (
              <span className="text-muted-foreground font-mono text-sm">
                {proposal.reference}
              </span>
            )}
            {proposal.amendment ? (
              <>
                <span className="text-sm font-medium">Amendment</span>
                <AmendmentStateBadge state={proposal.amendment.state} />
              </>
            ) : (
              <>
                <StateBadge state={state} />
                {ratification?.standing && (
                  <RatificationBadge status={ratification.standing} />
                )}
              </>
            )}
            {proposal.category && (
              <span className="text-muted-foreground text-sm">
                {proposal.category.name}
              </span>
            )}
          </div>
          <h1>{proposal.title}</h1>
          <p className="text-muted-foreground text-sm">
            {byline}
            {proposal.publishedAt &&
              `, published ${formatGovernanceDate(proposal.publishedAt)}`}
            {proposal.editedAt && " (edited)"}
            {proposal.publishedAt && proposal.version > 1 && (
              <>
                {`. Version ${proposal.version} of ${proposal.version}. `}
                <Link
                  href={`/governance/proposals/${proposal.id}/versions`}
                  className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
                >
                  See version history
                </Link>
              </>
            )}
          </p>
          {proposal.hiddenAt && (
            <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              Hidden by moderators. Only staff can see this proposal.
            </p>
          )}
          {proposal.withdrawnAt && (
            <p className="w-fit rounded-md border px-3 py-2 text-sm">
              The author withdrew this{" "}
              {proposal.isEmendation ? "amendment" : "proposal"} on{" "}
              {formatGovernanceDate(proposal.withdrawnAt)}.
            </p>
          )}
        </div>
      </header>

      <section className="site-section grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-10">
          <PlainTextBody body={proposal.body} />

          <AttachmentsList proposalId={proposal.id} />

          {hasAnswer && (
            <div className="max-w-3xl space-y-3 border-l-4 border-l-current pl-5">
              <h2 className="text-xl font-semibold">
                {proposal.state === "EVALUATING"
                  ? "This proposal is being evaluated"
                  : `Answer: ${proposalStateLabel(proposal.state)}`}
              </h2>
              {proposal.answer && <PlainTextBody body={proposal.answer} />}
              {proposal.costCents !== null && (
                <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
                  <dt className="font-medium">Cost</dt>
                  <dd>{formatCents(proposal.costCents)}</dd>
                  {proposal.executionPeriod && (
                    <>
                      <dt className="font-medium">Execution period</dt>
                      <dd>{proposal.executionPeriod}</dd>
                    </>
                  )}
                  {proposal.costReport && (
                    <>
                      <dt className="font-medium">Cost report</dt>
                      <dd className="whitespace-pre-line">
                        {proposal.costReport}
                      </dd>
                    </>
                  )}
                </dl>
              )}
              {proposal.answerPublishedAt && (
                <p className="text-muted-foreground text-sm">
                  Updated {formatGovernanceDateTime(proposal.answerPublishedAt)}
                </p>
              )}
            </div>
          )}

          {ratification && (
            <RatificationSection
              proposalId={proposal.id}
              accepted={proposal.state === "ACCEPTED" && hasAnswer}
              initialData={ratification}
            />
          )}

          {proposal.publishedAt && !proposal.isEmendation && (
            <ImplementationSection proposalId={proposal.id} />
          )}

          {proposal.meeting && (
            <p className="text-sm">
              Came out of the meeting{" "}
              <Link
                href={`/governance/meetings/${proposal.meeting.id}`}
                className="text-primary underline underline-offset-2"
              >
                {proposal.meeting.title}
              </Link>
              .
            </p>
          )}

          {proposal.publishedAt && proposal.isEmendation && (
            <AmendmentPanel emendationId={proposal.id} />
          )}

          {proposal.publishedAt && !proposal.isEmendation && (
            <AmendmentsSection
              proposalId={proposal.id}
              amendmentsOpen={rules.createAmendments}
            />
          )}

          {proposal.publishedAt && (
            <CommentsSection
              target={{ proposalId: proposal.id }}
              returnTo={returnTo}
            />
          )}
        </div>

        <aside className="space-y-8" aria-label="Proposal actions">
          {proposal.publishedAt && proposal.isEmendation && (
            <AmendmentSidebar emendationId={proposal.id} />
          )}

          {!proposal.isEmendation && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Supports</h2>
              <SupportWidget
                proposalId={proposal.id}
                supportsOpen={rules.supports && !proposal.withdrawnAt}
                supportsCount={proposal.supportsCount}
                threshold={process.supportThreshold}
                thresholdProgress={data.thresholdProgress}
                supportLimit={process.supportLimitPerUser}
                supported={viewer.supported}
                remainingSupports={viewer.remainingSupports}
                signedIn={viewer.signedIn}
                canParticipate={viewer.canParticipate}
                support={abilities.support}
                unsupport={abilities.unsupport}
                signInHref={signInHref}
              />
              {!rules.supports && (
                <p className="text-muted-foreground text-sm">
                  {process.phase === "COLLECTING"
                    ? "Supporting opens in the next phase."
                    : `Supporting has closed. This process is in ${phaseLabel(
                        process.phase,
                      ).toLowerCase()}.`}
                </p>
              )}
            </div>
          )}

          {proposal.publishedAt &&
            (rules.endorsements || proposal.endorsementsCount > 0) && (
              <div className="space-y-3">
                <h2 className="text-lg font-semibold">Endorsements</h2>
                <EndorseButton
                  proposalId={proposal.id}
                  count={proposal.endorsementsCount}
                  endorsed={viewer.endorsed}
                  open={rules.endorsements && !proposal.withdrawnAt}
                  signedIn={viewer.signedIn}
                  ability={abilities.endorse}
                  signInHref={signInHref}
                />
              </div>
            )}

          {proposal.publishedAt && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Updates</h2>
              <p className="text-muted-foreground text-sm">
                Followers hear about answers, amendments and new comments.
              </p>
              <FollowButton
                target={{ proposalId: proposal.id }}
                initialFollowing={viewer.following}
                signedIn={viewer.signedIn}
                ability={abilities.follow}
                signInHref={signInHref}
                className="w-full"
              />
            </div>
          )}

          {viewer.isAuthor && (abilities.edit.ok || abilities.withdraw.ok) && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Your proposal</h2>
              <AuthorActions
                proposalId={proposal.id}
                canEdit={abilities.edit.ok}
                editRemainingMs={data.editRemainingMs}
                canWithdraw={abilities.withdraw.ok}
              />
            </div>
          )}

          {viewer.isAuthor &&
            !abilities.withdraw.ok &&
            abilities.withdraw.reason === "has_supports" && (
              <p className="text-muted-foreground text-sm">
                {abilities.withdraw.message}
              </p>
            )}

          <ProposalMeetings proposalId={proposal.id} />

          {reportStatus && (
            <ReportDialog
              target={{ proposalId: proposal.id }}
              noun="proposal"
              canReport={reportStatus.canReport}
              alreadyReported={reportStatus.alreadyReported}
              className="-ml-3"
            />
          )}
        </aside>
      </section>
    </>
  );
}

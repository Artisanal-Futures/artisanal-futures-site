import { cache } from "react";
import Link from "next/link";

import { formatGovernanceDate } from "~/lib/governance/dates";
import { api } from "~/trpc/server";

import { AmendmentActions } from "./amendment-actions";
import { AmendmentDiff } from "./diff-view";

const getAmendment = cache((emendationId: string) =>
  api.governance.amendment.forEmendation({ emendationId }),
);

/** Main-column block on an amendment's page: what it changes and its outcome. */
export async function AmendmentPanel({
  emendationId,
}: {
  emendationId: string;
}) {
  const data = await getAmendment(emendationId);
  const { amendment, amendable, emendation, promoted } = data;
  if (!amendable) {
    return (
      <div className="max-w-3xl space-y-6">
        <p className="text-base">
          This amendment changes a proposal that is no longer available.
        </p>
      </div>
    );
  }
  const amendableLink = (
    <Link
      href={`/governance/proposals/${amendable.id}`}
      className="text-primary underline underline-offset-2"
    >
      {amendable.reference ? `${amendable.reference}: ` : ""}
      {amendable.title}
    </Link>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-base">Amendment to {amendableLink}</p>

      {amendment.state === "EVALUATING" &&
        amendment.baseVersion != null &&
        amendable.version > amendment.baseVersion && (
          <p className="text-muted-foreground text-sm" role="status">
            The proposal changed after this amendment was written. Check the
            comparison before accepting.
          </p>
        )}

      {amendment.state === "ACCEPTED" ? (
        <p className="text-base">
          Accepted
          {amendment.reactedAt &&
            ` on ${formatGovernanceDate(amendment.reactedAt)}`}
          . The proposal now uses this text.
        </p>
      ) : (
        <section aria-labelledby="amendment-changes" className="space-y-3">
          <h2 id="amendment-changes" className="text-xl font-semibold">
            Proposed changes
          </h2>
          <AmendmentDiff before={amendable} after={emendation} />
        </section>
      )}

      {amendment.state === "EVALUATING" && !data.abilities.react.ok && (
        <p className="text-muted-foreground text-sm">
          {amendable.adminOwned
            ? "Waiting for the platform admins to respond."
            : "Waiting for the proposal's author to respond."}
        </p>
      )}

      {amendment.state === "REJECTED" && promoted && (
        <p className="text-base">
          The amender published this as a new proposal:{" "}
          <Link
            href={`/governance/proposals/${promoted.id}`}
            className="text-primary underline underline-offset-2"
          >
            {promoted.reference ?? "view proposal"}
          </Link>
          .
        </p>
      )}

      {amendment.state === "REJECTED" &&
        !promoted &&
        data.viewer.isAmender &&
        !data.abilities.promote.ok && (
          <p className="text-muted-foreground text-sm">
            {data.abilities.promote.message}
          </p>
        )}
    </div>
  );
}

/** Sidebar actions for an amendment; renders nothing when none apply. */
export async function AmendmentSidebar({
  emendationId,
}: {
  emendationId: string;
}) {
  const data = await getAmendment(emendationId);
  const { abilities } = data;
  if (!abilities.react.ok && !abilities.withdraw.ok && !abilities.promote.ok) {
    return null;
  }
  const heading = abilities.react.ok
    ? "Respond to this amendment"
    : "Your amendment";

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">{heading}</h2>
      <AmendmentActions
        emendationId={emendationId}
        amendableId={data.amendment.amendableId}
        amendableVersion={data.amendable?.version ?? null}
        canReact={abilities.react.ok}
        canWithdraw={abilities.withdraw.ok}
        canPromote={abilities.promote.ok}
      />
    </div>
  );
}

import Link from "next/link";

import { formatGovernanceDate } from "~/lib/governance/dates";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";

import { AmendmentStateBadge } from "./amendment-state-badge";

const QUIET_REASONS = new Set([
  "phase",
  "own_proposal",
  "already_answered",
  "is_emendation",
  "withdrawn",
  "hidden",
  "not_published",
]);

/** Amendments to a proposal, plus the way to propose one when allowed. */
export async function AmendmentsSection({
  proposalId,
  amendmentsOpen,
}: {
  proposalId: string;
  amendmentsOpen: boolean;
}) {
  const data = await api.governance.amendment.listForProposal({ proposalId });
  const { items, ability, draftEmendationId } = data;
  const amendHref = `/governance/proposals/${proposalId}/amend`;
  const signInHref = `/auth/sign-in?callbackUrl=${encodeURIComponent(amendHref)}`;

  const showSignIn = amendmentsOpen && !ability.ok && ability.reason === "sign_in";
  const showReason =
    amendmentsOpen &&
    !ability.ok &&
    ability.reason !== "sign_in" &&
    !QUIET_REASONS.has(ability.reason);

  if (
    items.length === 0 &&
    !ability.ok &&
    !showSignIn &&
    !showReason &&
    !draftEmendationId
  ) {
    return null;
  }

  return (
    <section aria-labelledby="amendments-heading" className="max-w-3xl space-y-4">
      <h2 id="amendments-heading" className="text-xl font-semibold">
        Amendments
        {items.length > 0 && (
          <span className="text-muted-foreground font-normal"> ({items.length})</span>
        )}
      </h2>

      {items.length > 0 ? (
        <ul className="divide-border divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {item.reference && (
                  <span className="text-muted-foreground font-mono text-sm">
                    {item.reference}
                  </span>
                )}
                <AmendmentStateBadge state={item.state} className="px-2 py-0.5" />
              </div>
              <h3 className="text-base font-semibold">
                <Link
                  href={`/governance/proposals/${item.emendationId}`}
                  className="hover:text-primary underline-offset-2 hover:underline"
                >
                  {item.title}
                </Link>
              </h3>
              <p className="text-muted-foreground text-sm">
                By {item.amender.name ?? item.amender.username ?? "Member"}
                {item.publishedAt && `, ${formatGovernanceDate(item.publishedAt)}`}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-base">
          No amendments yet. An amendment suggests new wording that the author
          can accept or reject.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {ability.ok && (
          <Link
            href={amendHref}
            className={cn(buttonVariants({ variant: "outline" }), "h-11")}
          >
            {draftEmendationId ? "Continue your draft amendment" : "Amend this proposal"}
          </Link>
        )}
        {showSignIn && (
          <Link
            href={signInHref}
            className={cn(buttonVariants({ variant: "outline" }), "h-11")}
          >
            Sign in to amend
          </Link>
        )}
      </div>
      {showReason && (
        <p className="text-muted-foreground text-sm">{ability.message}</p>
      )}
    </section>
  );
}

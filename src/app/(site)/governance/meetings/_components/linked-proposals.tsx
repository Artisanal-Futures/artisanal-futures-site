import Link from "next/link";

import type { RouterOutputs } from "~/trpc/react";
import { displayState } from "~/lib/governance/display-state";

import { StateBadge } from "../../proposals/_components/state-badge";

type Proposal =
  RouterOutputs["governance"]["meeting"]["get"]["meeting"]["linkedProposals"][number];

export function LinkedProposals({
  title,
  proposals,
}: {
  title: string;
  proposals: Proposal[];
}) {
  if (proposals.length === 0) return null;
  return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold">{title}</h3>
      <ul className="divide-border divide-y rounded-lg border">
        {proposals.map((proposal) => (
          <li
            key={proposal.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4"
          >
            {proposal.reference && (
              <span className="text-muted-foreground font-mono text-sm">
                {proposal.reference}
              </span>
            )}
            <Link
              href={`/governance/proposals/${proposal.id}`}
              className="hover:text-primary min-w-0 flex-1 font-medium underline-offset-2 hover:underline"
            >
              {proposal.title}
            </Link>
            <StateBadge
              state={displayState(proposal)}
              className="px-2 py-0.5 text-sm"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

import Link from "next/link";
import { Check, MessageSquare, ThumbsUp, Users } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDate } from "~/lib/governance/dates";
import { displayState } from "~/lib/governance/display-state";

import { AmendmentStateBadge } from "./amendment-state-badge";
import { StateBadge } from "./state-badge";

type Item = Extract<
  RouterOutputs["governance"]["proposal"]["list"],
  { mode: "process" }
>["items"][number];

function authorLine(item: Item): string {
  if (item.meetingId) return "From a meeting";
  if (item.isOfficial) return "Official proposal";
  return item.author.name ?? item.author.username ?? "Member";
}

export function ProposalList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-border divide-y rounded-lg border">
      {items.map((item) => (
        <li key={item.id} className="space-y-2 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-muted-foreground font-mono text-sm">
              {item.reference}
            </span>
            {item.emendationOf ? (
              <>
                <span className="text-sm font-medium">Amendment</span>
                <AmendmentStateBadge
                  state={item.emendationOf.state}
                  className="px-2 py-0.5 text-sm"
                />
              </>
            ) : (
              <StateBadge
                state={displayState(item)}
                className="px-2 py-0.5 text-sm"
              />
            )}
            {item.category && (
              <span className="text-muted-foreground text-sm">
                {item.category.name}
              </span>
            )}
          </div>
          <h3 className="text-lg font-semibold">
            <Link
              href={`/governance/proposals/${item.id}`}
              className="hover:text-primary underline-offset-2 hover:underline"
            >
              {item.title}
            </Link>
          </h3>
          <p className="text-foreground/80 text-sm">{item.excerpt}</p>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span>
              {authorLine(item)}
              {item.publishedAt && `, ${formatGovernanceDate(item.publishedAt)}`}
            </span>
            {item.supportsCount !== null && (
              <span className="inline-flex items-center gap-1">
                <ThumbsUp className="size-4" aria-hidden />
                {item.supportsCount}
                <span className="sr-only"> supports</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Users className="size-4" aria-hidden />
              {item.endorsementsCount}
              <span className="sr-only"> endorsements</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-4" aria-hidden />
              {item.commentsCount}
              <span className="sr-only"> comments</span>
            </span>
            {item.supported && (
              <span className="text-foreground inline-flex items-center gap-1 font-medium">
                <Check className="size-4" aria-hidden />
                You support this
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PaginationLinks({
  page,
  pageCount,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
}) {
  if (pageCount <= 1) return null;
  const linkClass =
    "inline-flex h-11 items-center rounded-md border px-4 text-sm font-medium hover:bg-accent";
  return (
    <nav
      aria-label="Proposal pages"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={linkClass} rel="prev">
          Previous page
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground text-sm">
        Page {page} of {pageCount}
      </span>
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} className={linkClass} rel="next">
          Next page
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

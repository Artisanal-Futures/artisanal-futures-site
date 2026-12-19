import { formatGovernanceDate } from "~/lib/governance/dates";
import { api } from "~/trpc/server";

import {
  ImplementationProgress,
  ImplementationStatusBadge,
} from "./implementation-status";
import { PlainTextBody } from "./plain-text-body";

/**
 * How an accepted proposal is being carried out. Renders nothing unless the
 * answer is public and staff have started tracking it.
 */
export async function ImplementationSection({
  proposalId,
}: {
  proposalId: string;
}) {
  const data = await api.governance.implementation.forProposal({ proposalId });
  if (!data) return null;

  return (
    <section aria-labelledby="implementation-heading" className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="implementation-heading" className="text-2xl font-semibold">
          Implementation
        </h2>
        <ImplementationStatusBadge status={data.status} />
      </div>
      {data.notRatified && (
        <p className="w-fit max-w-xl rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
          Only staff can see this. Members don&apos;t, because the member vote
          did not ratify this proposal.
        </p>
      )}
      <ImplementationProgress progress={data.progress} className="max-w-xl" />
      {data.updates.length === 0 ? (
        <p className="text-muted-foreground text-sm">No updates yet.</p>
      ) : (
        <ol className="border-border max-w-3xl space-y-6 border-l-2 pl-5">
          {data.updates.map((update) => (
            <li key={update.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <time
                  dateTime={update.createdAt.toISOString()}
                  className="font-medium"
                >
                  {formatGovernanceDate(update.createdAt)}
                </time>
                <ImplementationStatusBadge
                  status={update.status}
                  className="text-xs"
                />
                <span className="text-muted-foreground">
                  {update.progress}% complete, by {update.authorName}
                  {update.editedAt ? ", edited" : ""}
                </span>
              </div>
              <PlainTextBody body={update.body} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

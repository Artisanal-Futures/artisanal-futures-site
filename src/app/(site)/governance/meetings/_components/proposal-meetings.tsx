import Link from "next/link";

import { formatGovernanceDate } from "~/lib/governance/dates";
import { api } from "~/trpc/server";

/** Meetings whose closing report lists this proposal as discussed. */
export async function ProposalMeetings({ proposalId }: { proposalId: string }) {
  const meetings = await api.governance.meeting.forProposal({ proposalId });
  if (meetings.length === 0) return null;

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Discussed in meetings</h2>
      <ul className="space-y-2">
        {meetings.map((meeting) => (
          <li key={meeting.id}>
            <Link
              href={`/governance/meetings/${meeting.id}`}
              className="hover:text-primary inline-flex min-h-11 flex-col justify-center underline-offset-2 hover:underline"
            >
              <span className="font-medium">{meeting.title}</span>
              <span className="text-muted-foreground text-sm">
                {formatGovernanceDate(meeting.startsAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

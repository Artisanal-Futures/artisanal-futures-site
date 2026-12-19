import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  FileText,
  MessagesSquare,
} from "lucide-react";

import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { phaseLabel } from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { api } from "~/trpc/server";

export async function generateMetadata() {
  return buildPageMetadata({
    title: "Governance",
    description:
      "How Artisanal Futures members discuss ideas, meet and decide together through proposals.",
    path: "/governance",
  });
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export default async function GovernancePage() {
  const summary = await api.governance.hub.summary();
  const { discuss, processes, nextMeeting, upcomingMeetingCount } = summary;

  const proposalsStatus = (() => {
    if (processes.length === 0) return "No open processes yet.";
    if (processes.length === 1) {
      const [only] = processes;
      return `${only!.title}: ${phaseLabel(only!.phase)}, ${plural(
        only!._count.proposals,
        "proposal",
      )}.`;
    }
    return `${plural(processes.length, "process")} open for participation.`;
  })();

  const meetingsStatus = nextMeeting
    ? `Next: ${nextMeeting.title}, ${formatGovernanceDateTime(
        nextMeeting.startsAt,
      )}.${upcomingMeetingCount > 1 ? ` ${upcomingMeetingCount - 1} more scheduled.` : ""}`
    : "No upcoming meetings yet.";

  const discussStatus = discuss.hasCommunity
    ? `${plural(discuss.postCount, "post")} in the governance community.`
    : "Start or join a conversation in the community forums.";

  const entries = [
    {
      href: discuss.href,
      title: "Discuss",
      description:
        "Talk through ideas and questions with other members before they become proposals.",
      status: discussStatus,
      icon: MessagesSquare,
    },
    {
      href: "/governance/meetings",
      title: "Meetings",
      description:
        "Join assemblies and working sessions, in person or online, and read the minutes afterwards.",
      status: meetingsStatus,
      icon: CalendarDays,
    },
    {
      href:
        processes.length > 1
          ? "/governance/processes"
          : "/governance/proposals",
      title: "Proposals",
      description:
        "Members put forward proposals, support the ones they want to see happen and follow how each is answered.",
      status: proposalsStatus,
      icon: FileText,
    },
  ];

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <h1>Governance</h1>
          <p className="description">
            Artisanal Futures is run by its members. This is where we discuss
            ideas, meet and make decisions together.
          </p>
        </div>
      </header>

      <section className="site-section">
        <ul className="divide-y rounded-lg border">
          {entries.map((entry) => (
            <li key={entry.title}>
              <Link
                href={entry.href}
                className="group hover:bg-accent/50 focus-visible:ring-ring flex items-start gap-4 p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none sm:p-6"
              >
                <entry.icon
                  className="text-primary mt-1 h-6 w-6 shrink-0"
                  aria-hidden
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-xl font-semibold">{entry.title}</h2>
                  <p className="text-foreground/80">{entry.description}</p>
                  <p className="text-muted-foreground text-sm">
                    {entry.status}
                  </p>
                </div>
                <ArrowRight
                  className="text-muted-foreground group-hover:text-foreground mt-1 h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

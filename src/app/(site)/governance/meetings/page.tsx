import Link from "next/link";

import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

import { MeetingList } from "./_components/meeting-list";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata() {
  return buildPageMetadata({
    title: "Meetings",
    description:
      "Upcoming and past Artisanal Futures governance meetings, with agendas and minutes.",
    path: "/governance/meetings",
  });
}

const TABS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
] as const;

export default async function MeetingsPage({ searchParams }: Props) {
  const params = await searchParams;
  const when = params.when === "past" ? "past" : "upcoming";
  const meetings = await api.governance.meeting.list({ when });

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href="/governance"
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Governance
          </Link>
          <h1>Meetings</h1>
          <p className="description">
            Assemblies and working sessions where members talk through
            proposals and decide together. Times are shown in Eastern time.
          </p>
        </div>
      </header>

      <section className="site-section space-y-6">
        <nav aria-label="Meeting dates" className="flex gap-2 border-b">
          {TABS.map((tab) => {
            const active = tab.value === when;
            return (
              <Link
                key={tab.value}
                href={
                  tab.value === "upcoming"
                    ? "/governance/meetings"
                    : "/governance/meetings?when=past"
                }
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-11 items-center border-b-2 px-4 text-sm font-medium",
                  active
                    ? "border-primary text-foreground"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {meetings.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>
                {when === "upcoming"
                  ? "No upcoming meetings"
                  : "No past meetings yet"}
              </EmptyTitle>
              <EmptyDescription>
                {when === "upcoming"
                  ? "New meetings are announced here. Past meetings keep their minutes."
                  : "Once meetings happen, their minutes appear here."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <MeetingList items={meetings} />
        )}
      </section>
    </>
  );
}

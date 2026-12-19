import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, MapPin, Monitor } from "lucide-react";

import type { TiptapJSON } from "~/components/tiptap-renderer";
import { formatGovernanceDate } from "~/lib/governance/dates";
import { formatMeetingTimeRange } from "~/lib/governance/meeting-dates";
import {
  hasInPersonComponent,
  hasOnlineComponent,
  meetingTypeLabel,
} from "~/lib/governance/meetings";
import { hasTiptapContent, tiptapPlainText } from "~/lib/governance/tiptap-text";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { absoluteUrl } from "~/lib/seo/site";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { TiptapRenderer } from "~/components/tiptap-renderer";
import { meetingLocationText } from "~/server/governance/meetings";

import { CommentsSection } from "~/app/(site)/governance/_components/comments/comments-section";
import { ReportDialog } from "~/app/(site)/governance/_components/report-dialog";
import { getReportStatus } from "~/app/(site)/governance/_lib/report-status";

import { AddToCalendar } from "../_components/add-to-calendar";
import { LinkedProposals } from "../_components/linked-proposals";
import { RegistrationPanel } from "../_components/registration-panel";
import { getMeeting } from "../_lib/load-meeting";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const data = await getMeeting(id);
  const description = data
    ? tiptapPlainText(data.meeting.description).slice(0, 160)
    : "";
  return buildPageMetadata({
    title: data ? data.meeting.title : "Meeting not found",
    description: description || undefined,
    path: `/governance/meetings/${id}`,
    noIndex: !data || !!data.meeting.hiddenAt,
  });
}

const TIMING_LABELS = {
  upcoming: "Upcoming",
  ongoing: "Happening now",
  past: "Past meeting",
} as const;

const ONLINE_URL_REASONS = {
  sign_in: "Sign in to see the link to join online.",
  guest_account:
    "Guest accounts cannot join online. Contact us to upgrade your account.",
  not_registered: "Register to get the link to join online.",
} as const;

export default async function MeetingPage({ params }: Props) {
  const { id } = await params;
  const data = await getMeeting(id);
  if (!data) notFound();

  const { meeting, viewer, abilities, timing, availability } = data;
  const path = `/governance/meetings/${meeting.id}`;
  const signInHref = `/auth/sign-in?callbackUrl=${encodeURIComponent(path)}`;
  const location = meetingLocationText(meeting);
  const description = meeting.description as TiptapJSON | null;
  const minutes = meeting.minutes as TiptapJSON | null;
  const inPerson = hasInPersonComponent(meeting.type);
  const online = hasOnlineComponent(meeting.type);
  const reportStatus = viewer.signedIn
    ? await getReportStatus({ meetingId: meeting.id })
    : null;
  const showRegistration =
    meeting.registrationsEnabled || !!viewer.registration;

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href="/governance/meetings"
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Meetings
          </Link>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="rounded-full border px-2.5 py-1 font-medium">
              {meeting.closedAt ? "Closed" : TIMING_LABELS[timing]}
            </span>
            <span>{meetingTypeLabel(meeting.type)}</span>
            {meeting.process && (
              <Link
                href={`/governance/processes/${meeting.process.slug}`}
                className="text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                {meeting.process.title}
              </Link>
            )}
          </div>
          <h1>{meeting.title}</h1>
          <p className="description">
            {formatMeetingTimeRange(meeting.startsAt, meeting.endsAt)}
          </p>
          {meeting.hiddenAt && (
            <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              Hidden by moderators. Only staff can see this meeting.
            </p>
          )}
        </div>
      </header>

      <section className="site-section grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-10">
          {hasTiptapContent(description) && (
            <TiptapRenderer
              content={description}
              className="prose dark:prose-invert max-w-3xl"
            />
          )}

          <div className="max-w-3xl space-y-4">
            <h2 className="text-xl font-semibold">Where</h2>
            {inPerson && (
              <div className="flex gap-3">
                <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
                <div className="space-y-1">
                  {meeting.locationName && (
                    <p className="font-medium">{meeting.locationName}</p>
                  )}
                  {meeting.address && <p>{meeting.address}</p>}
                  {meeting.locationHints && (
                    <p className="text-muted-foreground text-sm whitespace-pre-line">
                      {meeting.locationHints}
                    </p>
                  )}
                </div>
              </div>
            )}
            {online && (
              <div className="flex gap-3">
                <Monitor className="mt-0.5 size-5 shrink-0" aria-hidden />
                <div className="space-y-2">
                  <p className="font-medium">Online</p>
                  {meeting.onlineUrl ? (
                    <a
                      href={meeting.onlineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "h-11",
                      )}
                    >
                      <ExternalLink className="mr-2 size-4" aria-hidden />
                      Join online
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ) : viewer.onlineUrlHiddenReason ? (
                    <p className="text-muted-foreground text-sm">
                      {viewer.onlineUrlHiddenReason === "sign_in" ? (
                        <Link
                          href={signInHref}
                          className="text-foreground underline underline-offset-2"
                        >
                          {ONLINE_URL_REASONS.sign_in}
                        </Link>
                      ) : (
                        ONLINE_URL_REASONS[viewer.onlineUrlHiddenReason]
                      )}
                    </p>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      The link to join will be shared before the meeting.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {meeting.closedAt && (
            <div className="max-w-3xl space-y-6">
              <div className="space-y-1">
                <h2 className="text-xl font-semibold">Minutes</h2>
                <p className="text-muted-foreground text-sm">
                  Closed {formatGovernanceDate(meeting.closedAt)}
                </p>
              </div>
              {hasTiptapContent(minutes) ? (
                <TiptapRenderer
                  content={minutes}
                  className="prose dark:prose-invert max-w-3xl"
                />
              ) : (
                <p className="text-muted-foreground">
                  No minutes were recorded for this meeting.
                </p>
              )}
              {(meeting.attendeesCount !== null ||
                meeting.contributingOrganizations) && (
                <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
                  {meeting.attendeesCount !== null && (
                    <>
                      <dt className="font-medium">Attendees</dt>
                      <dd>{meeting.attendeesCount}</dd>
                    </>
                  )}
                  {meeting.contributingOrganizations && (
                    <>
                      <dt className="font-medium">Contributing organizations</dt>
                      <dd>{meeting.contributingOrganizations}</dd>
                    </>
                  )}
                </dl>
              )}
              <LinkedProposals
                title="Proposals discussed"
                proposals={meeting.linkedProposals}
              />
            </div>
          )}

          <LinkedProposals
            title="Proposals from this meeting"
            proposals={meeting.bornProposals}
          />

          <CommentsSection
            target={{ meetingId: meeting.id }}
            returnTo={`/governance/meetings/${meeting.id}`}
          />
        </div>

        <aside className="space-y-8" aria-label="Meeting actions">
          {showRegistration && timing !== "past" && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Registration</h2>
              <RegistrationPanel
                meetingId={meeting.id}
                availability={availability}
                remainingPlaces={data.remainingPlaces}
                registrationTerms={meeting.registrationTerms}
                registration={viewer.registration}
                signedIn={viewer.signedIn}
                canParticipate={viewer.canParticipate}
                register={abilities.register}
                cancel={abilities.cancelRegistration}
                signInHref={signInHref}
              />
            </div>
          )}

          {timing !== "past" && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Add to your calendar</h2>
              <AddToCalendar
                meetingId={meeting.id}
                title={meeting.title}
                startsAt={meeting.startsAt}
                endsAt={meeting.endsAt}
                location={inPerson ? location : null}
                pageUrl={absoluteUrl(path)}
              />
            </div>
          )}

          {reportStatus && (
            <ReportDialog
              target={{ meetingId: meeting.id }}
              noun="meeting"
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

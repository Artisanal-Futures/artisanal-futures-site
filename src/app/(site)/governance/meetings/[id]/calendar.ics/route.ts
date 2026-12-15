import { buildIcs } from "~/lib/governance/ics";
import { hasInPersonComponent } from "~/lib/governance/meetings";
import { tiptapPlainText } from "~/lib/governance/tiptap-text";
import { absoluteUrl } from "~/lib/seo/site";
import { meetingLocationText } from "~/server/governance/meetings";

import { getMeeting } from "../../_lib/load-meeting";

type Context = { params: Promise<{ id: string }> };

/** Public calendar file. The online join link is deliberately left out. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const data = await getMeeting(id);
  if (!data) return new Response("Meeting not found", { status: 404 });

  const { meeting } = data;
  const pageUrl = absoluteUrl(`/governance/meetings/${meeting.id}`);
  const summary = tiptapPlainText(meeting.description);
  const description = [summary, `Meeting details: ${pageUrl}`]
    .filter(Boolean)
    .join("\n\n");
  const location = hasInPersonComponent(meeting.type)
    ? meetingLocationText(meeting)
    : "Online";

  const ics = buildIcs({
    uid: `governance-meeting-${meeting.id}@artisanalfutures.org`,
    dtstamp: meeting.updatedAt,
    start: meeting.startsAt,
    end: meeting.endsAt,
    title: meeting.title,
    description,
    location,
    url: pageUrl,
  });

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="meeting-${meeting.id}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}

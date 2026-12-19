import { api } from "~/trpc/server";

type Target = { proposalId: string } | { meetingId: string };

/** Whether the signed-in viewer can report a page's content. */
export async function getReportStatus(target: Target) {
  const ability = await api.governance.moderation.reportStatus(target);
  return {
    canReport: ability.ok,
    alreadyReported: ability.reason === "already_reported",
  };
}

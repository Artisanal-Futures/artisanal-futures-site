import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { TRPCError } from "@trpc/server";

import { api } from "~/trpc/server";

export const getProposal = cache(async (id: string) => {
  try {
    return await api.governance.proposal.get({ id });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

/** The viewer's own unpublished draft, or a redirect/404. */
export async function loadDraft(id: string) {
  const data = await getProposal(id);
  if (!data?.viewer.isAuthor) notFound();
  if (data.proposal.publishedAt) redirect(`/governance/proposals/${id}`);
  return data;
}

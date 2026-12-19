import { cache } from "react";
import { TRPCError } from "@trpc/server";

import { api } from "~/trpc/server";

export const getMeeting = cache(async (id: string) => {
  try {
    return await api.governance.meeting.get({ id });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

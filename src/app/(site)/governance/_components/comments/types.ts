import type { inferRouterOutputs } from "@trpc/server";

import type { AppRouter } from "~/server/api/root";

export type CommentsTarget = { proposalId: string } | { meetingId: string };

type Outputs = inferRouterOutputs<AppRouter>;
export type CommentListOutput = Outputs["governance"]["comment"]["list"];
export type CommentViewData = CommentListOutput["comments"][number];

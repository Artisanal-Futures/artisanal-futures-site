import { api, HydrateClient } from "~/trpc/server";

import { CommentThread } from "./comment-thread";
import type { CommentsTarget } from "./types";

type Props = {
  target: CommentsTarget;
  /** Path to return to after signing in, such as `/governance/meetings/abc`. */
  returnTo: string;
};

/** Server entry point: prefetches the thread so it renders without a flash. */
export async function CommentsSection({ target, returnTo }: Props) {
  await api.governance.comment.list.prefetch({ target, sort: "oldest" });
  return (
    <HydrateClient>
      <CommentThread
        target={target}
        signInHref={`/auth/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`}
      />
    </HydrateClient>
  );
}

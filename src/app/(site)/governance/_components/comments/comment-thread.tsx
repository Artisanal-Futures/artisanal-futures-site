"use client";

import { useId, useState } from "react";
import Link from "next/link";

import type { CommentSort } from "~/lib/governance/comment-tree";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { buttonVariants } from "~/components/ui/button";
import { NativeSelect } from "~/components/ui/native-select";

import { CommentForm } from "./comment-form";
import { CommentItem } from "./comment-item";
import type { CommentsTarget } from "./types";

const SORT_LABELS: Record<CommentSort, string> = {
  oldest: "Oldest first",
  recent: "Newest first",
  best_rated: "Best rated",
  most_discussed: "Most discussed",
};

type Props = {
  target: CommentsTarget;
  signInHref: string;
};

export function CommentThread({ target, signInHref }: Props) {
  const [sort, setSort] = useState<CommentSort>("oldest");
  const sortId = useId();
  const { data, isPending, isError } = api.governance.comment.list.useQuery(
    { target, sort },
    { placeholderData: (previous) => previous },
  );

  const heading = data
    ? `${data.count} ${data.count === 1 ? "comment" : "comments"}`
    : "Comments";

  return (
    <section aria-labelledby={`${sortId}-heading`} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 id={`${sortId}-heading`} className="text-xl font-semibold">
            {heading}
          </h2>
          {data?.alignment && data.count > 0 && (
            <p className="text-muted-foreground text-sm">
              {data.alignment.inFavor} in favor, {data.alignment.against}{" "}
              against, {data.alignment.neutral} neutral
            </p>
          )}
        </div>
        {data && data.comments.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor={sortId} className="text-sm font-medium">
              Sort
            </label>
            <NativeSelect
              id={sortId}
              className="h-11"
              value={sort}
              onChange={(event) => setSort(event.target.value as CommentSort)}
            >
              {Object.entries(SORT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </div>

      {isPending && (
        <p className="text-muted-foreground text-sm">Loading comments</p>
      )}
      {isError && (
        <p className="text-destructive text-sm">
          Comments could not be loaded. Refresh the page to try again.
        </p>
      )}

      {data && (
        <>
          {data.commentsOpen && !data.viewer.signedIn && (
            <Link
              href={signInHref}
              className={cn(buttonVariants({ variant: "outline" }), "h-11")}
            >
              Sign in to comment
            </Link>
          )}
          {data.commentsOpen &&
            data.viewer.signedIn &&
            (data.abilities.comment.ok ? (
              <CommentForm
                mode="create"
                target={target}
                showAlignment={data.kind === "proposal"}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                {data.abilities.comment.message}
              </p>
            ))}
          {!data.commentsOpen && (
            <p className="text-muted-foreground text-sm">
              Comments are closed.
            </p>
          )}

          {data.comments.length === 0 ? (
            data.commentsOpen && (
              <p className="text-muted-foreground text-sm">
                No comments yet. Start the conversation.
              </p>
            )
          ) : (
            <ol className="space-y-6">
              {data.comments.map((comment) => (
                <li key={comment.id}>
                  <CommentItem
                    comment={comment}
                    target={target}
                    showAlignment={data.kind === "proposal"}
                  />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

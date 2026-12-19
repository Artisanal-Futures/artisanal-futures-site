"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";

import type { CommentsTarget, CommentViewData } from "./types";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { toParagraphs } from "~/lib/governance/plain-text";
import { api } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";

import { ReportDialog } from "../report-dialog";
import { CommentForm } from "./comment-form";
import { CommentVotes } from "./comment-votes";

type Props = {
  comment: CommentViewData;
  target: CommentsTarget;
  showAlignment: boolean;
};

function authorName(author: { name: string | null; username: string | null }) {
  return author.name ?? author.username ?? "Member";
}

function Alignment({ value }: { value: CommentViewData["alignment"] }) {
  if (value === "IN_FAVOR") {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-800 dark:text-emerald-300">
        <ThumbsUp className="size-4" aria-hidden />
        In favor
      </span>
    );
  }
  if (value === "AGAINST") {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-red-800 dark:text-red-300">
        <ThumbsDown className="size-4" aria-hidden />
        Against
      </span>
    );
  }
  return null;
}

function CommentBody({ body, mentions }: { body: string; mentions: string[] }) {
  const paragraphs = toParagraphs(body, { mentions: new Set(mentions) });
  return (
    <div className="max-w-3xl space-y-2 break-words">
      {paragraphs.map((tokens, p) => (
        <p key={p}>
          {tokens.map((token, i) => {
            if (token.type === "break") return <br key={i} />;
            if (token.type === "mention") {
              return (
                <span
                  key={i}
                  className="bg-primary/10 text-primary rounded-sm px-1 font-medium"
                >
                  {token.value}
                </span>
              );
            }
            if (token.type === "link") {
              return (
                <a
                  key={i}
                  href={token.href}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="underline underline-offset-2"
                >
                  {token.value}
                </a>
              );
            }
            return <span key={i}>{token.value}</span>;
          })}
        </p>
      ))}
    </div>
  );
}

export function CommentItem({ comment, target, showAlignment }: Props) {
  const [mode, setMode] = useState<"view" | "reply" | "edit">("view");
  const utils = api.useUtils();
  const remove = api.governance.comment.delete.useMutation({
    onSuccess: async () => {
      toast.success("Comment deleted.");
      await utils.governance.comment.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const replies =
    comment.replies.length > 0 ? (
      <ol className="mt-4 space-y-4 border-l-2 pl-4 sm:pl-6">
        {comment.replies.map((reply) => (
          <li key={reply.id}>
            <CommentItem
              comment={reply}
              target={target}
              showAlignment={showAlignment}
            />
          </li>
        ))}
      </ol>
    ) : null;

  if (comment.removed) {
    return (
      <article>
        <p className="text-muted-foreground py-2 text-sm italic">
          {comment.removedReason === "hidden"
            ? "This comment was hidden by moderators."
            : "This comment was deleted."}
        </p>
        {replies}
      </article>
    );
  }

  const author = comment.author;
  return (
    <article className="space-y-2">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">
          {author ? authorName(author) : "Member"}
          {comment.isAuthor && (
            <span className="text-muted-foreground font-normal"> (you)</span>
          )}
        </span>
        <time
          dateTime={comment.createdAt.toISOString()}
          className="text-muted-foreground text-sm"
        >
          {formatGovernanceDateTime(comment.createdAt)}
        </time>
        {comment.edited && (
          <span className="text-muted-foreground text-sm">Edited</span>
        )}
        {showAlignment && comment.depth === 0 && (
          <Alignment value={comment.alignment} />
        )}
      </header>

      {mode === "edit" ? (
        <CommentForm
          mode="edit"
          commentId={comment.id}
          initialBody={comment.body ?? ""}
          onDone={() => setMode("view")}
        />
      ) : (
        <CommentBody body={comment.body ?? ""} mentions={comment.mentions} />
      )}

      {mode !== "edit" && (
        <div className="flex flex-wrap items-center gap-1">
          <CommentVotes
            commentId={comment.id}
            upVotes={comment.upVotes}
            downVotes={comment.downVotes}
            viewerVote={comment.viewerVote}
            canVote={comment.can.vote}
          />
          {comment.can.reply && mode === "view" && (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => setMode("reply")}
            >
              Reply
            </Button>
          )}
          {comment.can.edit && mode === "view" && (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => setMode("edit")}
            >
              Edit
            </Button>
          )}
          {comment.can.delete && mode === "view" && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" className="h-11">
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this comment?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Replies stay visible, and a note shows where your comment
                    was. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="h-11">
                    Keep it
                  </AlertDialogCancel>
                  <AlertDialogAction
                    className="h-11"
                    onClick={() => remove.mutate({ id: comment.id })}
                  >
                    Delete comment
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          {mode === "view" && (
            <ReportDialog
              target={{ commentId: comment.id }}
              noun="comment"
              canReport={comment.can.report}
              alreadyReported={comment.reported}
            />
          )}
        </div>
      )}

      {mode === "reply" && (
        <div className="pt-2">
          <CommentForm
            mode="create"
            target={target}
            parentId={comment.id}
            showAlignment={false}
            onDone={() => setMode("view")}
          />
        </div>
      )}

      {replies}
    </article>
  );
}

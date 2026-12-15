"use client";

import { useState } from "react";
import { ArrowBigDown, ArrowBigUp } from "lucide-react";
import { toast } from "sonner";

import {
  applyVote,
  type CommentVoteType,
  nextVote,
} from "~/lib/governance/comment-rules";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";

type Props = {
  commentId: string;
  upVotes: number;
  downVotes: number;
  viewerVote: CommentVoteType | null;
  canVote: boolean;
};

type VoteState = { up: number; down: number; vote: CommentVoteType | null };

export function CommentVotes({
  commentId,
  upVotes,
  downVotes,
  viewerVote,
  canVote,
}: Props) {
  const [state, setState] = useState<VoteState>({
    up: upVotes,
    down: downVotes,
    vote: viewerVote,
  });

  const vote = api.governance.comment.vote.useMutation({
    onMutate: (input) => {
      const previous = state;
      const next = nextVote(previous.vote, input.type);
      const delta = applyVote(previous.vote, next);
      setState({
        up: previous.up + delta.up,
        down: previous.down + delta.down,
        vote: next,
      });
      return { previous };
    },
    onSuccess: (result) =>
      setState({ up: result.upVotes, down: result.downVotes, vote: result.vote }),
    onError: (error, _input, context) => {
      if (context) setState(context.previous);
      toast.error(error.message);
    },
  });

  if (!canVote) {
    return (
      <p className="text-muted-foreground text-sm">
        {state.up} up, {state.down} down
      </p>
    );
  }

  const button = (type: CommentVoteType) => {
    const active = state.vote === type;
    const count = type === "UP" ? state.up : state.down;
    const Icon = type === "UP" ? ArrowBigUp : ArrowBigDown;
    const noun = type === "UP" ? "Upvote" : "Downvote";
    return (
      <Button
        type="button"
        variant="ghost"
        className={cn("h-11 min-w-11 gap-1 px-3", active && "text-primary")}
        aria-pressed={active}
        aria-label={`${noun}, ${count} so far${active ? ", selected" : ""}`}
        disabled={vote.isPending}
        onClick={() => vote.mutate({ commentId, type })}
      >
        <Icon
          className={cn("size-5", active && "fill-current")}
          aria-hidden
        />
        <span aria-hidden>{count}</span>
      </Button>
    );
  };

  return (
    <div className="flex items-center gap-1">
      {button("UP")}
      {button("DOWN")}
    </div>
  );
}

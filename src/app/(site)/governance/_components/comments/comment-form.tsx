"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import type { CommentsTarget } from "./types";
import type { CommentAlignment } from "~/lib/governance/constants";
import { COMMENT_MAX_CHARS } from "~/lib/governance/constants";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

const ALIGNMENT_OPTIONS: Array<{ value: CommentAlignment; label: string }> = [
  { value: "IN_FAVOR", label: "In favor" },
  { value: "NEUTRAL", label: "Neutral" },
  { value: "AGAINST", label: "Against" },
];

type Props =
  | {
      mode: "create";
      target: CommentsTarget;
      parentId?: string;
      showAlignment: boolean;
      onDone?: () => void;
    }
  | {
      mode: "edit";
      commentId: string;
      initialBody: string;
      onDone: () => void;
    };

const ACTIVE_MENTION = /(?<![\w.\-/@+%])@([A-Za-z0-9_][A-Za-z0-9_.-]{0,38})$/;

export function CommentForm(props: Props) {
  const fieldId = useId();
  const [body, setBody] = useState(
    props.mode === "edit" ? props.initialBody : "",
  );
  const [alignment, setAlignment] = useState<CommentAlignment>("NEUTRAL");
  const [error, setError] = useState<string | null>(null);
  const utils = api.useUtils();

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const search = api.governance.comment.mentionSearch.useQuery(
    { query: mentionQuery ?? "" },
    { enabled: mentionQuery !== null, staleTime: 30_000 },
  );
  const options = mentionQuery !== null ? (search.data ?? []) : [];
  const listOpen = options.length > 0;
  const listId = `${fieldId}-mentions`;

  const trackMention = (value: string, caret: number) => {
    const match = ACTIVE_MENTION.exec(value.slice(0, caret));
    setMentionQuery(match ? match[1]! : null);
    setActiveIndex(0);
  };

  const pickMention = (username: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const caret = el.selectionStart;
    const before = body.slice(0, caret);
    const match = ACTIVE_MENTION.exec(before);
    if (!match) return;
    const start = before.length - match[0].length;
    const insert = `@${username} `;
    const next = body.slice(0, start) + insert + body.slice(caret);
    setBody(next.slice(0, COMMENT_MAX_CHARS));
    setMentionQuery(null);
    const position = start + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(position, position);
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!listOpen) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i - 1 + options.length) % options.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      const choice = options[activeIndex];
      if (choice?.username) {
        event.preventDefault();
        pickMention(choice.username);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setMentionQuery(null);
    }
  };

  const refresh = async () => {
    await Promise.all([
      utils.governance.comment.list.invalidate(),
      utils.governance.follow.status.invalidate(),
    ]);
  };
  const onError = (err: { message: string }) => toast.error(err.message);

  const create = api.governance.comment.create.useMutation({
    onSuccess: async () => {
      setBody("");
      setAlignment("NEUTRAL");
      await refresh();
      if (props.mode === "create") props.onDone?.();
    },
    onError,
  });
  const update = api.governance.comment.update.useMutation({
    onSuccess: async () => {
      await refresh();
      props.onDone?.();
    },
    onError,
  });
  const pending = create.isPending || update.isPending;

  const isReply = props.mode === "create" && !!props.parentId;
  const showAlignment =
    props.mode === "create" && props.showAlignment && !props.parentId;
  const remaining = COMMENT_MAX_CHARS - body.length;
  const label =
    props.mode === "edit"
      ? "Edit your comment"
      : isReply
        ? "Your reply"
        : "Add a comment";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) {
      setError("Write a comment first.");
      return;
    }
    setError(null);
    if (props.mode === "edit") {
      update.mutate({ id: props.commentId, body: trimmed });
    } else {
      create.mutate({
        target: props.target,
        parentId: props.parentId,
        body: trimmed,
        alignment: showAlignment ? alignment : undefined,
      });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <label htmlFor={fieldId} className="block text-sm font-medium">
        {label}
      </label>
      <Textarea
        ref={textareaRef}
        id={fieldId}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          trackMention(event.target.value, event.target.selectionStart);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setMentionQuery(null)}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls={listOpen ? listId : undefined}
        aria-activedescendant={
          listOpen ? `${listId}-${activeIndex}` : undefined
        }
        maxLength={COMMENT_MAX_CHARS}
        rows={isReply || props.mode === "edit" ? 3 : 4}
        aria-invalid={!!error}
        aria-describedby={`${fieldId}-count${error ? ` ${fieldId}-error` : ""}`}
        autoFocus={isReply || props.mode === "edit"}
      />
      {listOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="bg-popover rounded-md border p-1 shadow-md"
        >
          {options.map((user, index) => (
            <li
              key={user.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className="aria-selected:bg-accent aria-selected:text-accent-foreground flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-3 text-sm"
              onMouseDown={(event) => {
                event.preventDefault();
                if (user.username) pickMention(user.username);
              }}
            >
              <span className="font-medium">@{user.username}</span>
              {user.name && (
                <span className="text-muted-foreground">{user.name}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">
        {listOpen
          ? `${options.length} ${options.length === 1 ? "person" : "people"} to mention. Use arrow keys and Enter to choose.`
          : ""}
      </p>
      <p id={`${fieldId}-count`} className="text-muted-foreground text-sm">
        {remaining} {remaining === 1 ? "character" : "characters"} left
      </p>
      {error && (
        <p id={`${fieldId}-error`} className="text-destructive text-sm">
          {error}
        </p>
      )}

      {showAlignment && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Your position</legend>
          <ToggleGroup
            type="single"
            variant="outline"
            value={alignment}
            onValueChange={(value) => {
              if (value) setAlignment(value as CommentAlignment);
            }}
          >
            {ALIGNMENT_OPTIONS.map((option) => (
              <ToggleGroupItem
                key={option.value}
                value={option.value}
                className="h-11 px-4"
              >
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending
            ? "Saving"
            : props.mode === "edit"
              ? "Save changes"
              : isReply
                ? "Post reply"
                : "Post comment"}
        </Button>
        {(props.mode === "edit" || isReply) && (
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            onClick={() => props.onDone?.()}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

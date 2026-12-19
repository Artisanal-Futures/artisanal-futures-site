import { diffWords } from "~/lib/governance/text-diff";
import { cn } from "~/lib/utils";

export function DiffView({
  before,
  after,
  className,
}: {
  before: string;
  after: string;
  className?: string;
}) {
  const parts = diffWords(before, after);
  return (
    <p
      className={cn(
        "text-base leading-relaxed break-words whitespace-pre-wrap",
        className,
      )}
    >
      {parts.map((part, i) => {
        if (part.op === "insert") {
          return (
            <ins
              key={i}
              className="rounded-sm bg-emerald-100 text-emerald-950 underline decoration-2 underline-offset-4 dark:bg-emerald-950 dark:text-emerald-50"
            >
              <span className="sr-only">Added: </span>
              {part.text}
            </ins>
          );
        }
        if (part.op === "delete") {
          return (
            <del
              key={i}
              className="rounded-sm bg-red-100 text-red-950 line-through decoration-2 dark:bg-red-950 dark:text-red-50"
            >
              <span className="sr-only">Removed: </span>
              {part.text}
            </del>
          );
        }
        return <span key={i}>{part.text}</span>;
      })}
    </p>
  );
}

export function DiffLegend({ className }: { className?: string }) {
  return (
    <p className={cn("text-muted-foreground text-sm", className)}>
      <ins className="text-foreground underline decoration-2 underline-offset-4">
        Underlined text
      </ins>{" "}
      is added.{" "}
      <del className="text-foreground line-through decoration-2">
        Struck-through text
      </del>{" "}
      is removed.
    </p>
  );
}

/** Title and body changes side by side in reading order. */
export function AmendmentDiff({
  before,
  after,
}: {
  before: { title: string; body: string };
  after: { title: string; body: string };
}) {
  const titleChanged = before.title !== after.title;
  return (
    <div className="max-w-3xl space-y-4">
      <DiffLegend />
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Title</h3>
        {titleChanged ? (
          <DiffView before={before.title} after={after.title} />
        ) : (
          <p className="text-muted-foreground text-base">No change to the title.</p>
        )}
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Text</h3>
        {before.body === after.body ? (
          <p className="text-muted-foreground text-base">No change to the text.</p>
        ) : (
          <DiffView before={before.body} after={after.body} />
        )}
      </div>
    </div>
  );
}

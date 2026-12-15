import { toParagraphs } from "~/lib/governance/plain-text";
import { cn } from "~/lib/utils";

export function PlainTextBody({
  body,
  className,
}: {
  body: string;
  className?: string;
}) {
  return (
    <div className={cn("max-w-3xl space-y-4 text-base leading-relaxed", className)}>
      {toParagraphs(body).map((tokens, p) => (
        <p key={p} className="break-words">
          {tokens.map((token, i) => {
            if (token.type === "break") return <br key={i} />;
            if (token.type === "link") {
              return (
                <a
                  key={i}
                  href={token.href}
                  target="_blank"
                  rel="nofollow noopener noreferrer ugc"
                  className="text-primary break-all underline underline-offset-2"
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

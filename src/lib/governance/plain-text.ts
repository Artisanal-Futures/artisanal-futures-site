import { findMentions } from "./mentions";

/**
 * Tokenizes plain-text proposal bodies for safe rendering: paragraphs split
 * on blank lines, single newlines kept as line breaks, URLs as links.
 */

export type TextToken =
  | { type: "text"; value: string }
  | { type: "mention"; handle: string; value: string }
  | { type: "link"; href: string; value: string }
  | { type: "break" };

const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

function withMentions(
  text: string,
  mentions?: ReadonlySet<string>,
): TextToken[] {
  if (!mentions || mentions.size === 0) return [{ type: "text", value: text }];
  const tokens: TextToken[] = [];
  let last = 0;
  for (const match of findMentions(text)) {
    if (!mentions.has(match.handle)) continue;
    if (match.index > last) {
      tokens.push({ type: "text", value: text.slice(last, match.index) });
    }
    tokens.push({
      type: "mention",
      handle: match.handle,
      value: text.slice(match.index, match.index + match.length),
    });
    last = match.index + match.length;
  }
  if (last < text.length)
    tokens.push({ type: "text", value: text.slice(last) });
  return tokens;
}

function linkify(line: string, mentions?: ReadonlySet<string>): TextToken[] {
  const tokens: TextToken[] = [];
  let last = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    const start = match.index;
    let url = match[0];
    const trailing = TRAILING_PUNCTUATION.exec(url)?.[0] ?? "";
    url = url.slice(0, url.length - trailing.length);
    if (start > last) {
      tokens.push(...withMentions(line.slice(last, start), mentions));
    }
    tokens.push({ type: "link", href: url, value: url });
    last = start + url.length;
  }
  if (last < line.length) {
    tokens.push(...withMentions(line.slice(last), mentions));
  }
  return tokens;
}

/** `mentions` holds lowercase handles that resolved to real users. */
export function toParagraphs(
  body: string,
  options: { mentions?: ReadonlySet<string> } = {},
): TextToken[][] {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .flatMap((line, index) => [
          ...(index > 0 ? [{ type: "break" } as const] : []),
          ...linkify(line, options.mentions),
        ]),
    );
}

/** First `max` characters on one line, cut at a word boundary. */
export function excerpt(body: string, max = 200): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

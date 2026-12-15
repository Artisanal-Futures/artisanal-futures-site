/**
 * `@username` mentions in comment bodies. Handles are matched
 * case-insensitively and stored lowercase.
 */

export const MAX_MENTIONS = 10;

/**
 * An @ that starts the text or follows a character that cannot be part of a
 * handle, an email local part or a URL path, so `a@b.com` and
 * `https://x.com/@bob` never match.
 */
const MENTION_PATTERN = /(?<![\w.\-/@+%])@([A-Za-z0-9_][A-Za-z0-9_.-]{0,38})/g;
const TRAILING_JOINERS = /[.-]+$/;

export type MentionMatch = { handle: string; index: number; length: number };

/** Every mention in order of appearance, including repeats. */
export function findMentions(text: string): MentionMatch[] {
  const matches: MentionMatch[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const raw = match[1]!.replace(TRAILING_JOINERS, "");
    if (!raw) continue;
    matches.push({
      handle: raw.toLowerCase(),
      index: match.index,
      length: raw.length + 1,
    });
  }
  return matches;
}

/** Unique lowercase handles in first-seen order, capped at `MAX_MENTIONS`. */
export function extractMentionHandles(body: string): string[] {
  const seen = new Set<string>();
  for (const { handle } of findMentions(body)) {
    seen.add(handle);
    if (seen.size >= MAX_MENTIONS) break;
  }
  return [...seen];
}

/**
 * Maps handles to user ids. Handles shared by two or more users are
 * skipped, since usernames are optional and not unique.
 */
export function resolveMentions(
  handles: readonly string[],
  users: ReadonlyArray<{ id: string; username: string | null }>,
): Array<{ userId: string; handle: string }> {
  const byHandle = new Map<string, string[]>();
  for (const user of users) {
    if (!user.username) continue;
    const key = user.username.toLowerCase();
    byHandle.set(key, [...(byHandle.get(key) ?? []), user.id]);
  }
  const resolved: Array<{ userId: string; handle: string }> = [];
  const used = new Set<string>();
  for (const handle of handles) {
    const ids = byHandle.get(handle.toLowerCase());
    if (ids?.length !== 1) continue;
    const userId = ids[0]!;
    if (used.has(userId)) continue;
    used.add(userId);
    resolved.push({ userId, handle: handle.toLowerCase() });
  }
  return resolved;
}

/** Mentioned user ids not already recorded for the comment. */
export function newMentionIds(
  mentioned: ReadonlyArray<{ userId: string }>,
  existingIds: Iterable<string>,
): string[] {
  const existing = new Set(existingIds);
  return mentioned.map((m) => m.userId).filter((id) => !existing.has(id));
}

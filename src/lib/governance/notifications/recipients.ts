type MaybeId = string | null | undefined;

/** Unique user ids, in first-seen order, never including the actor. */
export function resolveRecipients(
  userIds: readonly MaybeId[],
  actorId?: MaybeId,
): string[] {
  const seen = new Set<string>();
  for (const id of userIds) {
    if (!id || id === actorId) continue;
    seen.add(id);
  }
  return [...seen];
}

/**
 * Splits a new comment's audience: the parent comment's author gets a reply
 * notice, mentioned users get a mention notice, and everyone else following the target
 * gets a new-comment notice. Each person gets one, by that priority.
 */
export function commentRecipients(input: {
  actorId: string;
  followerIds: readonly MaybeId[];
  parentAuthorId?: MaybeId;
  mentionedIds?: readonly MaybeId[];
}): { reply: string[]; mention: string[]; created: string[] } {
  const reply = resolveRecipients([input.parentAuthorId], input.actorId);
  const mention = resolveRecipients(
    input.mentionedIds ?? [],
    input.actorId,
  ).filter((id) => !reply.includes(id));
  const created = resolveRecipients(input.followerIds, input.actorId).filter(
    (id) => !reply.includes(id) && !mention.includes(id),
  );
  return { reply, mention, created };
}

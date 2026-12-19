import type { GovernancePhase } from "./constants";

export const PROPOSAL_SORTS = [
  "random",
  "recent",
  "most_supported",
  "most_endorsed",
  "most_commented",
] as const;
export type ProposalSort = (typeof PROPOSAL_SORTS)[number];

const SORT_LABELS: Record<ProposalSort, string> = {
  random: "Random",
  recent: "Most recent",
  most_supported: "Most supported",
  most_endorsed: "Most endorsed",
  most_commented: "Most commented",
};

export function sortLabel(sort: ProposalSort): string {
  return SORT_LABELS[sort];
}

type SortRules = { supportCountsVisible: boolean };

/** "Most supported" would leak hidden counts, so it is only offered when visible. */
export function availableSorts(rules: SortRules): ProposalSort[] {
  return PROPOSAL_SORTS.filter(
    (sort) => sort !== "most_supported" || rules.supportCountsVisible,
  );
}

export function defaultSort(
  phase: GovernancePhase,
  rules: SortRules,
): ProposalSort {
  if (
    (phase === "EVALUATING" || phase === "CLOSED") &&
    rules.supportCountsVisible
  ) {
    return "most_supported";
  }
  return "random";
}

export function resolveSort(
  requested: ProposalSort | undefined,
  phase: GovernancePhase,
  rules: SortRules,
): ProposalSort {
  if (requested && availableSorts(rules).includes(requested)) return requested;
  return defaultSort(phase, rules);
}

/** 32-bit FNV-1a. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable pseudo-random order: the same seed always gives the same order. */
export function seededOrder<T extends string>(ids: T[], seed: number): T[] {
  return ids
    .map((id) => ({ id, key: fnv1a(`${seed}:${id}`) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1))
    .map(({ id }) => id);
}

export function newSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1;
}

type OrderBy = Array<Record<string, "asc" | "desc">>;

const TIE_BREAK: OrderBy = [{ publishedAt: "desc" }, { id: "asc" }];

/** Prisma orderBy for every sort except random, which is applied in memory. */
export function toOrderBy(sort: Exclude<ProposalSort, "random">): OrderBy {
  switch (sort) {
    case "recent":
      return TIE_BREAK;
    case "most_supported":
      return [{ supportsCount: "desc" }, ...TIE_BREAK];
    case "most_endorsed":
      return [{ endorsementsCount: "desc" }, ...TIE_BREAK];
    case "most_commented":
      return [{ commentsCount: "desc" }, ...TIE_BREAK];
  }
}

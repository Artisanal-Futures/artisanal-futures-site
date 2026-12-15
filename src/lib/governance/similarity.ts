/**
 * Similar-proposal matching for the create wizard: trigram Dice similarity,
 * computed in JS so no Postgres extension is needed.
 */

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function trigrams(text: string): Set<string> {
  const grams = new Set<string>();
  for (const word of normalize(text).split(" ")) {
    if (!word) continue;
    const padded = `  ${word} `;
    for (let i = 0; i < padded.length - 2; i++) {
      grams.add(padded.slice(i, i + 3));
    }
  }
  return grams;
}

/** Dice coefficient of two trigram sets, 0 to 1. */
export function dice(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared++;
  return (2 * shared) / (a.size + b.size);
}

export type SimilarCandidate = { title: string; body: string };

const TITLE_WEIGHT = 0.7;
const BODY_WEIGHT = 0.3;

export function similarityScore(
  a: SimilarCandidate,
  b: SimilarCandidate,
): number {
  return (
    TITLE_WEIGHT * dice(trigrams(a.title), trigrams(b.title)) +
    BODY_WEIGHT * dice(trigrams(a.body), trigrams(b.body))
  );
}

export function findSimilar<T extends SimilarCandidate>(
  candidate: SimilarCandidate,
  pool: T[],
  { threshold = 0.25, limit = 5 }: { threshold?: number; limit?: number } = {},
): Array<T & { score: number }> {
  const titleGrams = trigrams(candidate.title);
  const bodyGrams = trigrams(candidate.body);
  return pool
    .map((item) => ({
      ...item,
      score:
        TITLE_WEIGHT * dice(titleGrams, trigrams(item.title)) +
        BODY_WEIGHT * dice(bodyGrams, trigrams(item.body)),
    }))
    .filter((item) => item.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

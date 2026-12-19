export type ProposalVersionSource =
  | "PUBLISHED"
  | "EDITED"
  | "AMENDMENT_ACCEPTED"
  | "BASELINE";

export type ProposalTextSnapshot = {
  title: string;
  body: string;
  categoryId: string | null;
};

export type VersionRow = ProposalTextSnapshot & {
  number: number;
  source: ProposalVersionSource;
  authorId: string | null;
  actorId: string | null;
  amendmentId: string | null;
  createdAt: Date;
};

function normalise(text: string): string {
  return text.replace(/\r\n/g, "\n").trimEnd();
}

export function hasProposalChanges(
  prev: ProposalTextSnapshot,
  next: ProposalTextSnapshot,
): boolean {
  if (normalise(prev.title) !== normalise(next.title)) return true;
  if (normalise(prev.body) !== normalise(next.body)) return true;
  return (prev.categoryId ?? null) !== (next.categoryId ?? null);
}

export function buildVersionTimeline(
  rows: VersionRow[],
  current: ProposalTextSnapshot & {
    publishedAt: Date | null;
    authorId: string;
    editedAt: Date | null;
  },
): VersionRow[] {
  if (rows.length > 0) return [...rows].sort((a, b) => a.number - b.number);
  if (!current.publishedAt) return [];
  return [
    {
      number: 1,
      source: "PUBLISHED",
      title: current.title,
      body: current.body,
      categoryId: current.categoryId,
      authorId: current.authorId,
      actorId: current.authorId,
      amendmentId: null,
      createdAt: current.publishedAt,
    },
  ];
}

export function versionPair(
  timeline: VersionRow[],
  n: number,
): { version: VersionRow; previous: VersionRow | null } | null {
  const index = timeline.findIndex((row) => row.number === n);
  if (index === -1) return null;
  const version = timeline[index]!;
  const previous = timeline
    .filter((row) => row.number < n)
    .sort((a, b) => b.number - a.number)[0];
  return { version, previous: previous ?? null };
}

const SOURCE_LABELS: Record<ProposalVersionSource, string> = {
  PUBLISHED: "Published",
  EDITED: "Edited by the author",
  AMENDMENT_ACCEPTED: "Amendment accepted",
  BASELINE: "Text before version history",
};

export function versionSourceLabel(source: ProposalVersionSource): string {
  return SOURCE_LABELS[source];
}

export function nextVersionNumber(current: number): {
  baseline: boolean;
  number: number;
} {
  if (current === 0) return { baseline: true, number: 2 };
  return { baseline: false, number: current + 1 };
}

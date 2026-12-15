/**
 * Word-level diff for amendment previews. Text is split into word and
 * whitespace tokens, the longest common subsequence keeps unchanged runs, and
 * each changed region is reported as one delete followed by one insert.
 */

export type DiffOp = "equal" | "insert" | "delete";
export type DiffPart = { op: DiffOp; text: string };

/** Above this many tokens on either side the whole text counts as replaced. */
export const MAX_DIFF_TOKENS = 4000;
/** Cap on the LCS table (cells) after the common prefix and suffix are trimmed. */
const MAX_TABLE_CELLS = 4_000_000;

export function tokenize(text: string): string[] {
  return text.match(/\s+|\S+/gu) ?? [];
}

const isWhitespace = (text: string) => /^\s+$/u.test(text);

function push(parts: DiffPart[], op: DiffOp, text: string) {
  if (text === "") return;
  const last = parts[parts.length - 1];
  if (last?.op === op) last.text += text;
  else parts.push({ op, text });
}

function lcsDiff(a: string[], b: string[]): DiffPart[] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }

  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push(parts, "equal", a[i]!);
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      push(parts, "delete", a[i]!);
      i++;
    } else {
      push(parts, "insert", b[j]!);
      j++;
    }
  }
  while (i < n) push(parts, "delete", a[i++]!);
  while (j < m) push(parts, "insert", b[j++]!);
  return parts;
}

/**
 * Whitespace kept between two changes reads as noise ("a b" to "x y" would
 * otherwise keep the space). Fold it into the surrounding change, then
 * regroup each changed region as delete then insert.
 */
function cleanup(parts: DiffPart[]): DiffPart[] {
  const folded: DiffPart[] = [];
  parts.forEach((part, index) => {
    const prev = parts[index - 1];
    const next = parts[index + 1];
    if (
      part.op === "equal" &&
      isWhitespace(part.text) &&
      prev &&
      next &&
      prev.op !== "equal" &&
      next.op !== "equal"
    ) {
      folded.push({ op: "delete", text: part.text });
      folded.push({ op: "insert", text: part.text });
    } else {
      folded.push(part);
    }
  });

  const result: DiffPart[] = [];
  let deleted = "";
  let inserted = "";
  const flush = () => {
    push(result, "delete", deleted);
    push(result, "insert", inserted);
    deleted = "";
    inserted = "";
  };
  for (const part of folded) {
    if (part.op === "delete") deleted += part.text;
    else if (part.op === "insert") inserted += part.text;
    else {
      flush();
      push(result, "equal", part.text);
    }
  }
  flush();
  return result;
}

export function diffWords(before: string, after: string): DiffPart[] {
  if (before === after) return before === "" ? [] : [{ op: "equal", text: before }];

  const a = tokenize(before);
  const b = tokenize(after);
  if (a.length > MAX_DIFF_TOKENS || b.length > MAX_DIFF_TOKENS) {
    const parts: DiffPart[] = [];
    push(parts, "delete", before);
    push(parts, "insert", after);
    return parts;
  }

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const parts: DiffPart[] = [];
  push(parts, "equal", a.slice(0, start).join(""));

  if (midA.length * midB.length > MAX_TABLE_CELLS) {
    push(parts, "delete", midA.join(""));
    push(parts, "insert", midB.join(""));
  } else {
    for (const part of lcsDiff(midA, midB)) push(parts, part.op, part.text);
  }

  push(parts, "equal", a.slice(endA).join(""));
  return cleanup(parts);
}

/** True when the diff has at least one change. */
export function hasChanges(parts: DiffPart[]): boolean {
  return parts.some((p) => p.op !== "equal");
}

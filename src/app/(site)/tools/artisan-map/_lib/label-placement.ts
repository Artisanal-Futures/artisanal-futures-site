export type LabelItem = {
  id: string;
  x: number;
  y: number;
  r: number;
  width: number;
  height: number;
  priority: number;
  /** Always gets a label: falls back to a nudged spot, then to an overlap. */
  required?: boolean;
};

export type LabelPlacement = {
  /** Text anchor point; y is the vertical center of the label box. */
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
};

export type Box = { x0: number; y0: number; x1: number; y1: number };

const GAP = 4;

const overlaps = (a: Box, b: Box) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** `bounds`, when given, keeps every label fully inside it (e.g. the viewport). */
export function placeLabels(
  items: LabelItem[],
  bounds?: Box,
): Map<string, LabelPlacement | null> {
  const nodeBoxes = items.map((n) => ({
    id: n.id,
    box: { x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.y + n.r },
  }));
  const placedBoxes: Box[] = [];
  const result = new Map<string, LabelPlacement | null>();

  const sorted = [...items].sort((a, b) => b.priority - a.priority);
  for (const item of sorted) {
    const off = item.r + GAP;
    const { x, y, width: w, height: h } = item;
    const candidates: { p: LabelPlacement; box: Box }[] = [
      {
        p: { x: x + off, y, anchor: "start" },
        box: { x0: x + off, y0: y - h / 2, x1: x + off + w, y1: y + h / 2 },
      },
      {
        p: { x: x - off, y, anchor: "end" },
        box: { x0: x - off - w, y0: y - h / 2, x1: x - off, y1: y + h / 2 },
      },
      {
        p: { x, y: y + off + h / 2, anchor: "middle" },
        box: { x0: x - w / 2, y0: y + off, x1: x + w / 2, y1: y + off + h },
      },
      {
        p: { x, y: y - off - h / 2, anchor: "middle" },
        box: { x0: x - w / 2, y0: y - off - h, x1: x + w / 2, y1: y - off },
      },
    ];

    if (item.required) {
      // Same sides, nudged up or down a line at a time.
      for (const step of [1, -1, 2, -2]) {
        const dy = step * (h + 2);
        for (const c of candidates.slice(0, 2)) {
          candidates.push({
            p: { ...c.p, y: c.p.y + dy },
            box: { ...c.box, y0: c.box.y0 + dy, y1: c.box.y1 + dy },
          });
        }
      }
    }

    const inBounds = (c: { box: Box }) =>
      !bounds ||
      (c.box.x0 >= bounds.x0 &&
        c.box.x1 <= bounds.x1 &&
        c.box.y0 >= bounds.y0 &&
        c.box.y1 <= bounds.y1);
    const clear = (c: { box: Box }) =>
      !placedBoxes.some((b) => overlaps(b, c.box)) &&
      !nodeBoxes.some((n) => n.id !== item.id && overlaps(n.box, c.box));

    let chosen = candidates.find((c) => inBounds(c) && clear(c));
    // A required label is never dropped: take the first spot inside bounds.
    if (!chosen && item.required) chosen = candidates.find(inBounds);
    if (chosen) placedBoxes.push(chosen.box);
    result.set(item.id, chosen?.p ?? null);
  }
  return result;
}

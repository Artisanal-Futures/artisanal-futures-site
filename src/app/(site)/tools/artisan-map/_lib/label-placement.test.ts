/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LabelItem } from "./label-placement";

import { placeLabels } from "./label-placement";

const item = (o: Partial<LabelItem> & { id: string }): LabelItem => ({
  x: 0,
  y: 0,
  r: 10,
  width: 40,
  height: 12,
  priority: 1,
  ...o,
});

function boxOf(i: LabelItem, p: { x: number; y: number; anchor: string }) {
  const x0 =
    p.anchor === "start"
      ? p.x
      : p.anchor === "end"
        ? p.x - i.width
        : p.x - i.width / 2;
  return {
    x0,
    y0: p.y - i.height / 2,
    x1: x0 + i.width,
    y1: p.y + i.height / 2,
  };
}
const hit = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

describe("placeLabels", () => {
  it("places a lone label to the right", () => {
    const out = placeLabels([item({ id: "a" })]);
    assert.deepEqual(out.get("a"), { x: 14, y: 0, anchor: "start" });
  });

  it("never overlaps other labels or nodes", () => {
    const items = [
      item({ id: "a", x: 0, y: 0, priority: 3 }),
      item({ id: "b", x: 30, y: 5, priority: 2 }),
      item({ id: "c", x: 60, y: -4, priority: 1 }),
      item({ id: "d", x: 20, y: 40, priority: 0 }),
    ];
    const out = placeLabels(items);
    const boxes: { id: string; box: ReturnType<typeof boxOf> }[] = [];
    for (const i of items) {
      const p = out.get(i.id);
      if (p) boxes.push({ id: i.id, box: boxOf(i, p) });
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        assert.ok(!hit(boxes[i]!.box, boxes[j]!.box));
      }
      for (const n of items) {
        if (n.id === boxes[i]!.id) continue;
        const nb = {
          x0: n.x - n.r,
          y0: n.y - n.r,
          x1: n.x + n.r,
          y1: n.y + n.r,
        };
        assert.ok(!hit(boxes[i]!.box, nb));
      }
    }
  });

  it("gives a contested spot to the higher priority", () => {
    const lo = item({ id: "lo", x: 0, y: 0, r: 2, priority: 1 });
    const hi = item({ id: "hi", x: 20, y: 0, r: 2, priority: 9 });
    const out = placeLabels([lo, hi]);
    assert.equal(out.get("hi")!.anchor, "start");
    assert.notDeepEqual(out.get("lo"), { x: 6, y: 0, anchor: "start" });
  });

  it("returns null when nothing fits", () => {
    const items = [
      item({ id: "a", x: 0, y: 0, r: 4, width: 200, height: 40, priority: 1 }),
      item({ id: "b", x: 0, y: 70, r: 40, priority: 0, width: 5, height: 5 }),
      item({ id: "c", x: 110, y: 0, r: 40, priority: 0, width: 5, height: 5 }),
      item({ id: "d", x: -110, y: 0, r: 40, priority: 0, width: 5, height: 5 }),
      item({ id: "e", x: 0, y: -70, r: 40, priority: 0, width: 5, height: 5 }),
    ];
    assert.equal(placeLabels(items).get("a"), null);
  });
});

describe("placeLabels bounds", () => {
  it("flips a label to the side that fits inside the bounds", () => {
    const out = placeLabels(
      [{ id: "a", x: 95, y: 50, r: 5, width: 40, height: 10, priority: 1 }],
      { x0: 0, y0: 0, x1: 100, y1: 100 },
    );
    assert.equal(out.get("a")?.anchor, "end");
  });
});

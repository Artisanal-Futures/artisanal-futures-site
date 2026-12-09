/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { computeThemesLayout } from "./themes-layout";

const nodes = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, r: 12 }));
const edges = [
  { a: "n0", b: "n1", strength: 4 },
  { a: "n1", b: "n2", strength: 3 },
  { a: "n0", b: "n2", strength: 3 },
  { a: "n3", b: "n4", strength: 4 },
  { a: "n4", b: "n5", strength: 3 },
  { a: "n3", b: "n5", strength: 3 },
];
const box = { width: 800, height: 600 };
const dist = (m: Map<string, { x: number; y: number }>, a: string, b: string) =>
  Math.hypot(m.get(a)!.x - m.get(b)!.x, m.get(a)!.y - m.get(b)!.y);

describe("computeThemesLayout", () => {
  it("is deterministic and does not mutate inputs", () => {
    const snap = JSON.stringify({ nodes, edges });
    const a = computeThemesLayout(nodes, edges, box);
    const b = computeThemesLayout(nodes, edges, box);
    assert.deepEqual([...a], [...b]);
    assert.equal(JSON.stringify({ nodes, edges }), snap);
  });

  it("keeps nodes inside the padded bounds", () => {
    const out = computeThemesLayout(nodes, edges, { ...box, padding: 70 });
    for (const [id, p] of out) {
      const r = nodes.find((n) => n.id === id)!.r;
      assert.ok(p.x - r >= 70 - 1e-6 && p.x + r <= 800 - 70 + 1e-6);
      assert.ok(p.y - r >= 70 - 1e-6 && p.y + r <= 600 - 70 + 1e-6);
    }
  });

  it("caps scaling in a huge box", () => {
    const two = [
      { id: "a", r: 10 },
      { id: "b", r: 10 },
    ];
    const out = computeThemesLayout(two, [{ a: "a", b: "b", strength: 4 }], {
      width: 5000,
      height: 5000,
    });
    assert.ok(dist(out, "a", "b") < 300);
  });

  it("pulls connected pairs closer than the median unconnected pair", () => {
    const out = computeThemesLayout(nodes, edges, box);
    const connected = new Set(edges.map((e) => [e.a, e.b].sort().join()));
    const un: number[] = [];
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const key = [nodes[i]!.id, nodes[j]!.id].sort().join();
        if (!connected.has(key)) un.push(dist(out, nodes[i]!.id, nodes[j]!.id));
      }
    un.sort((a, b) => a - b);
    const median = un[Math.floor(un.length / 2)]!;
    for (const e of edges) assert.ok(dist(out, e.a, e.b) < median);
  });

  it("handles empty and single node", () => {
    assert.equal(computeThemesLayout([], [], box).size, 0);
    assert.deepEqual(
      computeThemesLayout([{ id: "a", r: 5 }], [], box).get("a"),
      { x: 400, y: 300 },
    );
  });

  it("warm start stays close to a settled layout", () => {
    const first = computeThemesLayout(nodes, edges, box);
    const again = computeThemesLayout(nodes, edges, {
      ...box,
      seedPositions: first,
    });
    for (const [id, p] of first) {
      const q = again.get(id)!;
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 120);
    }
  });
});

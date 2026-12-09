/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { arcCoordinates, connectionFeatures } from "./arcs";

describe("arcCoordinates", () => {
  it("keeps exact endpoints and samples steps+1 points", () => {
    const a: [number, number] = [-83, 42];
    const b: [number, number] = [-87.6, 41.9];
    const pts = arcCoordinates(a, b);
    assert.equal(pts.length, 25);
    assert.deepEqual(pts[0], a);
    assert.deepEqual(pts[24], b);
  });

  it("offsets the midpoint perpendicular by about bend * distance", () => {
    const pts = arcCoordinates([0, 0], [10, 0], { bend: 0.2, steps: 2 });
    const mid = pts[1]!;
    assert.ok(Math.abs(mid[0] - 5) < 0.05);
    // quadratic midpoint sits at half the control offset: 0.1 * dist (radians)
    const expected = (0.1 * (10 * Math.PI)) / 180;
    const y = Math.log(Math.tan(Math.PI / 4 + (mid[1] * Math.PI) / 360));
    assert.ok(Math.abs(y - expected) < 1e-6);
    assert.ok(mid[1] > 0);
  });

  it("bends to opposite sides when endpoints swap (callers order by id)", () => {
    const a: [number, number] = [-83, 42];
    const b: [number, number] = [-80, 42];
    const up = arcCoordinates(a, b)[12]![1];
    const down = arcCoordinates(b, a)[12]![1];
    assert.ok(up > 42 && down < 42);
  });

  it("returns a 2-point line for equal points", () => {
    assert.deepEqual(arcCoordinates([1, 2], [1, 2]), [
      [1, 2],
      [1, 2],
    ]);
  });
});

describe("connectionFeatures", () => {
  const positions = new Map<string, [number, number]>([
    ["m", [-83, 42]],
    ["a", [-80, 40]],
    ["z", [-85, 44]],
    ["b", [-81, 41]],
  ]);
  const focusOf = (id: string) => ({ id, location: null });

  it("drops peers without positions and carries properties", () => {
    const fc = connectionFeatures({
      focus: focusOf("m"),
      peers: [
        { id: "a", strength: 3, complement: true },
        { id: "nope", strength: 1, complement: false },
        { id: "b", strength: 4, complement: false, recorded: true },
      ],
      positions,
    });
    assert.equal(fc.features.length, 2);
    assert.deepEqual(fc.features[0]!.properties, {
      peerId: "a",
      strength: 3,
      complement: true,
      recorded: false,
    });
    assert.equal(fc.features[1]!.properties.recorded, true);
  });

  it("orients focus to peer for either id order, with the same curve", () => {
    const peer = { strength: 2, complement: false };
    const one = connectionFeatures({
      focus: focusOf("m"),
      peers: [
        { id: "a", ...peer },
        { id: "z", ...peer },
      ],
      positions,
    });
    for (const f of one.features) {
      assert.deepEqual(f.geometry.coordinates[0], [-83, 42]);
    }
    assert.deepEqual(one.features[0]!.geometry.coordinates.at(-1), [-80, 40]);
    assert.deepEqual(one.features[1]!.geometry.coordinates.at(-1), [-85, 44]);

    const swapped = connectionFeatures({
      focus: focusOf("a"),
      peers: [{ id: "m", ...peer }],
      positions,
    });
    const rev = [...swapped.features[0]!.geometry.coordinates].reverse();
    one.features[0]!.geometry.coordinates.forEach((p, i) => {
      assert.ok(Math.abs(p[0]! - rev[i]![0]!) < 1e-9);
      assert.ok(Math.abs(p[1]! - rev[i]![1]!) < 1e-9);
    });
  });
});

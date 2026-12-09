/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MapShop } from "./types";
import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import type { MapConnection } from "~/lib/constants/shop-connections";

import {
  buildRelatedness,
  categoryParentsFromTree,
  connectionLabel,
  describeReasons,
  edgesAmong,
  isGenericCategory,
  placePeers,
  RELATED_WEIGHTS,
  strengthOf,
  THEME_ATTRIBUTES,
  visiblePeers,
} from "./related";
import { mapShop } from "./test-shop";

const collab = (
  offerTags: CollaborationTag[],
  needTags: CollaborationTag[],
): NonNullable<MapShop["collab"]> => ({
  offerTags,
  needTags,
  offers: null,
  needs: null,
});

const shop = (id: string, o: Partial<MapShop> = {}) =>
  mapShop({ id, name: id, ...o });

const parents = new Map<string, string>([
  ["Bread", "Food"],
  ["Jam", "Food"],
  ["Rings", "Jewelry"],
]);

const build = (shops: MapShop[]) =>
  buildRelatedness(shops, { categoryParents: parents });

const peerOf = (rel: ReturnType<typeof build>, from: string, to: string) =>
  rel.byShop.get(from)?.find((p) => p.id === to);

describe("complement", () => {
  const rel = build([
    shop("a", { collab: collab(["Storage space"], ["Local delivery"]) }),
    shop("b", { collab: collab(["Local delivery"], ["Storage space"]) }),
  ]);

  it("scores both directions with flipped offers/needs reasons", () => {
    const ab = peerOf(rel, "a", "b")!;
    const ba = peerOf(rel, "b", "a")!;
    assert.equal(ab.score, RELATED_WEIGHTS.complement * 2);
    assert.deepEqual(ab.reasons, [
      { kind: "offers", tag: "Local delivery" },
      { kind: "needs", tag: "Storage space" },
    ]);
    assert.deepEqual(ba.reasons, [
      { kind: "offers", tag: "Storage space" },
      { kind: "needs", tag: "Local delivery" },
    ]);
    assert.equal(rel.edges[0]!.complement, true);
  });

  it("one-way complement only has one reason", () => {
    const r = build([
      shop("a", { collab: collab([], ["Referrals"]) }),
      shop("b", { collab: collab(["Referrals"], []) }),
    ]);
    assert.deepEqual(peerOf(r, "a", "b")!.reasons, [
      { kind: "offers", tag: "Referrals" },
    ]);
    assert.deepEqual(peerOf(r, "b", "a")!.reasons, [
      { kind: "needs", tag: "Referrals" },
    ]);
  });
});

describe("sharedNeed", () => {
  it("scores 1 per shared need", () => {
    const rel = build([
      shop("a", { collab: collab([], ["Referrals"]) }),
      shop("b", { collab: collab([], ["Referrals"]) }),
    ]);
    const p = peerOf(rel, "a", "b")!;
    assert.equal(p.score, 1);
    assert.deepEqual(p.reasons, [{ kind: "sharedNeed", tag: "Referrals" }]);
  });

  it("shared offers alone do not relate shops", () => {
    const rel = build([
      shop("a", { collab: collab(["Referrals"], []) }),
      shop("b", { collab: collab(["Referrals"], []) }),
    ]);
    assert.equal(rel.edges.length, 0);
  });
});

describe("categories", () => {
  it("exact match beats parent-only", () => {
    const rel = build([
      shop("a", { categories: ["Bread"] }),
      shop("b", { categories: ["Bread"] }),
      shop("c", { categories: ["Jam"] }),
    ]);
    assert.equal(peerOf(rel, "a", "b")!.score, 1);
    assert.equal(peerOf(rel, "a", "c"), undefined);
  });

  it("does not count the parent when a shared child explains it", () => {
    const rel = build([
      shop("a", { categories: ["Bread", "Jam"] }),
      shop("b", { categories: ["Bread", "Jam"] }),
    ]);
    const p = peerOf(rel, "a", "b")!;
    assert.equal(p.score, 2);
    assert.ok(
      p.reasons.every((r) => r.kind === "category" && r.level === "leaf"),
    );
  });

  it("counts a shared parent once even with several children", () => {
    const rel = buildRelatedness(
      [
        shop("a", { categories: ["Bread", "Jam"] }),
        shop("b", {
          categories: ["Cake", "Pie"],
          attributeTags: [],
          collab: collab([], ["Referrals"]),
        }),
        shop("c", { collab: collab([], ["Referrals"]) }),
      ],
      {
        categoryParents: new Map([
          ["Bread", "Food"],
          ["Jam", "Food"],
          ["Cake", "Food"],
          ["Pie", "Food"],
        ]),
      },
    );
    assert.equal(peerOf(rel, "a", "b"), undefined);
    assert.equal(peerOf(rel, "b", "c")!.score, 1);
  });

  it("a shared leaf under the parent adds no parent score", () => {
    const rel = build([
      shop("a", {
        categories: ["Bread", "Jam"],
        attributeTags: ["Sustainability"],
      }),
      shop("b", { categories: ["Jam"], attributeTags: ["Sustainability"] }),
    ]);
    assert.equal(peerOf(rel, "a", "b")!.score, 1.5);
  });

  it("parent-only match gives 0.5, once, with a parent reason", () => {
    const rel = build([
      shop("a", {
        categories: ["Bread"],
        attributeTags: ["Sustainability"],
        collab: collab([], ["Referrals"]),
      }),
      shop("b", {
        categories: ["Jam"],
        attributeTags: ["Sustainability"],
        collab: collab([], ["Referrals"]),
      }),
    ]);
    const p = peerOf(rel, "a", "b")!;
    assert.equal(p.score, 2);
    assert.deepEqual(
      p.reasons.filter((r) => r.kind === "category"),
      [{ kind: "category", name: "Food", level: "parent" }],
    );
  });
});

describe("themes", () => {
  it("scores 0.5 per theme attribute and ignores ownership", () => {
    const rel = build([
      shop("a", {
        attributeTags: [
          "Sustainability",
          "Black Owned",
          "Woman Owned",
          "LGBTQ/Gender neutral",
        ],
        collab: collab([], ["Referrals"]),
      }),
      shop("b", {
        attributeTags: [
          "Sustainability",
          "Black Owned",
          "Woman Owned",
          "LGBTQ/Gender neutral",
        ],
        collab: collab([], ["Referrals"]),
      }),
    ]);
    assert.equal(peerOf(rel, "a", "b")!.score, 1.5);
    assert.ok(!THEME_ATTRIBUTES.includes("Black Owned"));
  });

  it("themes alone never make an edge below the threshold", () => {
    const rel = build([
      shop("a", { attributeTags: ["Sustainability"] }),
      shop("b", { attributeTags: ["Sustainability"] }),
    ]);
    assert.equal(rel.edges.length, 0);
    assert.deepEqual(rel.byShop.get("a"), []);
  });

  it("two themes reach the threshold", () => {
    const tags = ["Sustainability", "Food Sovereignty"];
    const rel = build([
      shop("a", { attributeTags: tags }),
      shop("b", { attributeTags: tags }),
    ]);
    assert.equal(rel.edges.length, 1);
  });
});

describe("structure", () => {
  const shops = [
    shop("c", { name: "Charlie", categories: ["Bread"] }),
    shop("a", { name: "Alpha", categories: ["Bread"] }),
    shop("b", {
      name: "Bravo",
      categories: ["Bread"],
      collab: collab([], ["Referrals"]),
    }),
    shop("d", { name: "Delta", collab: collab(["Referrals"], []) }),
    shop("e", { name: "Echo" }),
  ];
  const rel = build(shops);

  it("is symmetric, with unique a<b edges and no self edges", () => {
    const seen = new Set<string>();
    for (const e of rel.edges) {
      assert.ok(e.a < e.b);
      assert.ok(!seen.has(e.a + e.b));
      seen.add(e.a + e.b);
      assert.equal(peerOf(rel, e.a, e.b)!.score, peerOf(rel, e.b, e.a)!.score);
    }
    for (const [id, peers] of rel.byShop) {
      assert.ok(peers.every((p) => p.id !== id));
    }
  });

  it("lists isolated shops with no peers", () => {
    assert.deepEqual(rel.byShop.get("e"), []);
  });

  it("sorts by score desc then name", () => {
    const r = build([
      shop("x", {
        name: "X",
        categories: ["Bread"],
        collab: collab([], ["Referrals"]),
      }),
      shop("y", { name: "Zed", categories: ["Bread"] }),
      shop("z", { name: "Amy", categories: ["Bread"] }),
      shop("w", { name: "Big", collab: collab(["Referrals"], []) }),
    ]);
    assert.deepEqual(
      r.byShop.get("x")!.map((p) => p.id),
      ["w", "z", "y"],
    );
  });
});

describe("strength", () => {
  it("buckets scores", () => {
    assert.equal(strengthOf(1), 1);
    assert.equal(strengthOf(1.5), 1);
    assert.equal(strengthOf(3.5), 3);
    assert.equal(strengthOf(7), 4);
  });

  it("applies to built edges", () => {
    const rel = build([
      shop("a", {
        collab: collab(["Storage space"], ["Local delivery", "Referrals"]),
      }),
      shop("b", {
        collab: collab(["Local delivery", "Referrals"], ["Storage space"]),
      }),
    ]);
    assert.equal(rel.edges[0]!.score, 9);
    assert.equal(rel.edges[0]!.strength, 4);
  });
});

describe("visiblePeers / edgesAmong", () => {
  const rel = build([
    shop("a", { categories: ["Bread"], collab: collab([], ["Referrals"]) }),
    shop("b", { categories: ["Bread"] }),
    shop("c", { collab: collab(["Referrals"], []) }),
    shop("d", {
      categories: ["Bread"],
      collab: collab(["Storage space"], ["Referrals"]),
    }),
  ]);

  it("splits visible from hidden", () => {
    const { peers, hidden } = visiblePeers(rel, "a", new Set(["a", "b"]));
    assert.deepEqual(
      peers.map((p) => p.id),
      ["b"],
    );
    assert.equal(hidden, 2);
    assert.deepEqual(visiblePeers(rel, "nope", new Set()), {
      peers: [],
      hidden: 0,
    });
  });

  it("filters edges by visibility and strength", () => {
    const all = new Set(["a", "b", "c", "d"]);
    assert.equal(edgesAmong(rel, all, 1).length, rel.edges.length);
    const strong = edgesAmong(rel, all, 3);
    assert.ok(strong.length > 0 && strong.every((e) => e.strength >= 3));
    assert.ok(
      edgesAmong(rel, new Set(["a", "b"]), 1).every(
        (e) => e.a !== "c" && e.b !== "c" && e.a !== "d" && e.b !== "d",
      ),
    );
  });
});

describe("inverted index", () => {
  it("matches a brute-force O(n^2) reference", () => {
    const tags: CollaborationTag[] = [
      "Local delivery",
      "Storage space",
      "Referrals",
      "Skills & labor",
    ];
    const cats = ["Bread", "Jam", "Rings", "Soap", "Candles"];
    const attrs = [...THEME_ATTRIBUTES, "Black Owned", "Woman Owned"];
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const pick = <T>(list: readonly T[], k: number) => [
      ...new Set(Array.from({ length: k }, () => list[rnd(list.length)]!)),
    ];
    const shops = Array.from({ length: 60 }, (_, i) =>
      shop(`s${String(i).padStart(2, "0")}`, {
        categories: pick(cats, rnd(3)),
        attributeTags: pick(attrs, rnd(4)),
        collab:
          rnd(3) === 0 ? null : collab(pick(tags, rnd(3)), pick(tags, rnd(3))),
      }),
    );
    const rel = build(shops);

    const set = (xs: readonly string[] | undefined) => new Set(xs ?? []);
    const inter = (a: Set<string>, b: Set<string>) =>
      [...a].filter((x) => b.has(x));
    const expected = new Map<string, number>();
    for (let i = 0; i < shops.length; i++) {
      for (let j = i + 1; j < shops.length; j++) {
        const x = shops[i]!;
        const y = shops[j]!;
        const xo = set(x.collab?.offerTags);
        const xn = set(x.collab?.needTags);
        const yo = set(y.collab?.offerTags);
        const yn = set(y.collab?.needTags);
        let s =
          (inter(xn, yo).length + inter(yn, xo).length) * 3 +
          inter(xn, yn).length;
        const xc = set(x.categories);
        const yc = set(y.categories);
        const leaves = inter(xc, yc);
        s += leaves.length;
        const xp = new Set([...xc].flatMap((c) => parents.get(c) ?? []));
        const yp = new Set([...yc].flatMap((c) => parents.get(c) ?? []));
        const explained = new Set(leaves.flatMap((c) => parents.get(c) ?? []));
        s += inter(xp, yp).filter((p) => !explained.has(p)).length * 0.5;
        const themes = (t: MapShop) =>
          new Set(t.attributeTags.filter((a) => THEME_ATTRIBUTES.includes(a)));
        s += inter(themes(x), themes(y)).length * 0.5;
        if (s >= 1) expected.set(`${x.id}|${y.id}`, s);
      }
    }
    const actual = new Map(rel.edges.map((e) => [`${e.a}|${e.b}`, e.score]));
    assert.deepEqual(actual, expected);
    assert.ok(expected.size > 50);
  });
});

describe("describeReasons", () => {
  it("groups reasons into card copy buckets", () => {
    assert.deepEqual(
      describeReasons([
        { kind: "offers", tag: "Referrals" },
        { kind: "needs", tag: "Storage space" },
        { kind: "sharedNeed", tag: "Local delivery" },
        { kind: "category", name: "Bread", level: "leaf" },
        { kind: "category", name: "Food", level: "parent" },
        { kind: "theme", name: "Sustainability" },
      ]),
      {
        recorded: [],
        notes: [],
        offers: ["Referrals"],
        needs: ["Storage space"],
        shared: ["Local delivery", "Bread", "Food", "Sustainability"],
      },
    );
  });

  it("reads recorded ties with their notes, once each", () => {
    assert.deepEqual(
      describeReasons([
        {
          kind: "recorded",
          connectionKind: "SAME_PLACE",
          direction: "backward",
          note: "Share the Dabls campus",
        },
        {
          kind: "recorded",
          connectionKind: "FAMILY",
          direction: "forward",
          note: null,
        },
        { kind: "theme", name: "African Culture" },
      ]),
      {
        recorded: ["Same campus", "Family"],
        notes: ["Share the Dabls campus"],
        offers: [],
        needs: [],
        shared: ["African Culture"],
      },
    );
  });
});

describe("recorded connections", () => {
  let n = 0;
  const link = (
    kind: MapConnection["kind"],
    from: string,
    to: string,
    note: string | null = null,
  ): MapConnection => ({
    id: `c${n++}`,
    kind,
    note,
    fromShopId: from,
    to: to.startsWith("place:")
      ? { type: "place", placeId: to.slice("place:".length) }
      : { type: "shop", shopId: to },
  });
  const withRecorded = (shops: MapShop[], recorded: MapConnection[]) =>
    buildRelatedness(shops, { categoryParents: parents, recorded });

  it("survives when the shops share nothing, at strength 4", () => {
    const rel = withRecorded(
      [shop("olive"), shop("dabls")],
      [link("SAME_PLACE", "olive", "dabls", "One campus")],
    );
    assert.equal(rel.edges.length, 1);
    assert.equal(rel.edges[0]!.strength, 4);
    assert.equal(rel.edges[0]!.recorded, true);
    assert.equal(rel.edges[0]!.complement, false);
    const peer = peerOf(rel, "olive", "dabls")!;
    assert.equal(peer.recorded, true);
    assert.equal(peer.strength, 4);
    assert.equal(peer.score, RELATED_WEIGHTS.recorded);
  });

  it("forces strength 4 on top of a weak inferred link", () => {
    const rel = withRecorded(
      [
        shop("a", { categories: ["Bread"] }),
        shop("b", { categories: ["Bread"] }),
      ],
      [link("WORKS_WITH", "a", "b")],
    );
    const p = peerOf(rel, "a", "b")!;
    assert.equal(p.strength, 4);
    assert.equal(p.score, 1 + RELATED_WEIGHTS.recorded);
    assert.deepEqual(p.reasons, [
      {
        kind: "recorded",
        connectionKind: "WORKS_WITH",
        direction: "forward",
        note: null,
      },
      { kind: "category", name: "Bread", level: "leaf" },
    ]);
  });

  it("two-way kinds read the same from both sides, and count once", () => {
    const rel = withRecorded(
      [shop("olive"), shop("dabls")],
      [
        link("FAMILY", "olive", "dabls"),
        link("FAMILY", "dabls", "olive"),
        link("SAME_PLACE", "dabls", "olive"),
      ],
    );
    const fromOlive = describeReasons(peerOf(rel, "olive", "dabls")!.reasons);
    const fromDabls = describeReasons(peerOf(rel, "dabls", "olive")!.reasons);
    assert.deepEqual(fromOlive.recorded, ["Family", "Same campus"]);
    assert.deepEqual(fromDabls.recorded, ["Family", "Same campus"]);
    assert.equal(
      peerOf(rel, "olive", "dabls")!.score,
      RELATED_WEIGHTS.recorded * 2,
    );
  });

  it("SOLD_AT reads 'Sold at' from the maker and 'Stocks' from the seller", () => {
    const rel = withRecorded(
      [shop("candles"), shop("coop")],
      [link("SOLD_AT", "candles", "coop", "Pillar candles")],
    );
    const maker = describeReasons(peerOf(rel, "candles", "coop")!.reasons);
    const seller = describeReasons(peerOf(rel, "coop", "candles")!.reasons);
    assert.deepEqual(maker.recorded, ["Sold at"]);
    assert.deepEqual(seller.recorded, ["Stocks"]);
    assert.deepEqual(maker.notes, ["Pillar candles"]);
    assert.equal(connectionLabel("RUNS", "forward"), "Runs");
    assert.equal(connectionLabel("RUNS", "backward"), "Run by");
  });

  it("lists recorded peers first", () => {
    const rel = withRecorded(
      [
        shop("a", { collab: collab(["Referrals"], ["Local delivery"]) }),
        shop("b", { collab: collab(["Local delivery"], ["Referrals"]) }),
        shop("z"),
      ],
      [link("FAMILY", "a", "z")],
    );
    assert.deepEqual(
      rel.byShop.get("a")!.map((p) => p.id),
      ["z", "b"],
    );
    assert.equal(peerOf(rel, "a", "b")!.recorded, false);
    assert.equal(rel.edges.find((e) => e.b === "b")!.recorded, false);
  });

  it("keeps places out of shop peers and indexes them both ways", () => {
    const rel = withRecorded(
      [shop("candles"), shop("olive")],
      [
        link("SOLD_AT", "candles", "place:coop"),
        link("RUNS", "olive", "place:restaurant", "Opening in spring"),
        link("SOLD_AT", "olive", "place:coop"),
      ],
    );
    assert.equal(rel.edges.length, 0);
    assert.deepEqual(rel.byShop.get("candles"), []);
    assert.deepEqual(rel.placesByShop.get("olive"), [
      {
        place: "restaurant",
        kind: "RUNS",
        note: "Opening in spring",
        direction: "forward",
      },
      { place: "coop", kind: "SOLD_AT", note: null, direction: "forward" },
    ]);
    assert.deepEqual(
      rel.shopsByPlace.get("coop")!.map((l) => [l.shop, l.direction]),
      [
        ["candles", "backward"],
        ["olive", "backward"],
      ],
    );

    const { peers, hidden } = placePeers(rel, "coop", new Set(["candles"]));
    assert.deepEqual(
      peers.map((p) => p.id),
      ["candles"],
    );
    assert.equal(hidden, 1);
    assert.equal(peers[0]!.strength, 4);
    assert.deepEqual(describeReasons(peers[0]!.reasons).recorded, ["Stocks"]);
    assert.deepEqual(
      describeReasons(
        placePeers(rel, "restaurant", new Set(["olive"])).peers[0]!.reasons,
      ).recorded,
      ["Run by"],
    );
  });

  it("skips links to unknown shops and to itself", () => {
    const rel = withRecorded(
      [shop("a")],
      [
        link("FAMILY", "a", "ghost"),
        link("FAMILY", "ghost", "a"),
        link("FAMILY", "a", "a"),
        link("SOLD_AT", "ghost", "place:coop"),
      ],
    );
    assert.deepEqual(rel.edges, []);
    assert.equal(rel.shopsByPlace.size, 0);
  });

  it("an empty list changes nothing", () => {
    const shops = [
      shop("a", { categories: ["Bread"] }),
      shop("b", { categories: ["Bread"] }),
    ];
    assert.deepEqual(withRecorded(shops, []), build(shops));
  });
});

describe("categoryParentsFromTree", () => {
  it("maps children to parents", () => {
    const map = categoryParentsFromTree([
      { name: "Food", children: [{ name: "Bread" }, { name: "Jam" }] },
      { name: "Solo", children: [] },
      { name: "Nil", children: null },
    ]);
    assert.deepEqual(
      [...map],
      [
        ["Bread", "Food"],
        ["Jam", "Food"],
      ],
    );
  });
});

describe("generic categories", () => {
  it("never links shops through a catch-all category", () => {
    const a = mapShop({ id: "a", name: "A", categories: ["Miscellaneous"] });
    const b = mapShop({ id: "b", name: "B", categories: ["Miscellaneous"] });
    const rel = buildRelatedness([a, b], { categoryParents: new Map() });
    assert.deepEqual(rel.edges, []);
    assert.equal(isGenericCategory("Other"), true);
    assert.equal(isGenericCategory("Jewelry"), false);
  });
});

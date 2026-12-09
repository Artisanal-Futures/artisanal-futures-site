import type { MapShop } from "./types";
import type { CollaborationTag } from "~/lib/constants/collaboration-tags";
import type {
  MapConnection,
  ShopConnectionKindValue,
} from "~/lib/constants/shop-connections";
import { SHOP_CONNECTION_KIND_COPY } from "~/lib/constants/shop-connections";

export const RELATED_WEIGHTS = {
  /** One shop offers what the other needs. */
  complement: 3,
  /** Both shops are looking for the same kind of help. */
  sharedNeed: 1,
  /** Both sell in the same category. */
  category: 1,
  /** Same parent category, with no shared child under it. */
  parentCategory: 0.5,
  /** A shared theme attribute. */
  theme: 0.5,
  /** A connection an admin recorded; always the strongest link. */
  recorded: 10,
} as const;

/**
 * Attributes that signal shared values. Ownership attributes (Black Owned,
 * Woman Owned, LGBTQ/Gender neutral) are left out on purpose: they would
 * link nearly everyone to everyone.
 */
export const THEME_ATTRIBUTES: readonly string[] = [
  "Food Sovereignty",
  "Sustainability",
  "Community Education",
  "Worker Owned",
  "African American Culture",
  "African Culture",
  "African American Civil Rights",
];

export type RelationReason =
  /** The peer offers something this shop is looking for. */
  | { kind: "offers"; tag: CollaborationTag }
  /** The peer is looking for something this shop offers. */
  | { kind: "needs"; tag: CollaborationTag }
  | { kind: "sharedNeed"; tag: CollaborationTag }
  | { kind: "category"; name: string; level: "leaf" | "parent" }
  | { kind: "theme"; name: string }
  /** Recorded by an admin; `direction` is how it reads from this side. */
  | {
      kind: "recorded";
      connectionKind: ShopConnectionKindValue;
      direction: ConnectionDirection;
      note: string | null;
    };

/** "forward" reads from the connection's `from` shop, "backward" from its target. */
export type ConnectionDirection = "forward" | "backward";

export type Strength = 1 | 2 | 3 | 4;

export type RelatedPeer = {
  id: string;
  score: number;
  strength: Strength;
  reasons: RelationReason[];
  /** At least one recorded connection. */
  recorded: boolean;
};

/** A recorded link between a shop and a place, from one side. */
export type PlaceLink = {
  kind: ShopConnectionKindValue;
  note: string | null;
  direction: ConnectionDirection;
};

export type RelatedEdge = {
  /** Always `a < b`. */
  a: string;
  b: string;
  score: number;
  strength: Strength;
  /** At least one offer-meets-need link. */
  complement: boolean;
  /** At least one recorded connection. */
  recorded: boolean;
};

export type Relatedness = {
  byShop: Map<string, RelatedPeer[]>;
  edges: RelatedEdge[];
  /** A shop's recorded places, read from the shop ("Sold at"). */
  placesByShop: Map<string, (PlaceLink & { place: string })[]>;
  /** A place's recorded shops, read from the place ("Stocks"). */
  shopsByPlace: Map<string, (PlaceLink & { shop: string })[]>;
};

export type RelatedOptions = {
  /** Child category name to its parent's name. */
  categoryParents: ReadonlyMap<string, string>;
  weights?: typeof RELATED_WEIGHTS;
  /** Admin-recorded connections; ones naming an unknown shop are skipped. */
  recorded?: readonly MapConnection[];
};

/** A place's id where it shares a namespace with shop ids (arcs, graph nodes). */
export const placeKey = (placeId: string) => `place:${placeId}`;

/** An edge needs at least this much score. */
const MIN_SCORE = 1;

export const strengthOf = (score: number): Strength =>
  Math.min(4, Math.max(1, Math.floor(score))) as Strength;

type TreeNode = {
  name: string;
  children?: readonly { name: string }[] | null;
};

/** Child name to parent name, from `category.getNavigationTree`. */
export function categoryParentsFromTree(
  tree: readonly TreeNode[],
): Map<string, string> {
  const parents = new Map<string, string>();
  for (const node of tree) {
    for (const child of node.children ?? []) parents.set(child.name, node.name);
  }
  return parents;
}

/**
 * Catch-all categories ("Miscellaneous", "Other", ...) say nothing about what
 * two shops have in common, so they never link shops.
 */
export function isGenericCategory(name: string): boolean {
  return /^\s*(misc(ellaneous)?|other|others|general|uncategori[sz]ed)\s*$/i.test(
    name,
  );
}

type Profile = {
  shop: MapShop;
  offers: Set<CollaborationTag>;
  needs: Set<CollaborationTag>;
  categories: Set<string>;
  parents: Set<string>;
  themes: Set<string>;
};

function profileOf(
  shop: MapShop,
  categoryParents: ReadonlyMap<string, string>,
): Profile {
  const categories = new Set(
    shop.categories.filter((name) => !isGenericCategory(name)),
  );
  const parents = new Set<string>();
  for (const name of categories) {
    const parent = categoryParents.get(name);
    if (parent !== undefined && !isGenericCategory(parent)) parents.add(parent);
  }
  return {
    shop,
    offers: new Set(shop.collab?.offerTags),
    needs: new Set(shop.collab?.needTags),
    categories,
    parents,
    themes: new Set(
      shop.attributeTags.filter((tag) => THEME_ATTRIBUTES.includes(tag)),
    ),
  };
}

const intersect = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): T[] =>
  [...a].filter((item) => b.has(item));

/** Score and reasons from `x`'s point of view. */
function relate(
  x: Profile,
  y: Profile,
  categoryParents: ReadonlyMap<string, string>,
  w: typeof RELATED_WEIGHTS,
): { score: number; reasons: RelationReason[]; complement: boolean } {
  const reasons: RelationReason[] = [];
  let score = 0;

  for (const tag of intersect(x.needs, y.offers)) {
    reasons.push({ kind: "offers", tag });
    score += w.complement;
  }
  for (const tag of intersect(y.needs, x.offers)) {
    reasons.push({ kind: "needs", tag });
    score += w.complement;
  }
  const complement = reasons.length > 0;

  for (const tag of intersect(x.needs, y.needs)) {
    reasons.push({ kind: "sharedNeed", tag });
    score += w.sharedNeed;
  }

  const sharedLeaves = intersect(x.categories, y.categories);
  for (const name of sharedLeaves) {
    reasons.push({ kind: "category", name, level: "leaf" });
    score += w.category;
  }
  const explained = new Set(
    sharedLeaves.flatMap((name) => categoryParents.get(name) ?? []),
  );
  for (const name of intersect(x.parents, y.parents)) {
    if (explained.has(name)) continue;
    reasons.push({ kind: "category", name, level: "parent" });
    score += w.parentCategory;
  }

  for (const name of intersect(x.themes, y.themes)) {
    reasons.push({ kind: "theme", name });
    score += w.theme;
  }

  return { score, reasons, complement };
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

/** Every token a shop can be matched on; shops sharing one are candidates. */
function tokensOf(p: Profile): string[] {
  return [...new Set([...p.offers, ...p.needs]).values()]
    .map((tag) => `tag:${tag}`)
    .concat(
      [...p.categories].map((name) => `cat:${name}`),
      [...p.parents].map((name) => `par:${name}`),
      [...p.themes].map((name) => `theme:${name}`),
    );
}

type RecordedReason = Extract<RelationReason, { kind: "recorded" }>;

const isTwoWay = (kind: ShopConnectionKindValue) =>
  SHOP_CONNECTION_KIND_COPY[kind].forward ===
  SHOP_CONNECTION_KIND_COPY[kind].backward;

/**
 * Recorded shop-to-shop reasons per pair (`a < b`), from each side, and the
 * shop-place links. A two-way kind recorded in both directions counts once.
 */
function indexRecorded(
  recorded: readonly MapConnection[],
  shopIds: ReadonlySet<string>,
) {
  const pairs = new Map<
    string,
    { a: string; b: string; fromA: RecordedReason[]; fromB: RecordedReason[] }
  >();
  const placesByShop: Relatedness["placesByShop"] = new Map();
  const shopsByPlace: Relatedness["shopsByPlace"] = new Map();
  const seen = new Set<string>();

  for (const c of recorded) {
    if (!shopIds.has(c.fromShopId)) continue;
    const note = c.note?.trim() ? c.note.trim() : null;
    if (c.to.type === "place") {
      const placeId = c.to.placeId;
      const key = `p\u0000${c.kind}\u0000${c.fromShopId}\u0000${placeId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const forShop = placesByShop.get(c.fromShopId) ?? [];
      forShop.push({
        place: placeId,
        kind: c.kind,
        note,
        direction: "forward",
      });
      placesByShop.set(c.fromShopId, forShop);
      const forPlace = shopsByPlace.get(placeId) ?? [];
      forPlace.push({
        shop: c.fromShopId,
        kind: c.kind,
        note,
        direction: "backward",
      });
      shopsByPlace.set(placeId, forPlace);
      continue;
    }

    const from = c.fromShopId;
    const to = c.to.shopId;
    if (from === to || !shopIds.has(to)) continue;
    const [a, b] = from < to ? [from, to] : [to, from];
    const key = isTwoWay(c.kind)
      ? `s\u0000${c.kind}\u0000${a}\u0000${b}`
      : `s\u0000${c.kind}\u0000${from}\u0000${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pairKey = `${a}\u0000${b}`;
    let pair = pairs.get(pairKey);
    if (!pair) {
      pair = { a, b, fromA: [], fromB: [] };
      pairs.set(pairKey, pair);
    }
    const reason = (direction: ConnectionDirection): RecordedReason => ({
      kind: "recorded",
      connectionKind: c.kind,
      direction,
      note,
    });
    pair.fromA.push(reason(from === a ? "forward" : "backward"));
    pair.fromB.push(reason(from === b ? "forward" : "backward"));
  }

  return { pairs, placesByShop, shopsByPlace };
}

export function buildRelatedness(
  shops: readonly MapShop[],
  { categoryParents, weights = RELATED_WEIGHTS, recorded = [] }: RelatedOptions,
): Relatedness {
  const profiles = new Map<string, Profile>();
  for (const shop of shops) {
    profiles.set(shop.id, profileOf(shop, categoryParents));
  }

  const index = new Map<string, string[]>();
  for (const [id, profile] of profiles) {
    for (const token of tokensOf(profile)) {
      const bucket = index.get(token);
      if (bucket) bucket.push(id);
      else index.set(token, [id]);
    }
  }

  const candidates = new Set<string>();
  const pairs: [string, string][] = [];
  for (const ids of index.values()) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] =
          ids[i]! < ids[j]! ? [ids[i]!, ids[j]!] : [ids[j]!, ids[i]!];
        if (a === b) continue;
        const key = `${a}\u0000${b}`;
        if (candidates.has(key)) continue;
        candidates.add(key);
        pairs.push([a, b]);
      }
    }
  }

  const known = indexRecorded(recorded, new Set(profiles.keys()));
  // A recorded link stands even when the shops share nothing else.
  for (const [key, { a, b }] of known.pairs) {
    if (candidates.has(key)) continue;
    candidates.add(key);
    pairs.push([a, b]);
  }

  const byShop = new Map<string, RelatedPeer[]>(
    [...profiles.keys()].map((id) => [id, []]),
  );
  const edges: RelatedEdge[] = [];

  for (const [a, b] of pairs) {
    const pa = profiles.get(a)!;
    const pb = profiles.get(b)!;
    const pair = known.pairs.get(`${a}\u0000${b}`);
    const recordedScore = pair ? pair.fromA.length * weights.recorded : 0;
    const forward = relate(pa, pb, categoryParents, weights);
    if (!pair && forward.score < MIN_SCORE) continue;
    const backward = relate(pb, pa, categoryParents, weights);
    const score = forward.score + recordedScore;
    const strength = pair ? 4 : strengthOf(score);
    const isRecorded = !!pair;
    byShop.get(a)!.push({
      id: b,
      score,
      strength,
      reasons: [...(pair?.fromA ?? []), ...forward.reasons],
      recorded: isRecorded,
    });
    byShop.get(b)!.push({
      id: a,
      score: backward.score + recordedScore,
      strength,
      reasons: [...(pair?.fromB ?? []), ...backward.reasons],
      recorded: isRecorded,
    });
    edges.push({
      a,
      b,
      score,
      strength,
      complement: forward.complement,
      recorded: isRecorded,
    });
  }

  const nameOf = (id: string) => profiles.get(id)!.shop.name;
  for (const peers of byShop.values()) {
    peers.sort(
      (p, q) =>
        Number(q.recorded) - Number(p.recorded) ||
        q.score - p.score ||
        byName(nameOf(p.id), nameOf(q.id)) ||
        (p.id < q.id ? -1 : 1),
    );
  }
  edges.sort((p, q) =>
    p.a === q.a ? (p.b < q.b ? -1 : 1) : p.a < q.a ? -1 : 1,
  );

  return {
    byShop,
    edges,
    placesByShop: known.placesByShop,
    shopsByPlace: known.shopsByPlace,
  };
}

/** A shop's peers that pass the current filters, and how many don't. */
export function visiblePeers(
  rel: Relatedness,
  shopId: string,
  visibleIds: ReadonlySet<string>,
): { peers: RelatedPeer[]; hidden: number } {
  const all = rel.byShop.get(shopId) ?? [];
  const peers = all.filter((peer) => visibleIds.has(peer.id));
  return { peers, hidden: all.length - peers.length };
}

/**
 * A place's recorded shops that pass the current filters, as peers of the
 * place (read from its side: "Stocks", "Run by"), and how many don't.
 */
export function placePeers(
  rel: Relatedness,
  placeId: string,
  visibleIds: ReadonlySet<string>,
  weights: typeof RELATED_WEIGHTS = RELATED_WEIGHTS,
): { peers: RelatedPeer[]; hidden: number } {
  const byShop = new Map<string, RelatedPeer>();
  let total = 0;
  for (const link of rel.shopsByPlace.get(placeId) ?? []) {
    let peer = byShop.get(link.shop);
    if (!peer) {
      total++;
      if (!visibleIds.has(link.shop)) continue;
      peer = {
        id: link.shop,
        score: 0,
        strength: 4,
        reasons: [],
        recorded: true,
      };
      byShop.set(link.shop, peer);
    }
    peer.score += weights.recorded;
    peer.reasons.push({
      kind: "recorded",
      connectionKind: link.kind,
      direction: link.direction,
      note: link.note,
    });
  }
  const peers = [...byShop.values()];
  return { peers, hidden: total - peers.length };
}

export function edgesAmong(
  rel: Relatedness,
  visibleIds: ReadonlySet<string>,
  minStrength: number,
): RelatedEdge[] {
  return rel.edges.filter(
    (edge) =>
      edge.strength >= minStrength &&
      visibleIds.has(edge.a) &&
      visibleIds.has(edge.b),
  );
}

/** How a recorded connection reads from one side: "Sold at", "Stocks", … */
export function connectionLabel(
  kind: ShopConnectionKindValue,
  direction: ConnectionDirection,
): string {
  return SHOP_CONNECTION_KIND_COPY[kind][direction];
}

/**
 * Labels for card copy: recorded ties ("Same campus", "Family") with their
 * notes, then "Offers: …", "Looking for: …", "Both: …".
 */
export function describeReasons(reasons: readonly RelationReason[]): {
  recorded: string[];
  notes: string[];
  offers: string[];
  needs: string[];
  shared: string[];
} {
  const out = {
    recorded: [] as string[],
    notes: [] as string[],
    offers: [] as string[],
    needs: [] as string[],
    shared: [] as string[],
  };
  for (const reason of reasons) {
    if (reason.kind === "recorded") {
      const label = connectionLabel(reason.connectionKind, reason.direction);
      if (!out.recorded.includes(label)) out.recorded.push(label);
      if (reason.note && !out.notes.includes(reason.note)) {
        out.notes.push(reason.note);
      }
    } else if (reason.kind === "offers") out.offers.push(reason.tag);
    else if (reason.kind === "needs") out.needs.push(reason.tag);
    else if (reason.kind === "sharedNeed") out.shared.push(reason.tag);
    else out.shared.push(reason.name);
  }
  return out;
}

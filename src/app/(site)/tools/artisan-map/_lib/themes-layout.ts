import type { SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";

type SimNode = SimulationNodeDatum & { id: string; r: number };

function lcg(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export type LayoutPadding = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export function computeThemesLayout(
  nodes: { id: string; r: number }[],
  edges: { a: string; b: string; strength: number }[],
  {
    width,
    height,
    padding = 70,
    maxScale = 1.6,
    seedPositions,
    seed = 1,
  }: {
    width: number;
    height: number;
    /** One value for every side, or per side to keep clear of overlaid controls. */
    padding?: number | LayoutPadding;
    maxScale?: number;
    seedPositions?: Map<string, { x: number; y: number }>;
    seed?: number;
  },
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return out;
  const pad: LayoutPadding =
    typeof padding === "number"
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : padding;
  const innerW = Math.max(width - pad.left - pad.right, 1);
  const innerH = Math.max(height - pad.top - pad.bottom, 1);
  const centerX = pad.left + innerW / 2;
  const centerY = pad.top + innerH / 2;
  if (nodes.length === 1) {
    out.set(nodes[0]!.id, { x: centerX, y: centerY });
    return out;
  }

  const simNodes: SimNode[] = nodes.map((n, i) => {
    const warm = seedPositions?.get(n.id);
    if (warm) return { id: n.id, r: n.r, x: warm.x, y: warm.y };
    const angle = i * 2.399963;
    const radius = 12 * Math.sqrt(i + 0.5);
    return {
      id: n.id,
      r: n.r,
      x: width / 2 + radius * Math.cos(angle),
      y: height / 2 + radius * Math.sin(angle),
    };
  });
  const ids = new Set(simNodes.map((n) => n.id));
  const links: (SimulationLinkDatum<SimNode> & { w: number })[] = edges
    .filter((e) => ids.has(e.a) && ids.has(e.b) && e.a !== e.b)
    .map((e) => ({ source: e.a, target: e.b, w: e.strength }));

  const simulation = forceSimulation(simNodes)
    .randomSource(lcg(seed))
    .force(
      "link",
      forceLink<SimNode, (typeof links)[number]>(links)
        .id((n) => n.id)
        .distance((l) => 50 + 70 / l.w)
        .strength((l) => Math.min(1, 0.3 + l.w * 0.15)),
    )
    .force("charge", forceManyBody().strength(-230))
    .force(
      "collide",
      forceCollide<SimNode>((n) => n.r + 22),
    )
    .force("x", forceX(width / 2).strength(0.07))
    .force("y", forceY(height / 2).strength(0.09))
    .stop();
  for (let i = 0; i < 400; i++) simulation.tick();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of simNodes) {
    minX = Math.min(minX, n.x! - n.r);
    maxX = Math.max(maxX, n.x! + n.r);
    minY = Math.min(minY, n.y! - n.r);
    maxY = Math.max(maxY, n.y! + n.r);
  }
  const dx = Math.max(maxX - minX, 1);
  const dy = Math.max(maxY - minY, 1);
  const scale = Math.min(innerW / dx, innerH / dy, maxScale);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  for (const n of simNodes) {
    out.set(n.id, {
      x: centerX + (n.x! - cx) * scale,
      y: centerY + (n.y! - cy) * scale,
    });
  }
  return out;
}

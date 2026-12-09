import type { FeatureCollection, LineString } from "geojson";

type LngLat = [number, number];

const R2D = 180 / Math.PI;
const D2R = Math.PI / 180;

function project([lng, lat]: LngLat): [number, number] {
  const x = lng * D2R;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2));
  return [x, y];
}

function unproject([x, y]: [number, number]): LngLat {
  return [x * R2D, (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * R2D];
}

/** Quadratic Bézier between two points, sampled in Web Mercator space. */
export function arcCoordinates(
  from: LngLat,
  to: LngLat,
  { bend = 0.18, steps = 24 }: { bend?: number; steps?: number } = {},
): LngLat[] {
  if (from[0] === to[0] && from[1] === to[1]) return [from, to];

  const [x0, y0] = project(from);
  const [x1, y1] = project(to);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const cx = (x0 + x1) / 2 - dy * bend;
  const cy = (y0 + y1) / 2 + dx * bend;

  const out: LngLat[] = [from];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push(
      unproject([
        u * u * x0 + 2 * u * t * cx + t * t * x1,
        u * u * y0 + 2 * u * t * cy + t * t * y1,
      ]),
    );
  }
  out.push(to);
  return out;
}

export type ConnectionProperties = {
  peerId: string;
  strength: number;
  complement: boolean;
  /** Recorded by an admin rather than inferred. */
  recorded: boolean;
};

export function connectionFeatures({
  focus,
  peers,
  positions,
}: {
  focus: { id: string; location: { lat: number; lng: number } | null };
  peers: {
    id: string;
    strength: number;
    complement: boolean;
    recorded?: boolean;
  }[];
  positions: Map<string, LngLat>;
}): FeatureCollection<LineString, ConnectionProperties> {
  const focusPos: LngLat | null =
    positions.get(focus.id) ??
    (focus.location ? [focus.location.lng, focus.location.lat] : null);

  const features: FeatureCollection<
    LineString,
    ConnectionProperties
  >["features"] = [];
  if (focusPos) {
    for (const peer of peers) {
      const peerPos = positions.get(peer.id);
      if (!peerPos) continue;
      const focusFirst = focus.id <= peer.id;
      const coords = focusFirst
        ? arcCoordinates(focusPos, peerPos)
        : arcCoordinates(peerPos, focusPos).reverse();
      features.push({
        type: "Feature",
        properties: {
          peerId: peer.id,
          strength: peer.strength,
          complement: peer.complement,
          recorded: peer.recorded ?? false,
        },
        geometry: { type: "LineString", coordinates: coords },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

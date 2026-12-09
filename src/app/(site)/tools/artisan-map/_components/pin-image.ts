/**
 * Generates the map-pin icon as a signed distance field (SDF) so that its
 * fill (`icon-color`) and outline (`icon-halo-*`) are *paint* properties and
 * can therefore be driven by feature-state (hover / selected) and theme.
 *
 * Geometry is defined in CSS pixels and rasterised at PIN_PIXEL_RATIO.
 * Distances are encoded MapLibre-style: alpha = 0.75 - d / 8 (d in CSS px,
 * negative inside), so 1 unit of `icon-halo-width` ≈ 1 CSS px at icon-size 1.
 *
 * The centre "hole" is encoded as being just outside the shape (≤ 0.75px),
 * so any halo wider than that fills it — giving a solid centre dot in the
 * halo colour without needing a second layer.
 */

export const PIN_IMAGE_ID = "artisan-pin";
export const PIN_PIXEL_RATIO = 2;

/** Icon canvas, CSS px. */
export const PIN_WIDTH = 30;
export const PIN_HEIGHT = 40;

const HEAD = { x: 15, y: 14 };
const HEAD_RADIUS = 10.5;
const TIP = { x: 15, y: 37 };
const HOLE_RADIUS = 4;
const HOLE_CAP = 0.75;

/** Distance (CSS px) from the icon's bottom edge to the pin tip. */
export const PIN_TIP_INSET = PIN_HEIGHT - TIP.y;
/** Distance (CSS px) from the pin tip to the top of the pin head. */
export const PIN_VISUAL_HEIGHT = TIP.y - (HEAD.y - HEAD_RADIUS);

type V = { x: number; y: number };
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y;
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

// Inigo Quilez' exact triangle SDF.
function sdTriangle(p: V, p0: V, p1: V, p2: V): number {
  const e0 = sub(p1, p0);
  const e1 = sub(p2, p1);
  const e2 = sub(p0, p2);
  const v0 = sub(p, p0);
  const v1 = sub(p, p1);
  const v2 = sub(p, p2);
  const proj = (v: V, e: V) => {
    const t = clamp(dot(v, e) / dot(e, e), 0, 1);
    return { x: v.x - e.x * t, y: v.y - e.y * t };
  };
  const pq0 = proj(v0, e0);
  const pq1 = proj(v1, e1);
  const pq2 = proj(v2, e2);
  const s = Math.sign(e0.x * e2.y - e0.y * e2.x);
  const c0 = [dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)] as const;
  const c1 = [dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x)] as const;
  const c2 = [dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)] as const;
  const dx = Math.min(c0[0], c1[0], c2[0]);
  const dy = Math.min(c0[1], c1[1], c2[1]);
  return -Math.sqrt(dx) * Math.sign(dy);
}

function tangentPoints(): [V, V] {
  const d = Math.hypot(TIP.x - HEAD.x, TIP.y - HEAD.y);
  const ux = (TIP.x - HEAD.x) / d;
  const uy = (TIP.y - HEAD.y) / d;
  const a = Math.acos(HEAD_RADIUS / d);
  const rot = (ang: number): V => ({
    x: HEAD.x + HEAD_RADIUS * (ux * Math.cos(ang) - uy * Math.sin(ang)),
    y: HEAD.y + HEAD_RADIUS * (ux * Math.sin(ang) + uy * Math.cos(ang)),
  });
  return [rot(a), rot(-a)];
}

function pinDistance(p: V, t1: V, t2: V): number {
  const dHead = Math.hypot(p.x - HEAD.x, p.y - HEAD.y) - HEAD_RADIUS;
  const dTail = sdTriangle(p, TIP, t1, t2);
  const dTear = Math.min(dHead, dTail);
  const dHole = Math.hypot(p.x - HEAD.x, p.y - HEAD.y) - HOLE_RADIUS;
  if (dHole < 0) return Math.min(-dHole, HOLE_CAP);
  return dTear;
}

let cached: { width: number; height: number; data: Uint8Array } | null = null;

/** RGBA SDF image for `map.addImage(PIN_IMAGE_ID, img, { sdf: true, pixelRatio })`. */
export function createPinImage() {
  if (cached) return cached;
  const width = PIN_WIDTH * PIN_PIXEL_RATIO;
  const height = PIN_HEIGHT * PIN_PIXEL_RATIO;
  const data = new Uint8Array(width * height * 4);
  const [t1, t2] = tangentPoints();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = {
        x: (x + 0.5) / PIN_PIXEL_RATIO,
        y: (y + 0.5) / PIN_PIXEL_RATIO,
      };
      const d = pinDistance(p, t1, t2);
      const alpha = clamp(0.75 - d / 8, 0, 1);
      const i = (y * width + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  cached = { width, height, data };
  return cached;
}

// ---------------------------------------------------------------------------
// Parcel (online-only shops)
// ---------------------------------------------------------------------------

/**
 * A parcel box, for shops that ship or sell online and have no place to visit.
 * Same SDF encoding as the pin, so it takes the sector fill and ink halo the
 * same way; the tape and lid lines are "holes" the halo fills. Anchored at
 * its centre: it marks a general area, not a point you walk to.
 */
export const PARCEL_IMAGE_ID = "artisan-parcel";

/** Icon canvas, CSS px. Square, with room around the box for the halo. */
export const PARCEL_SIZE = 30;

const PARCEL_CENTER = { x: 15, y: 15 };
const PARCEL_HALF = { x: 10.5, y: 9.5 };
const PARCEL_CORNER = 2.5;
/** Lid seam, as a y offset from the centre, and its half-thickness. */
const PARCEL_LID_Y = -3;
const PARCEL_LINE_HALF = 0.85;
const PARCEL_TAPE_HALF = 1.6;

/** Signed distance to an axis-aligned box of half-size `b`, corner `r`. */
function sdRoundBox(p: V, b: V, r: number): number {
  const qx = Math.abs(p.x) - b.x + r;
  const qy = Math.abs(p.y) - b.y + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - r;
}

function parcelDistance(p: V): number {
  const local = sub(p, PARCEL_CENTER);
  const body = sdRoundBox(local, PARCEL_HALF, PARCEL_CORNER);
  if (body >= 0) return body;
  // The lid seam runs edge to edge; the tape runs from the top to the seam.
  const lid = sdRoundBox(
    { x: local.x, y: local.y - PARCEL_LID_Y },
    { x: PARCEL_HALF.x, y: PARCEL_LINE_HALF },
    0,
  );
  const tapeTop = -PARCEL_HALF.y;
  const tapeMid = (tapeTop + PARCEL_LID_Y) / 2;
  const tape = sdRoundBox(
    { x: local.x, y: local.y - tapeMid },
    { x: PARCEL_TAPE_HALF, y: (PARCEL_LID_Y - tapeTop) / 2 },
    0,
  );
  const hole = Math.min(lid, tape);
  if (hole < 0) return Math.min(-hole, HOLE_CAP);
  return body;
}

let parcelCached: { width: number; height: number; data: Uint8Array } | null =
  null;

/** RGBA SDF image for `map.addImage(PARCEL_IMAGE_ID, img, { sdf: true, pixelRatio })`. */
export function createParcelImage() {
  if (parcelCached) return parcelCached;
  const size = PARCEL_SIZE * PIN_PIXEL_RATIO;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = parcelDistance({
        x: (x + 0.5) / PIN_PIXEL_RATIO,
        y: (y + 0.5) / PIN_PIXEL_RATIO,
      });
      const alpha = clamp(0.75 - d / 8, 0, 1);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  parcelCached = { width: size, height: size, data };
  return parcelCached;
}

// ---------------------------------------------------------------------------
// Place (co-op, market, venue)
// ---------------------------------------------------------------------------

/**
 * A non-shop place: a rounded square on a short tail, with a square "hole"
 * the halo fills. Same SDF encoding and bottom anchor as the pin, so it
 * takes a fill and an ink halo the same way. A place that isn't open yet
 * gets a dashed outline around a small square instead of a solid body.
 */
export const PLACE_IMAGE_ID = "artisan-place";
export const PLACE_UPCOMING_IMAGE_ID = "artisan-place-upcoming";

/** Icon canvas, CSS px. */
export const PLACE_WIDTH = 30;
export const PLACE_HEIGHT = 36;

const PLACE_HEAD = { x: 15, y: 13 };
const PLACE_HALF = { x: 10, y: 10 };
const PLACE_CORNER = 3.5;
const PLACE_TIP = { x: 15, y: 32 };
const PLACE_TAIL_HALF = 5;
const PLACE_HOLE_HALF = 3.2;
/** Outline thickness and dash count of the upcoming marker. */
const PLACE_RING = 2.6;
const PLACE_DASHES = 8;

/** Distance (CSS px) from the icon's bottom edge to the tail tip. */
export const PLACE_TIP_INSET = PLACE_HEIGHT - PLACE_TIP.y;
/** Distance (CSS px) from the tail tip to the top of the marker. */
export const PLACE_VISUAL_HEIGHT = PLACE_TIP.y - (PLACE_HEAD.y - PLACE_HALF.y);

function placeShapeDistance(p: V): number {
  const head = sdRoundBox(sub(p, PLACE_HEAD), PLACE_HALF, PLACE_CORNER);
  const baseY = PLACE_HEAD.y + PLACE_HALF.y - 1;
  const tail = sdTriangle(
    p,
    PLACE_TIP,
    { x: PLACE_HEAD.x + PLACE_TAIL_HALF, y: baseY },
    { x: PLACE_HEAD.x - PLACE_TAIL_HALF, y: baseY },
  );
  return Math.min(head, tail);
}

function placeDistance(p: V): number {
  const body = placeShapeDistance(p);
  if (body >= 0) return body;
  const hole = sdRoundBox(
    sub(p, PLACE_HEAD),
    { x: PLACE_HOLE_HALF, y: PLACE_HOLE_HALF },
    0.8,
  );
  if (hole < 0) return Math.min(-hole, HOLE_CAP);
  return body;
}

function upcomingPlaceDistance(p: V): number {
  const half = PLACE_RING / 2;
  const ring = Math.abs(placeShapeDistance(p) + half) - half;
  // Dashes by angle around the head; the gap edge is an arc length away.
  const local = sub(p, PLACE_HEAD);
  const period = (2 * Math.PI) / PLACE_DASHES;
  const turn = (Math.atan2(local.y, local.x) + Math.PI) / period;
  const frac = turn - Math.floor(turn);
  const inDash = frac < 0.5;
  const toEdge = Math.min(Math.abs(frac - 0.5), frac, 1 - frac) * period;
  const edge = toEdge * Math.hypot(local.x, local.y);
  const dashed = Math.max(ring, inDash ? -edge : edge);
  const core = sdRoundBox(
    local,
    { x: PLACE_HOLE_HALF, y: PLACE_HOLE_HALF },
    0.8,
  );
  return Math.min(dashed, core);
}

function rasterize(
  width: number,
  height: number,
  distance: (p: V) => number,
): { width: number; height: number; data: Uint8Array } {
  const w = width * PIN_PIXEL_RATIO;
  const h = height * PIN_PIXEL_RATIO;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = distance({
        x: (x + 0.5) / PIN_PIXEL_RATIO,
        y: (y + 0.5) / PIN_PIXEL_RATIO,
      });
      const alpha = clamp(0.75 - d / 8, 0, 1);
      const i = (y * w + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  return { width: w, height: h, data };
}

let placeCached: ReturnType<typeof rasterize> | null = null;
let upcomingPlaceCached: ReturnType<typeof rasterize> | null = null;

/** RGBA SDF image for `map.addImage(PLACE_IMAGE_ID, img, { sdf: true, pixelRatio })`. */
export function createPlaceImage() {
  placeCached ??= rasterize(PLACE_WIDTH, PLACE_HEIGHT, placeDistance);
  return placeCached;
}

/** The dashed marker for a place that isn't open yet. */
export function createUpcomingPlaceImage() {
  upcomingPlaceCached ??= rasterize(
    PLACE_WIDTH,
    PLACE_HEIGHT,
    upcomingPlaceDistance,
  );
  return upcomingPlaceCached;
}

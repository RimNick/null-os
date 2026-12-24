/** The tour highlight's movement and where its card goes. Pure, so it can be tested without a browser. */
export type Box = { l: number; t: number; r: number; b: number };
export type Glide = { at: Box; v: Box };

const EDGES = ['l', 't', 'r', 'b'] as const;
/** The edge in front moves quicker than the one behind, so the highlight stretches as it sets off and closes up when it lands. */
const FRONT = 19, BACK = 12.5, STEP = 1 / 240;

export const still = (at: Box): Glide => ({ at: { ...at }, v: { l: 0, t: 0, r: 0, b: 0 } });

/** One frame of four springs that never overshoot. */
export function glide(g: Glide, to: Box, dt: number): Glide {
  const at = { ...g.at }, v = { ...g.v };
  const right = to.l + to.r > at.l + at.r, down = to.t + to.b > at.t + at.b;
  const speed = { l: right ? BACK : FRONT, r: right ? FRONT : BACK, t: down ? BACK : FRONT, b: down ? FRONT : BACK };
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= STEP) {
    const h = Math.min(STEP, left);
    for (const e of EDGES) { const w = speed[e]; v[e] += (w * w * (to[e] - at[e]) - 2 * w * v[e]) * h; at[e] += v[e] * h; }
  }
  return { at, v };
}
/** The furthest any edge still has to go. */
export const gap = (a: Box, b: Box) => Math.max(...EDGES.map((e) => Math.abs(a[e] - b[e])));

export const grow = (b: Box, by: number): Box => ({ l: b.l - by, t: b.t - by, r: b.r + by, b: b.b + by });
export const within = (b: Box, room: Box): Box => ({ l: Math.max(b.l, room.l), t: Math.max(b.t, room.t), r: Math.min(b.r, room.r), b: Math.min(b.b, room.b) });

/** An outline for clip-path: everything except the lit boxes. */
export function cutOut(w: number, h: number, holes: Box[], radius = 6): string {
  const n = (x: number) => x.toFixed(1);
  return `M0 0H${n(w)}V${n(h)}H0Z` + holes.filter((o) => o.r - o.l > 2 && o.b - o.t > 2).map((o) => {
    const r = Math.min(radius, (o.r - o.l) / 2, (o.b - o.t) / 2), a = (x: number, y: number) => `A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y)}`;
    return `M${n(o.l + r)} ${n(o.t)}H${n(o.r - r)}${a(o.r, o.t + r)}V${n(o.b - r)}${a(o.r - r, o.b)}H${n(o.l + r)}${a(o.l, o.b - r)}V${n(o.t + r)}${a(o.l + r, o.t)}Z`;
  }).join('');
}

export type Side = 'right' | 'left' | 'below' | 'above' | 'over';
/**
 * Beside the lit box, on whichever free side is nearest the middle of the screen. When no side has room, the corner that
 * covers the least of it, with a preference for the bottom: the top is usually where the picture is.
 */
export function placeCard(room: Box, lit: Box, w: number, h: number, space = 22): { x: number; y: number; side: Side } {
  const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), x));
  const cx = clamp((lit.l + lit.r) / 2 - w / 2, room.l, room.r - w), cy = clamp((lit.t + lit.b) / 2 - h / 2, room.t, room.b - h);
  const mx = (room.l + room.r) / 2, my = (room.t + room.b) / 2;
  const far = (p: { x: number; y: number }) => Math.hypot(p.x + w / 2 - mx, p.y + h / 2 - my);
  const sides: Array<{ x: number; y: number; side: Side }> = [
    { x: lit.r + space, y: cy, side: 'right' }, { x: lit.l - space - w, y: cy, side: 'left' },
    { x: cx, y: lit.b + space, side: 'below' }, { x: cx, y: lit.t - space - h, side: 'above' },
  ];
  const free = sides.filter((p) => p.x >= room.l && p.y >= room.t && p.x + w <= room.r && p.y + h <= room.b);
  if (free.length) return free.reduce((a, b) => (far(b) < far(a) ? b : a));
  const covers = (p: { x: number; y: number }) => Math.max(0, Math.min(p.x + w, lit.r) - Math.max(p.x, lit.l)) * Math.max(0, Math.min(p.y + h, lit.b) - Math.max(p.y, lit.t));
  const corners = [room.l, room.r - w].flatMap((x) => [room.b - h, room.t].map((y) => ({ x, y, side: 'over' as const })));
  const cost = (p: { x: number; y: number }) => covers(p) * (p.y > room.t ? 1 : 1.5);
  return corners.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

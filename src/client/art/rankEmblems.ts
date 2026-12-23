import { RANK_TIERS, type RankTier } from '../../core/scoring/ranks';

/**
 * The nine rank emblems, built from bevelled plates lit from the upper left. Every tier keeps what the one below it earned
 * and adds something you can see: rivets, a second plate, fins, wings, a gem, crystal, a crown, a halo, and at the top a
 * plate that has broken open. Plain shapes on a 200 by 200 field with the middle at 0, 0. No DOM. Provisional art.
 */
export type Pt = [x: number, y: number];
export type Shape = { d: string; fill: string; op?: number; stroke?: string; sw?: number };
/** Drawn in this order. `halo` turns slowly, `drift` floats, `lit` breathes; the rest stands still. */
export type Emblem = { back: Shape[]; halo: Shape[]; wings: Shape[]; body: Shape[]; lit: Shape[]; drift: Shape[]; plate: string; glow: number };

type Ramp = string[];
const r = (s: string): Ramp => s.split(' ');
type Metal = { plate: Ramp; trim: Ramp; face: Ramp; gem: Ramp; light: string };
const GOLD = r('#2e1d06 #6e4a12 #b4832a #e9c063 #ffe9a8 #fffbe6');
export const RANK_LOOK: Record<RankTier, Metal> = {
  Iron: { plate: r('#141414 #2c2b29 #4a4844 #6c6964 #928e87 #b9b5ad'), trim: r('#0f0f0f #232220 #3a3835 #57544f #7a766f #9d9890'), face: r('#1a1918 #2b2a28 #393734'), gem: r('#2a2826 #57544f #928e87'), light: '#a8a49c' },
  Bronze: { plate: r('#1e0f07 #472613 #7a4526 #ae6c42 #dc9f73 #ffd9b8'), trim: r('#180c06 #381d0e #60351c #8d5532 #b98059 #e0ae8a'), face: r('#1c0e07 #33190c #4b2813'), gem: r('#4a1d08 #c0622b #ffc79a'), light: '#e8a273' },
  Silver: { plate: r('#14191a #333c3e #5f6b6d #93a1a2 #c8d3d3 #ffffff'), trim: r('#101415 #283032 #4b5658 #758284 #a5b1b2 #dbe4e4'), face: r('#10171a #1c272b #2c3a3f'), gem: r('#274450 #7fb0c2 #eefbff'), light: '#dfeaea' },
  Gold: { plate: GOLD, trim: r('#241503 #553609 #8d611a #c4933c #ebc778 #fff2c4'), face: r('#1e1204 #38240a #573a12'), gem: r('#6a1f06 #e07a1c #fff0b8'), light: '#ffd876' },
  Platinum: { plate: r('#06201d #14463f #2f7d72 #62b8a9 #a9ebdd #f2fffc'), trim: r('#0f1b1c #2b4042 #56747a #8fb0b3 #c8e0e0 #ffffff'), face: r('#041a18 #0a302b #14493f'), gem: r('#04564c #26d3b6 #dcfff7'), light: '#8ff5df' },
  Diamond: { plate: r('#0c1638 #20377a #4166bd #7fa3f0 #c1d6ff #ffffff'), trim: r('#131a33 #34436f #6478ad #9db0dc #d3def8 #ffffff'), face: r('#081030 #112258 #1d3a86'), gem: r('#1746c9 #6fb4ff #f4fbff'), light: '#9dc0ff' },
  Master: { plate: r('#190833 #3b1670 #6a30b3 #9f63e6 #cfa5ff #f7ecff'), trim: GOLD, face: r('#12052a #270b52 #3e1580'), gem: r('#7a14d6 #d275ff #fff0ff'), light: '#c58bff' },
  Grandmaster: { plate: r('#2a040a #610c1a #a31c30 #dc4453 #ff8f91 #ffe3dc'), trim: GOLD, face: r('#1d0307 #3f0712 #660e1d'), gem: r('#b3081e #ff5a4d #fff0dc'), light: '#ff6b6b' },
  NULL: { plate: r('#020303 #0a0e0f #161c1e #2a3335 #566365 #dbe6e2'), trim: r('#0d2106 #2a5a14 #57a22c #92e05c #c9ff9a #f6ffe9'), face: r('#010201 #040804 #0a130b'), gem: r('#2f8f0c #a6ff5e #fbffef'), light: '#a6ff5e' },
};

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** The colour at `t` (0 dark, 1 light) along a ramp. */
const at = (ramp: Ramp, t: number) => {
  const x = Math.max(0, Math.min(1, t)) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(x)), a = hex(ramp[i]), b = hex(ramp[i + 1]);
  return `#${a.map((v, k) => Math.round(v + (b[k] - v) * (x - i)).toString(16).padStart(2, '0')).join('')}`;
};
const path = (p: Pt[]) => `M${p.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L')}Z`;
const move = (p: Pt[], dx: number, dy: number, k = 1): Pt[] => p.map(([x, y]) => [x * k + dx, y * k + dy]);
const LIGHT: Pt = [-0.55, -0.835];

/** Each edge moved inwards by `by`. Points run clockwise. */
function inset(p: Pt[], by: number): Pt[] {
  const n = p.length, line = p.map((a, i) => { const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { o: [a[0] - d[1] * by, a[1] + d[0] * by] as Pt, d }; });
  return p.map((_, i) => {
    const a = line[(i + n - 1) % n], b = line[i], c = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(c) < 1e-3) return b.o;
    const t = ((b.o[0] - a.o[0]) * b.d[1] - (b.o[1] - a.o[1]) * b.d[0]) / c;
    return [a.o[0] + a.d[0] * t, a.o[1] + a.d[1] * t];
  });
}
/** A bevelled plate: a dark edge, one facet for each side catching its own light, then the face. */
function plate(out: Shape[], p: Pt[], bevel: number, ramp: Ramp, face: string | null, edge = 1.6) {
  const q = inset(p, bevel), n = p.length;
  if (edge) out.push({ d: path(p), fill: ramp[0], stroke: ramp[0], sw: edge * 2 });
  p.forEach((a, i) => {
    const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
    const c = at(ramp, 0.5 + 0.46 * (nx * LIGHT[0] + ny * LIGHT[1]));
    out.push({ d: path([a, b, q[(i + 1) % n], q[i]]), fill: c, stroke: c, sw: 0.3 });
  });
  if (face) out.push({ d: path(q), fill: face });
  return q;
}
/** A blade with a ridge down the middle: one side in the light, the other in shadow. */
function blade(out: Shape[], root: Pt, deg: number, len: number, w: number, ramp: Ramp, hook = 0) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), to = (u: number, v: number): Pt => [root[0] + u * c - v * s, root[1] + u * s + v * c];
  const tip = to(len, hook), up = [to(0, -w * 0.45), to(len * 0.62, -w * 0.62 + hook * 0.4)], mid = to(len * 0.66, hook * 0.42), low = [to(len * 0.7, w * 0.42 + hook * 0.5), to(0, w * 0.45)];
  const lit = (nx: number, ny: number) => 0.5 + 0.44 * (nx * LIGHT[0] + ny * LIGHT[1]);
  out.push({ d: path([...up, tip, ...low]), fill: ramp[0], stroke: ramp[0], sw: 2.4 });
  out.push({ d: path([up[0], up[1], tip, mid, root]), fill: at(ramp, lit(s, -c)) }, { d: path([root, mid, tip, low[0], low[1]]), fill: at(ramp, lit(-s, c)) });
}
/** Both sides at once. The right one is lit as the right one, not as a mirror. */
function wings(out: Shape[], n: number, o: { x: number; y: number; dy: number; from: number; to: number; len: number; fall: number; w: number; hook?: number }, ramp: Ramp) {
  for (let i = n - 1; i >= 0; i--) for (const side of [1, -1]) {
    const deg = n > 1 ? o.from + ((o.to - o.from) * i) / (n - 1) : o.from;
    blade(out, [side * o.x, o.y + i * o.dy], side > 0 ? deg : 180 - deg, o.len * (1 - o.fall * i), o.w, ramp, side * (o.hook ?? 0));
  }
}
/** A cut stone: a bright table with facets around it. */
function gem(out: Shape[], x: number, y: number, w: number, h: number, ramp: Ramp, set?: Ramp) {
  const p: Pt[] = [[x, y - h], [x + w * 0.72, y - h * 0.48], [x + w, y + h * 0.1], [x, y + h], [x - w, y + h * 0.1], [x - w * 0.72, y - h * 0.48]];
  if (set) { const o = p.map(([a, b]): Pt => [x + (a - x) * 1.42, y + (b - y) * 1.36]); out.push({ d: path(o), fill: set[0], stroke: set[0], sw: 2 }); plate(out, o, w * 0.34, set, set[1], 0); }
  const q = p.map(([a, b]): Pt => [x + (a - x) * 0.46, y + (b - y) * 0.46 - h * 0.08]);
  p.forEach((a, i) => { const j = (i + 1) % 6; out.push({ d: path([a, p[j], q[j], q[i]]), fill: at(ramp, [0.55, 0.22, 0.1, 0.38, 0.72, 0.95][i]) }); });
  out.push({ d: path(q), fill: at(ramp, 0.78) }, { d: path([q[5], q[0], [x, y], q[4]]), fill: at(ramp, 1), op: 0.85 });
}
const ring = (rad: number, from = 0, to = 360) => {
  const p = (deg: number) => { const a = (deg * Math.PI) / 180; return `${(Math.cos(a) * rad).toFixed(2)} ${(Math.sin(a) * rad).toFixed(2)}`; };
  return to - from >= 360 ? `M${p(0)}A${rad} ${rad} 0 1 1 ${p(180)}A${rad} ${rad} 0 1 1 ${p(0)}` : `M${p(from)}A${rad} ${rad} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}`;
};
/** The two strokes of the NULL mark, raised out of the plate. */
const STROKES: Pt[][] = [[[-9, -25], [3, -25], [-21, 25], [-33, 25]], [[21, -25], [33, -25], [9, 25], [-3, 25]]];
function mark(out: Shape[], ramp: Ramp, k: number, dy: number, lit?: Ramp) {
  for (const s of STROKES) { const p = move(s, 0, dy, k); out.push({ d: path(move(p, 1.6, 2.4)), fill: '#000', op: 0.5 }); plate(out, p, lit ? 1.9 : 2.6, ramp, lit ? at(lit, 0.86) : at(ramp, 0.8), 0.8); }
}
const HEX: Pt[] = [[-32, -44], [32, -44], [43, -26], [40, 20], [0, 50], [-40, 20], [-43, -26]];
const HEATER: Pt[] = [[-42, -42], [-14, -46], [0, -41], [14, -46], [42, -42], [44, -4], [30, 30], [0, 54], [-30, 30], [-44, -4]];
const KNIGHT: Pt[] = [[-46, -36], [-26, -48], [0, -40], [26, -48], [46, -36], [41, 6], [27, 34], [0, 58], [-27, 34], [-41, 6]];
const REGAL: Pt[] = [[-30, -48], [0, -56], [30, -48], [48, -28], [43, 14], [22, 40], [0, 60], [-22, 40], [-43, 14], [-48, -28]];
const KITE: Pt[] = [[-27, -52], [27, -52], [52, -20], [38, 18], [0, 62], [-38, 18], [-52, -20]];
const rivet = (out: Shape[], x: number, y: number, ramp: Ramp, R = 3) => { const c = (k: number, dx: number, dy: number) => `M${x + dx - k} ${y + dy}a${k} ${k} 0 1 0 ${k * 2} 0a${k} ${k} 0 1 0 ${-k * 2} 0Z`; out.push({ d: c(R + 0.8, 0.4, 0.8), fill: ramp[0] }, { d: c(R, 0, 0), fill: ramp[3] }, { d: c(R * 0.45, -R * 0.3, -R * 0.35), fill: ramp[5] }); };
/** Points standing on the top edge, tallest in the middle. */
function crown(out: Shape[], n: number, y: number, h: number, ramp: Ramp, stones: Ramp) {
  const half = (n - 1) / 2;
  for (const i of [...Array(n).keys()].sort((a, b) => Math.abs(b - half) - Math.abs(a - half))) { const k = (i - half) / (half || 1); blade(out, [k * 27, y + Math.abs(k) * 7], -90 + k * 24, h * (1 - Math.abs(k) * 0.34), 13, ramp); }
  const band: Pt[] = [[-34, y + 3], [0, y - 5], [34, y + 3], [31, y + 13], [0, y + 6], [-31, y + 13]]; plate(out, band, 2.4, ramp, at(ramp, 0.55), 1.2);
  gem(out, 0, y + 1, 5.4, 7.4, stones); for (const s of [-1, 1]) gem(out, s * 19, y + 4.6, 3, 4, stones);
}

const cache = new Map<RankTier, Emblem>();
export function rankEmblem(tier: RankTier): Emblem {
  const had = cache.get(tier); if (had) return had;
  const L = RANK_LOOK[tier], e: Emblem = { back: [], halo: [], wings: [], body: [], lit: [], drift: [], plate: '', glow: 0 };
  const face = 'url(#face)', B = e.body;
  /** Outer plate, then a second one set into it. */
  const shield = (p: Pt[], bevel: number, inner: number, trim = L.trim) => { const q = plate(B, p, bevel, L.plate, at(L.plate, 0.3)); e.plate = path(p); if (inner) return plate(B, inset(q, inner), 2.6, trim, face, 0.9); B.push({ d: path(q), fill: face }); return q; };
  if (tier === 'Iron') {
    // One hammered plate, held on by its rivets, with the dents it came with.
    shield(HEX, 6, 0); B.push({ d: 'M-25 -30L-17 -26L-20 -18M22 24L28 12L24 7M-30 4L-24 8', fill: 'none', stroke: L.plate[3], sw: 1, op: 0.7 });
    mark(B, L.plate, 0.82, -1); for (const [x, y] of [[-31, -36], [31, -36], [-34, 14], [34, 14], [0, 42]]) rivet(B, x, y, L.plate, 2.5);
  } else if (tier === 'Bronze') {
    for (const s of [-1, 1]) blade(e.wings, [s * 30, 28], s > 0 ? 32 : 148, 30, 13, L.trim);
    shield(HEATER, 5.5, 3); mark(B, L.plate, 0.84, 1); for (const [x, y] of [[-37, -36.5], [37, -36.5], [0, 47]]) rivet(B, x, y, L.plate, 2.3);
  } else if (tier === 'Silver') {
    e.glow = 0.16; wings(e.wings, 2, { x: 34, y: -16, dy: 20, from: -34, to: 6, len: 44, fall: 0.2, w: 17, hook: -4 }, L.plate);
    for (const s of [-1, 1]) blade(e.wings, [s * 14, 46], s > 0 ? 38 : 142, 32, 12, L.trim);
    blade(e.wings, [0, -34], -90, 30, 18, L.plate); shield(KNIGHT, 5.5, 3); mark(B, L.plate, 0.86, 2);
  } else if (tier === 'Gold') {
    e.glow = 0.3; wings(e.wings, 3, { x: 32, y: -22, dy: 16, from: -48, to: 4, len: 60, fall: 0.17, w: 18, hook: -6 }, L.plate);
    for (const s of [-1, 1]) { blade(e.wings, [s * 12, 46], s > 0 ? 34 : 146, 38, 13, L.trim); blade(e.wings, [s * 20, -36], s > 0 ? -68 : -112, 26, 11, L.trim); }
    blade(e.wings, [0, -34], -90, 40, 20, L.plate); shield(KNIGHT, 5.5, 3); mark(B, L.plate, 0.86, 3); gem(B, 0, -45, 6, 8, L.gem, L.trim);
  } else if (tier === 'Platinum') {
    e.glow = 0.4; e.halo.push({ d: ring(72), fill: 'none', stroke: L.plate[3], sw: 1.4, op: 0.55 });
    wings(e.wings, 4, { x: 33, y: -30, dy: 14, from: -58, to: 6, len: 72, fall: 0.14, w: 17, hook: -7 }, L.trim);
    wings(e.wings, 2, { x: 33, y: -10, dy: 15, from: -26, to: 6, len: 36, fall: 0.2, w: 13, hook: -3 }, L.plate);
    for (const s of [-1, 1]) { blade(e.wings, [s * 12, 48], s > 0 ? 32 : 148, 42, 13, L.plate); blade(e.wings, [s * 17, -44], s > 0 ? -66 : -114, 30, 12, L.trim); }
    blade(e.wings, [0, -40], -90, 42, 19, L.plate); shield(REGAL, 5.5, 3); mark(B, L.trim, 0.86, 4); gem(B, 0, -50, 7, 9.5, L.gem, L.trim); for (const s of [-1, 1]) gem(B, s * 42, -23, 3.6, 5, L.gem, L.trim);
  } else if (tier === 'Diamond') {
    // The plate itself is a stone, grown out of a cluster of crystal.
    e.glow = 0.52; e.halo.push({ d: ring(76), fill: 'none', stroke: L.plate[3], sw: 1.6, op: 0.7 }, { d: ring(70), fill: 'none', stroke: L.trim[3], sw: 0.8, op: 0.5 });
    for (const deg of [-78, -54, -30, -6, 20, 48]) for (const d of [deg, 180 - deg]) blade(e.wings, [Math.cos((d * Math.PI) / 180) * 30, Math.sin((d * Math.PI) / 180) * 30 - 4], d, deg < 0 ? 46 : 34, 8, L.plate);
    for (const s of [-1, 1]) blade(e.wings, [s * 11, 46], s > 0 ? 52 : 128, 42, 13, L.trim);
    for (const [deg, len, w] of [[-90, 92, 22], [-66, 78, 18], [-114, 78, 18], [-42, 88, 21], [-138, 88, 21], [-18, 68, 18], [-162, 68, 18], [6, 74, 18], [174, 74, 18], [34, 54, 15], [146, 54, 15]] as const) blade(e.wings, [Math.cos((deg * Math.PI) / 180) * 14, Math.sin((deg * Math.PI) / 180) * 14 - 4], deg, len, w, deg % 4 === 2 || deg === -90 ? L.plate : L.trim);
    const q = plate(B, KITE, 6, L.trim, at(L.plate, 0.4)); e.plate = path(KITE); const t = inset(q, 9);
    q.forEach((a, i) => { const j = (i + 1) % q.length, m: Pt = [(a[0] + q[j][0]) / 2, (a[1] + q[j][1]) / 2]; B.push({ d: path([a, m, t[i]]), fill: at(L.plate, [0.95, 0.5, 0.2, 0.3, 0.16, 0.55, 0.8][i]) }, { d: path([m, q[j], t[j], t[i]]), fill: at(L.plate, [0.72, 0.34, 0.12, 0.18, 0.3, 0.7, 1][i]) }); });
    B.push({ d: path(t), fill: face }); B.push({ d: path([t[0], t[1], [4, -8], [-18, 4]]), fill: '#fff', op: 0.08 }); mark(B, L.trim, 0.84, -3); gem(B, 0, -53, 7.5, 10, L.gem, L.trim); for (const s of [-1, 1]) gem(B, s * 49, -20, 4, 5.6, L.gem, L.trim);
  } else if (tier === 'Master') {
    e.glow = 0.62; e.halo.push({ d: ring(78), fill: 'none', stroke: GOLD[3], sw: 2 }, { d: ring(72), fill: 'none', stroke: L.plate[3], sw: 0.9, op: 0.8 });
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; blade(e.halo, [Math.cos(a) * 76, Math.sin(a) * 76], i * 30, i % 3 ? 7 : 13, i % 3 ? 5 : 8, GOLD); }
    wings(e.wings, 5, { x: 32, y: -34, dy: 13, from: -56, to: 18, len: 80, fall: 0.1, w: 17, hook: -10 }, L.plate);
    wings(e.wings, 3, { x: 33, y: -20, dy: 14, from: -36, to: 10, len: 42, fall: 0.14, w: 12, hook: -5 }, GOLD);
    for (const s of [-1, 1]) blade(e.wings, [s * 11, 48], s > 0 ? 38 : 142, 44, 14, GOLD);
    crown(e.wings, 3, -50, 36, GOLD, L.gem); shield(REGAL, 5.5, 3); mark(B, GOLD, 0.86, 4); for (const s of [-1, 1]) gem(B, s * 42, -23, 4, 5.6, L.gem, GOLD); gem(B, 0, 50, 5, 7, L.gem, GOLD);
  } else if (tier === 'Grandmaster') {
    e.glow = 0.72; e.halo.push({ d: ring(84), fill: 'none', stroke: GOLD[3], sw: 2.6 }, { d: ring(77), fill: 'none', stroke: L.plate[3], sw: 1.1 });
    for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; blade(e.halo, [Math.cos(a) * 82, Math.sin(a) * 82], i * 15, i % 2 ? 6 : 14, i % 2 ? 4 : 8, i % 2 ? GOLD : L.plate); }
    wings(e.wings, 6, { x: 31, y: -38, dy: 12, from: -58, to: 24, len: 88, fall: 0.075, w: 17, hook: -13 }, GOLD);
    wings(e.wings, 5, { x: 32, y: -30, dy: 12.5, from: -48, to: 20, len: 60, fall: 0.09, w: 14, hook: -8 }, L.plate);
    for (const s of [-1, 1]) { blade(e.wings, [s * 11, 48], s > 0 ? 34 : 146, 50, 15, GOLD); blade(e.wings, [s * 6, 50], s > 0 ? 62 : 118, 38, 12, L.plate); }
    crown(e.wings, 5, -51, 44, GOLD, L.gem); shield(REGAL, 5, 2.4, GOLD); mark(B, GOLD, 0.84, 4); for (const s of [-1, 1]) { gem(B, s * 42, -23, 4.6, 6.4, L.gem, GOLD); gem(B, s * 36, 13, 3.2, 4.6, L.gem, GOLD); } gem(B, 0, 50, 6, 8.4, L.gem, GOLD);
  } else {
    // Black glass that has broken open. What is inside is the mark itself.
    e.glow = 0.9; for (const [a, b] of [[-78, -12], [12, 78], [102, 168], [192, 258]]) e.halo.push({ d: ring(88, a, b), fill: 'none', stroke: L.trim[3], sw: 2.6 }, { d: ring(80, a + 14, b + 6), fill: 'none', stroke: L.trim[2], sw: 1 });
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; blade(e.halo, [Math.cos(a) * 82, Math.sin(a) * 82], i * 90, 16, 9, L.trim); }
    for (let i = 0; i < 20; i++) if (i % 5) { const a = (i * Math.PI) / 10; blade(e.halo, [Math.cos(a) * 88, Math.sin(a) * 88], i * 18, 7, 4, L.trim); }
    wings(e.wings, 5, { x: 30, y: -40, dy: 16, from: -60, to: 26, len: 94, fall: 0.09, w: 19, hook: -5 }, L.plate);
    wings(e.wings, 5, { x: 33, y: -32, dy: 15, from: -46, to: 20, len: 44, fall: 0.1, w: 11, hook: -3 }, L.trim);
    wings(e.lit, 5, { x: 33, y: -40, dy: 16, from: -60, to: 26, len: 78, fall: 0.09, w: 3.2, hook: -4 }, L.trim);
    for (const s of [-1, 1]) { blade(e.wings, [s * 11, 48], s > 0 ? 40 : 140, 54, 15, L.plate); blade(e.wings, [s * 5, 50], s > 0 ? 66 : 114, 44, 12, L.trim); }
    crown(e.wings, 5, -51, 47, L.trim, L.gem); shield(REGAL, 4.6, 2.4); 
    B.push({ d: 'M-44 -10L-30 -16L-24 -34L-12 -40M40 -34L30 -24L38 -8M-38 24L-26 18L-20 32L-8 38M42 10L28 16L22 34L12 30', fill: 'none', stroke: L.trim[2], sw: 3.4, op: 0.45 }, { d: 'M-44 -10L-30 -16L-24 -34L-12 -40M40 -34L30 -24L38 -8M-38 24L-26 18L-20 32L-8 38M42 10L28 16L22 34L12 30', fill: 'none', stroke: L.trim[4], sw: 1.2 });
    mark(B, L.trim, 1, 3, L.gem); gem(B, 0, 51, 5.6, 8, L.gem, L.plate);
    for (const [x, y, w, h] of [[-62, 40, 5, 8], [60, 46, 4, 7], [-48, 62, 3.4, 5.4], [46, 66, 3, 5], [-88, -8, 3, 5], [88, 2, 3.4, 5.6], [-24, -90, 2.6, 4.4], [27, -88, 3, 5]]) gem(e.drift, x, y, w, h, x % 4 ? L.plate : L.gem);
  }
  cache.set(tier, e); return e;
}

/** Four stones on an arc below the plate: one for division IV, all four for division I. */
export function divisionStones(tier: RankTier, division: number): Shape[] {
  const L = RANK_LOOK[tier], out: Shape[] = [];
  for (let i = 0; i < 4; i++) { const x = -30 + i * 20, y = i === 0 || i === 3 ? 76 : 82, on = i <= division; gem(out, x, y, on ? 6 : 4.8, on ? 7.6 : 6.2, on ? L.gem : [L.plate[0], L.plate[1], L.plate[2]], on ? L.trim : [L.trim[0], L.trim[1], L.trim[1], L.trim[2]]); }
  return out;
}

/** What a rank adds to a card's outline. `top` sits on the middle of the top edge, `left` and `right` on the corners, `side` halfway down (right side; `sideL` the left). 0, 0 is the point on the edge. */
export type FrameArt = { top: Shape[]; left: Shape[]; right: Shape[]; side: Shape[]; sideL: Shape[]; glow: number };
const frames = new Map<RankTier, FrameArt>();
export function rankFrame(tier: RankTier): FrameArt {
  const had = frames.get(tier); if (had) return had;
  const L = RANK_LOOK[tier], n = RANK_TIERS.indexOf(tier), f: FrameArt = { top: [], left: [], right: [], side: [], sideL: [], glow: [0, 0, 0.12, 0.28, 0.36, 0.48, 0.58, 0.68, 0.85][n] };
  const second = tier === 'Grandmaster' || tier === 'Master' ? L.trim : n >= 4 ? L.trim : L.plate;
  for (const s of [-1, 1] as const) {
    const out = s < 0 ? f.left : f.right, m = (p: Pt[]) => (s < 0 ? p : p.map(([x, y]): Pt => [-x, y]).reverse()), deg = (d: number) => (s < 0 ? 180 - d : d);
    if (n === 0) { rivet(out, -s * 6, 6, L.plate, 5); continue; }
    // Blades grow out of the corner first, then the bracket covers their roots.
    if (n >= 5) { blade(out, [0, 2], deg(-68), 26 + n * 2, 13, second); blade(out, [0, 2], deg(2), 18 + n * 1.6, 11, second); }
    if (n >= 3) blade(out, [-s * 2, 4], deg(-38), 20 + n * 4, 15, L.plate);
    const arm = 24 + n * 3, w = 7 + n * 0.4;
    plate(out, m([[-w, -w], [arm, -w], [arm - 9, w], [w, w], [w, arm - 9], [-w, arm]]), 3, L.plate, at(L.plate, 0.6), 1.2);
    if (n >= 3) gem(out, -s * 1, 1, 5 + n * 0.3, 7 + n * 0.3, L.gem, L.trim); else rivet(out, 0, 0, L.plate, 3.4);
    if (n >= 6) { const side = s < 0 ? f.sideL : f.side; for (const d of n >= 7 ? [-42, 42, 0] : [-30, 30]) blade(side, [0, 0], deg(d), d ? 28 : 36, 11, d ? L.plate : L.trim); gem(side, 0, 0, 7, 12, L.gem, L.trim); }
  }
  if (n >= 2) {
    const T = f.top, pairs = Math.max(0, n - 2);
    for (let i = Math.min(pairs, 5) - 1; i >= 0; i--) for (const s of [-1, 1]) { const d = -62 + i * 14; blade(T, [s * (12 + i * 4), 0], s > 0 ? d : 180 - d, 34 + n * 3 + i * 5, 13, i % 2 ? second : L.plate, s * -4); }
    blade(T, [0, 4], -90, 20 + n * 4, 17, n >= 6 ? L.trim : L.plate);
    plate(T, [[-30 - n * 4, -7], [-12, -11], [12, -11], [30 + n * 4, -7], [22 + n * 3, 7], [0, 15], [-22 - n * 3, 7]], 3, n >= 6 ? L.trim : L.plate, at(n >= 6 ? L.trim : L.plate, 0.52), 1.2);
    if (n >= 3) gem(T, 0, 0, 7 + n * 0.5, 9 + n * 0.6, L.gem, n >= 6 ? L.plate : L.trim);
    if (n >= 6) for (const s of [-1, 1]) gem(T, s * (26 + n), 0, 4, 5, L.gem);
  }
  frames.set(tier, f); return f;
}

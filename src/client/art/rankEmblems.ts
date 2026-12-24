import { RANK_TIERS, type RankTier } from '../../core/scoring/ranks';

/**
 * The nine rank emblems, made from what NULL already is: a small player card with the // mark on it, a skyline of
 * candles that rises behind it, the live price running through, and the dial from the sign-in page. A rank is one
 * colour of light on near-black. Every tier keeps what the one below it had and builds the skyline higher; at the top
 * the mark itself breaks out of the card. Plain flat shapes on a 208 by 208 field with the middle at 0, 0. No DOM.
 * Provisional art.
 */
export type Pt = [x: number, y: number];
export type Shape = { d: string; fill: string; op?: number; stroke?: string; sw?: number; move?: Move };
/**
 * How a part moves when the emblem is alive. Neighbours with the same `k` and `i` move as one. `bar`: a candle that ticks up and down from its
 * foot at `y`. `water`: light on the water. `line`: the price running in. `dot`: the live price. `mark`: a stroke of the // mark. `lock`: a corner
 * bracket. `bit`: a loose pixel. `step`: a division stroke. `cut` and `tip` only wait for the mark and the price to arrive. The movement itself is in styles/rank.css.
 */
export type Move = { k: 'bar' | 'water' | 'line' | 'dot' | 'mark' | 'lock' | 'bit' | 'step' | 'cut' | 'tip'; i: number; y?: number; to?: Pt };
/** Marks everything `make` adds to `out` as one moving part. */
const moving = (out: Shape[], move: Move, make: () => void) => { const from = out.length; make(); for (let i = from; i < out.length; i++) out[i].move = move; };
/** Drawn in this order. `halo` turns slowly, `lit` breathes, `drift` floats; the rest stands still. */
export type Emblem = { halo: Shape[]; city: Shape[]; lit: Shape[]; body: Shape[]; drift: Shape[]; plate: string; /** How large the card is drawn: it grows a little with the city around it. */ size: number; glow: number };

/** One hue from shadow to light. */
type Ramp = [shade: string, dim: string, main: string, bright: string, white: string];
const r = (s: string) => s.split(' ') as Ramp;
const RAMP: Record<RankTier, Ramp> = {
  Iron: r('#1b1d1c #4b4a47 #7d7a74 #a5a199 #d3cfc7'),
  Bronze: r('#24160d #6e4629 #b17a4e #dca477 #ffdcbd'),
  Silver: r('#182022 #55656a #9fb0b3 #d5dfdf #ffffff'),
  Gold: r('#261c08 #7d5d1f #cfa24a #f3cf7c #fff3cc'),
  Platinum: r('#08221e #226257 #55b5a2 #9fe9d8 #ecfffa'),
  Diamond: r('#0d1836 #2f4c93 #6f97e8 #b5ccff #f3f7ff'),
  Master: r('#1b0d33 #532a8c #9a5fe0 #c99bff #f3e6ff'),
  Grandmaster: r('#2b0a12 #87233a #dc4e66 #ff9099 #ffe5e2'),
  NULL: r('#0c1d08 #37731d #83dc4c #baff86 #f4ffe9'),
};
const INK = '#060a08', FACE = 'url(#face)';
export const RANK_LOOK = Object.fromEntries(RANK_TIERS.map((t) => [t, { light: RAMP[t][3], face: [INK, '#0a110d', RAMP[t][0]] }])) as Record<RankTier, { light: string; face: string[] }>;

const n2 = (n: number) => +n.toFixed(2);
const path = (p: Pt[]) => `M${p.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}Z`;
const box = (x: number, y: number, w: number, h: number) => `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}Z`;
const line = (p: Pt[]) => `M${p.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}`;
const stroke = (d: string, color: string, sw: number, op?: number): Shape => ({ d, fill: 'none', stroke: color, sw, op });
const arc = (rad: number, from: number, to: number) => {
  const p = (deg: number) => { const a = (deg * Math.PI) / 180; return `${n2(Math.cos(a) * rad)} ${n2(Math.sin(a) * rad)}`; };
  return to - from >= 360 ? `M${p(0)}A${rad} ${rad} 0 1 1 ${p(180)}A${rad} ${rad} 0 1 1 ${p(0)}` : `M${p(from)}A${rad} ${rad} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}`;
};

/** One candle: lit from the left like the towers of the city, or hollow. `bottom` can run behind something else. */
function candle(out: Shape[], x: number, top: number, bottom: number, w: number, c: Ramp, hollow = false, wick = 9) {
  out.push({ d: box(x - 1.1, top - wick, 2.2, wick + 1), fill: c[hollow ? 1 : 3] });
  if (hollow) { out.push({ d: box(x - w / 2, top, w, bottom - top), fill: c[1] }, { d: box(x - w / 2 + 1.7, top + 1.7, w - 3.4, bottom - top - 3.4), fill: c[0] }); return; }
  out.push({ d: box(x - w / 2, top, w, bottom - top), fill: c[2] }, { d: box(x - w / 2, top, w * 0.42, bottom - top), fill: c[3] });
}
/** The dial of the sign-in page: broken arcs and a scale. */
function dial(out: Shape[], c: Ramp, rad: number, arcs: Array<[number, number]>, ticks: number) {
  for (const [a, b] of arcs) out.push(stroke(arc(rad, a, b), c[2], 2.6));
  out.push(stroke(arc(rad - 5, 0, 360), c[2], 0.8, 0.55));
  for (let i = 0; i < ticks; i++) { const a = (i / ticks) * Math.PI * 2, k = i % 6 ? 3.4 : 7; out.push(stroke(line([[Math.cos(a) * (rad - 9), Math.sin(a) * (rad - 9)], [Math.cos(a) * (rad - 9 - k), Math.sin(a) * (rad - 9 - k)]]), c[2], i % 6 ? 1 : 1.8, 0.8)); }
}
/** The live price: a line with a light on its end. */
function price(out: Shape[], p: Pt[], c: Ramp, sw = 2.2) {
  const [x, y] = p[p.length - 1], dot = (k: number) => `M${n2(x - k)} ${n2(y)}a${k} ${k} 0 1 0 ${k * 2} 0a${k} ${k} 0 1 0 ${-k * 2} 0Z`;
  moving(out, { k: 'line', i: 0 }, () => out.push(stroke(line(p), c[3], sw * 3, 0.22), stroke(line(p), c[4], sw)));
  moving(out, { k: 'dot', i: 0, y, to: [x, y] }, () => out.push({ d: dot(sw * 3.2), fill: c[3], op: 0.3 }));
  out.push({ d: dot(sw * 1.5), fill: c[4], move: { k: 'tip', i: 0 } });
}

/** The NULL mark: two strokes, leaning into the climb. */
const MARK: Pt[][] = [[[-12, -25], [0, -25], [-20, 25], [-32, 25]], [[20, -25], [32, -25], [12, 25], [0, 25]]];
const scaled = (p: Pt[], k: number, dy: number): Pt[] => p.map(([x, y]) => [x * k, y * k + dy]);
/** The outline every player card has: straight sides that close in a point. `by` moves it inwards. */
const CARD = (by = 0): Pt[] => [[-36 + by * 0.6, -48 + by], [36 - by * 0.6, -48 + by], [44 - by, -40 + by * 0.6], [44 - by, 28 - by * 0.55], [0, 56 - by * 1.18], [-44 + by, 28 - by * 0.55], [-44 + by, -40 + by * 0.6]];

/** How high the skyline stands at each step away from the middle. Fixed, so an emblem never changes. */
const SKY = [58, 46, 52, 34, 40, 24, 28, 12];
const cache = new Map<RankTier, Emblem>();
export function rankEmblem(tier: RankTier): Emblem {
  const had = cache.get(tier); if (had) return had;
  const c = RAMP[tier], n = RANK_TIERS.indexOf(tier), top = tier === 'NULL', B: Shape[] = [];
  const e: Emblem = { halo: [], city: [], lit: [], body: B, drift: [], plate: path(CARD()), size: n < 3 ? 1 : 1.04 + (n - 3) * 0.025, glow: [0, 0.08, 0.16, 0.26, 0.34, 0.42, 0.5, 0.6, 0.85][n] };

  if (n >= 6) dial(e.halo, c, 92, n === 6 ? [[-60, 20], [120, 200]] : n === 7 ? [[-70, 10], [50, 130], [170, 250]] : [[-84, -6], [6, 84], [96, 174], [186, 264]], n === 6 ? 36 : 60);
  // The skyline: candles either side of the card, tallest beside it, then over the top of it.
  const beside = Math.max(0, n - 1), k = 0.62 + n * 0.055;
  for (let i = Math.min(beside, 5) - 1; i >= 0; i--) for (const s of [-1, 1]) {
    const h = SKY[i + (s > 0 ? 0 : 1)] * k;
    moving(e.city, { k: 'bar', i: i * 2 + (s > 0 ? 1 : 0), y: 32 }, () => candle(e.city, s * (55 + i * 9.8), 32 - h - (s > 0 ? 6 : 0), 32, 7.6, c, (i + (s > 0 ? 0 : 1)) % 2 === 1, 7));
  }
  const over = Math.max(0, n - 3);
  for (let i = over; i >= 0 && n >= 3; i--) for (const s of i ? [-1, 1] : [1]) moving(e.city, { k: 'bar', i: 10 + i * 2 + (s > 0 ? 1 : 0), y: -44 }, () => candle(e.city, s * i * 10.5, -57 - (n - 2) * 5.4 + i * 5.2 - (s > 0 && i ? 5 : 0), -44, 7.6, c, i % 2 === 1, 7));
  // The horizon it stands on, with the light it throws on the water.
  if (n >= 2) { const w = 54 + Math.min(beside, 5) * 10; e.city.push({ d: box(-w, 32, w * 2, 2), fill: c[3] }); for (let i = 0; i < Math.min(n, 6); i++) for (const s of [-1, 1]) e.city.push({ d: box(s * (50 + i * 8) - 5, 38 + (i % 3) * 5, 10 - i, 1.6), fill: c[2], op: 0.55 - i * 0.06, move: { k: 'water', i: i * 2 + (s > 0 ? 1 : 0) } }); }

  // The card.
  B.push({ d: path(CARD(-3.4)), fill: INK }, { d: path(CARD()), fill: c[2] }, { d: path([...CARD().slice(4, 7), CARD()[0], [0, -48], [0, 56]]), fill: c[3] }, { d: path(CARD(4.2)), fill: FACE });
  if (n >= 1) B.push(stroke(path(CARD(8)), c[2], 1.1, 0.7));
  if (n >= 4) for (const y of [-26, -9, 8, 25]) B.push(stroke(`M-36 ${y}H36`, c[2], 0.7, 0.28));
  // Corner cuts, the way the terminal marks something it is watching.
  if (n >= 3) for (const s of [-1, 1]) B.push({ d: path([[s * 36, -48], [s * 22, -48], [s * 26, -41], [s * 34, -41], [s * 37, -38], [s * 37, -30], [s * 44, -26], [s * 44, -40]]), fill: c[3], move: { k: 'lock', i: s, to: [s * 4, -4] } });
  if (n >= 5) for (const s of [-1, 1]) B.push({ d: path([[s * 44, 28], [s * 44, 14], [s * 37, 17], [s * 37, 24], [s * 24, 32.4], [s * 24, 40.7]]), fill: c[3], move: { k: 'lock', i: s * 2, to: [s * 4, 3.5] } });
  if (n >= 7) B.push({ d: path([[-9, 50.3], [0, 56], [9, 50.3], [9, 42], [0, 47.8], [-9, 42]]), fill: c[4], move: { k: 'lock', i: 3, to: [0, 5] } });

  if (top) {
    // Nothing holds the mark any more: it cuts the card from edge to edge.
    for (const s of MARK) B.push({ d: path(scaled(s, 2.35, 3).map(([x, y], i): Pt => [x * 0.72 + (i === 0 || i === 3 ? -4 : 4), y])), fill: INK, move: { k: 'cut', i: 0 } });
    for (const [i, s] of MARK.entries()) moving(B, { k: 'mark', i }, () => { const p = scaled(s, 2.35, 3).map(([x, y]): Pt => [x * 0.72, y]); B.push({ d: path(p), fill: c[3], stroke: c[3], sw: 5, op: 0.22 }, { d: path(p), fill: c[3] }, { d: path([p[0], [(p[0][0] + p[1][0]) / 2, p[0][1]], [(p[2][0] + p[3][0]) / 2, p[3][1]], p[3]]), fill: c[4] }); });
    for (const [i, [x, y, w]] of [[-70, -62, 5], [-82, -44, 3], [62, -70, 4], [78, -52, 6], [90, -30, 3], [-58, 58, 4], [52, 60, 5], [70, 50, 3], [-78, 48, 3], [-46, -84, 3], [40, -88, 4]].entries()) e.drift.push({ d: box(x, y, w, w), fill: x % 4 ? c[3] : c[4], move: { k: 'bit', i } });
  } else for (const [i, s] of MARK.entries()) moving(B, { k: 'mark', i }, () => { const p = scaled(s, 0.84, 1); B.push({ d: path(p), fill: c[3] }, { d: path([p[0], [(p[0][0] + p[1][0]) / 2, p[0][1]], [(p[2][0] + p[3][0]) / 2, p[3][1]], p[3]]), fill: n >= 2 ? c[4] : c[3] }); });

  if (n >= 4) price(e.lit, [[-98, 22], [-88, 10], [-78, 17], [-66, -6], [-54, 2], [-40, -20], [40, -34], [52, -24], [64, -44], [74, -36], [94, -64]], c, 1.5 + n * 0.08);
  cache.set(tier, e); return e;
}

/** Four strokes of the mark below the card, like a signal: one lit for division IV, all four for division I. */
export function divisionBars(tier: RankTier, division: number): Shape[] {
  const c = RAMP[tier], out: Shape[] = [];
  for (let i = 0; i < 4; i++) { const x = -31 + i * 17, p: Pt[] = [[x + 6, 72], [x + 17, 72], [x + 11, 87], [x, 87]]; out.push({ d: path(p), fill: INK, stroke: INK, sw: 4 }, i <= division ? { d: path(p), fill: c[3], move: { k: 'step', i: i === division ? 4 : i } } : { ...stroke(path(p), c[1], 1.4), fill: c[0] }); }
  return out;
}

/** What a rank adds to a card's outline. `top` stands on the middle of the top edge, `left` and `right` on the corners, `side` halfway down the right edge and `sideL` the left. 0, 0 is the point on the edge. */
export type FrameArt = { top: Shape[]; left: Shape[]; right: Shape[]; side: Shape[]; sideL: Shape[]; glow: number };
const frames = new Map<RankTier, FrameArt>();
export function rankFrame(tier: RankTier): FrameArt {
  const had = frames.get(tier); if (had) return had;
  const c = RAMP[tier], n = RANK_TIERS.indexOf(tier), f: FrameArt = { top: [], left: [], right: [], side: [], sideL: [], glow: [0, 0.06, 0.14, 0.26, 0.34, 0.44, 0.54, 0.64, 0.85][n] };
  for (const s of [-1, 1]) {
    // The corner bracket, cut like the buttons. `m` turns the left corner into the right one.
    const out = s < 0 ? f.left : f.right, m = (p: Pt[]) => p.map(([x, y]): Pt => [x * -s, y]), arm = 16 + n * 3.4, w = 5 + n * 0.35;
    const bracket: Pt[] = [[2, -w], [arm, -w], [arm - w, 0], [w + 1, 0], [0, w + 1], [0, arm - w], [-w, arm], [-w, 2]];
    out.push({ d: path(m(bracket)), fill: INK, stroke: INK, sw: 3 }, { d: path(m(bracket)), fill: c[2] }, { d: path(m([[2, -w], [arm, -w], [arm - w * 0.45, -w * 0.45], [3, -w * 0.45], [-w * 0.45, 3], [-w * 0.45, arm - w * 0.45], [-w, arm], [-w, 2]])), fill: c[3] });
    if (n >= 4) out.push(stroke(line(m([[arm * 0.8, -w - 6], [-2, -w - 6], [-w - 6, -2], [-w - 6, arm * 0.8]])), c[2], 1.8));
    if (n >= 6) for (const d of n >= 7 ? [0, 9, 18] : [0, 9]) { const x = arm + 5 + d; out.push({ d: path([[x + 3, -w - 1], [x + 7.5, -w - 1], [x + 3.5, 2], [x - 1, 2]].map(([a, b]): Pt => [s < 0 ? a : -a + 6.5, b])), fill: c[3] }); }
    // The price scale, with the live price marked on it.
    if (n >= 5) { const t = s < 0 ? f.sideL : f.side; for (let i = -4; i <= 4; i++) t.push({ d: box(s < 0 ? -(i % 2 ? 8 : 14) - 3 : 3, i * 9 - 0.9, i % 2 ? 8 : 14, 1.8), fill: c[2], op: 1 - Math.abs(i) * 0.14 }); t.push({ d: path([[s * 1, 0], [s * 10, -7], [s * 27, -7], [s * 27, 7], [s * 10, 7]]), fill: c[3] }); }
  }
  if (n >= 2) {
    // A small skyline standing on the edge.
    const T = f.top, each = Math.min(n - 1, 7), H = 10 + n * 4.6;
    for (let i = each; i >= 0; i--) for (const s of i ? [-1, 1] : [1]) moving(T, { k: 'bar', i: i * 2 + (s > 0 ? 1 : 0), y: 0 }, () => candle(T, s * i * 11, -4 - H * (1 - i / (each + 1.4)) * (i % 2 ? 0.74 : 1) * (s < 0 && i ? 0.84 : 1), 0, 7.6, c, i % 2 === 1, 5 + n * 0.5));
    const w = each * 11 + 10; T.push({ d: path([[-w, -2.6], [w, -2.6], [w - 6, 4], [-w + 6, 4]]), fill: c[3] }, { d: path([[-w + 4, 1], [w - 4, 1], [w - 6, 4], [-w + 6, 4]]), fill: c[2] });
  }
  frames.set(tier, f); return f;
}

/** The skyline of a rank at full size, to stand behind the player on the profile. The ground is at the bottom, 104. */
export type AuraArt = { halo: Shape[]; far: Shape[]; near: Shape[]; lit: Shape[]; drift: Shape[]; glow: number };
const auras = new Map<RankTier, AuraArt>();
export function rankAura(tier: RankTier): AuraArt {
  const had = auras.get(tier); if (had) return had;
  const c = RAMP[tier], n = RANK_TIERS.indexOf(tier), a: AuraArt = { halo: [], far: [], near: [], lit: [], drift: [], glow: 0.1 + n * 0.055 };
  const noise = (i: number) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  if (n >= 6) dial(a.halo, c, 84, n === 6 ? [[-60, 20], [120, 200]] : [[-84, -6], [6, 84], [96, 174], [186, 264]], 60);
  const reach = (x: number) => (18 + n * 21) * (1 - 0.42 * (Math.abs(x) / 118) ** 1.5);
  const night: Ramp = [c[0], c[1], c[1], c[2], c[3]];
  // Dark towers with their windows lit, then the candles in front.
  if (n >= 1) for (let i = 0, x = -118; x < 118; i++) {
    const w = 15 + noise(i) * 9, top = 104 - Math.max(16, reach(x + w / 2) * (0.86 + noise(i + 40) * 0.24)); let lit = '';
    a.far.push({ d: box(x, top, w, 104 - top), fill: c[0] }, { d: box(x, top, w, 1), fill: c[1] });
    for (let y = top + 7; y < 98; y += 7) for (let q = x + 3; q < x + w - 4; q += 4.6) if (noise(q * 3.1 + y * 7.7) < 0.22) lit += box(q, y, 2.2, 2.8);
    if (lit) a.far.push({ d: lit, fill: c[2], op: 0.75 }); x += w + 1.5;
  }
  if (n >= 2) for (let i = -8; i <= 8; i++) { const x = i * 13.4, h = reach(x) * (0.5 + noise(i + 90) * 0.42); moving(a.near, { k: 'bar', i: i + 8, y: 104 }, () => candle(a.near, x, 104 - h, 104, 8.4, night, noise(i + 7) < 0.45, 8 + noise(i) * 6)); }
  if (n >= 4) price(a.lit, [-112, -98, -84, -72, -58, -44, -30, -14, 0, 14, 30, 44, 58, 72, 84, 98, 112].map((x, i): Pt => [x, 42 - n * 6 - i * (3 + n * 0.25) + (noise(i + 3) - 0.5) * 22]), c, 1.9);
  if (n >= 8) for (let i = 0; i < 26; i++) { const w = 1.6 + noise(i + 60) * 3; a.drift.push({ d: box(-116 + noise(i) * 232, -84 + noise(i + 20) * 130, w, w), fill: i % 3 ? c[3] : c[4], op: 0.5 + noise(i + 5) * 0.5, move: { k: 'bit', i } }); }
  auras.set(tier, a); return a;
}

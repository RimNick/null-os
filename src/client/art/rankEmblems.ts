import { RANK_TIERS, type RankTier } from '../../core/scoring/ranks';

/**
 * The nine rank emblems, made from what NULL already is: a small player card with the // mark on it, a skyline of
 * candles that rises behind it, the live price running through, and the dial from the sign-in page. A rank is one
 * colour of light on near-black. Every tier keeps what the one below it had and builds the skyline higher; at the top
 * the mark itself breaks out of the card. Pixel art on a 208 by 208 field with the middle at 0, 0, two units to a
 * pixel: every part is cut from a plain outline, then lit from the top left like the medals and chests. Each colour of a
 * part is one path of little boxes, so the parts can still move. No DOM. Provisional art.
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
const INK = '#060a08';
export const RANK_LOOK = Object.fromEntries(RANK_TIERS.map((t) => [t, { light: RAMP[t][3], face: [INK, '#0a110d', RAMP[t][0]] }])) as Record<RankTier, { light: string; face: string[] }>;

const n2 = (n: number) => +n.toFixed(2);
const path = (p: Pt[]) => `M${p.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}Z`;
const box = (x: number, y: number, w: number, h: number) => `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}Z`;
const line = (p: Pt[]) => `M${p.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}`;
const stroke = (d: string, color: string, sw: number, op?: number): Shape => ({ d, fill: 'none', stroke: color, sw, op });

/* ---------- Pixels ---------- */
const PX = 2, FROM = -122, TO = 122;
type In = (x: number, y: number) => boolean;
const inside = (p: Pt[]): In => (x, y) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
const mixHex = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** A rank's five colours as nine even steps, dark to light. */
const steps = (c: Ramp) => [mixHex(INK, c[0], 0.6), c[0], mixHex(c[0], c[1], 0.6), c[1], mixHex(c[1], c[2], 0.55), c[2], mixHex(c[2], c[3], 0.6), c[3], c[4]];
const tone = (t: string[], v: number) => t[Math.max(0, Math.min(8, Math.round(v * 8)))];
/** Fills an outline pixel by pixel; `color` may leave a pixel out. Neighbouring pixels of a colour become one box, a hair too wide so no seam shows. */
function dots(out: Shape[], within: In, color: (x: number, y: number) => string | null) {
  const by = new Map<string, string>();
  for (let y = FROM; y < TO; y += PX) for (let x = FROM; x < TO;) {
    const at = (q: number) => (within(q + 1, y + 1) ? color(q + 1, y + 1) : null), c = at(x); let e = x + PX;
    if (!c) { x = e; continue; }
    while (e < TO && at(e) === c) e += PX;
    by.set(c, `${by.get(c) ?? ''}${box(x, y, e - x + 0.2, PX + 0.2)}`); x = e;
  }
  for (const [c, d] of by) out.push({ d, fill: c });
}
/** The dark edge around a part. */
const rim = (out: Shape[], within: In, by = PX) => dots(out, (x, y) => within(x, y) || within(x - by, y) || within(x + by, y) || within(x, y - by) || within(x, y + by), () => INK);
/** Cuts a part from metal: the edge that faces up and left is lit, the other in shade. `deep` is how wide the bevel is. */
function carve(out: Shape[], within: In, c: Ramp, deep = 4, base = 0.66, edge = true) {
  const t = steps(c), k = Math.ceil(deep / PX);
  if (edge) rim(out, within);
  dots(out, within, (x, y) => {
    let gx = 0, gy = 0;
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) if ((i || j) && Math.hypot(i, j) * PX <= deep + 0.6 && !within(x + i * PX, y + j * PX)) { const w = 1 / Math.hypot(i, j); gx -= i * w; gy -= j * w; }
    const g = Math.hypot(gx, gy);
    return tone(t, base + (g > 0.2 ? ((gx * 0.55 + gy * 0.83) / g) * 0.36 : 0));
  });
}
/** The nearest pixel edge. */
const snap = (v: number) => Math.round(v / PX) * PX;

/** One candle: lit from the left like the towers of the city, or hollow. `bottom` can run behind something else. */
function candle(out: Shape[], x: number, top: number, bottom: number, _w: number, c: Ramp, hollow = false, wick = 9) {
  const l = snap(x - 4), y = Math.min(snap(top), bottom - PX), h = bottom - y, t = steps(c), dark = hollow ? 3 : 0;
  out.push({ d: box(l - 1, y - 1, 10, h + 1), fill: INK }, { d: box(l + 2, y - snap(wick), 3, snap(wick)), fill: t[6 - dark] });
  out.push({ d: box(l, y, 8, h), fill: t[5 - dark] }, { d: box(l, y, 2, h), fill: t[7 - dark] }, { d: box(l + 6, y, 2, h), fill: t[Math.max(1, 4 - dark)] }, { d: box(l, y, 8, PX), fill: t[hollow ? 5 : 8] });
}
/** The dial of the sign-in page: broken arcs and a scale. */
function dial(out: Shape[], c: Ramp, rad: number, arcs: Array<[number, number]>, ticks: number) {
  const t = steps(c), deg = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI;
  dots(out, (x, y) => Math.abs(Math.hypot(x, y) - rad) < 2.2 && arcs.some(([a, b]) => [0, 360].some((o) => deg(x, y) + o >= a && deg(x, y) + o <= b)), (x, y) => tone(t, 0.62 - ((x * 0.55 + y * 0.83) / rad) * 0.3));
  dots(out, (x, y) => { const q = Math.hypot(x, y), i = Math.round(((deg(x, y) + 360) / 360) * ticks) % ticks, a = (i / ticks) * Math.PI * 2, far = i % 6 ? 13 : 17; return q < rad - 7 && q > rad - far && Math.hypot(x - Math.cos(a) * q, y - Math.sin(a) * q) < 1; }, () => t[4]);
}
/** The live price: a line with a light on its end. */
function price(out: Shape[], p: Pt[], c: Ramp, sw = 2.2) {
  // The line climbs in steps of a pixel.
  const run: Pt[] = [];
  for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], n = Math.max(1, Math.round((x1 - x0) / PX)); for (let q = 0; q < n; q++) { const x = snap(x0) + q * PX, y = snap(y0 + ((y1 - y0) * (q + 0.5)) / n); run.push([x, y], [x + PX, y]); } }
  const [x, y] = run[run.length - 1], w = sw > 1.9 ? 3 : 2.4;
  moving(out, { k: 'line', i: 0 }, () => out.push(stroke(line(run.map(([a, b]): Pt => [a, b + PX])), INK, w, 0.75), stroke(line(run), c[4], w)));
  const gem = (k: number): Shape[] => { const o: Shape[] = []; dots(o, (a, b) => Math.abs(a - x - 1) + Math.abs(b - y - 1) < k, () => c[3]); return o; };
  moving(out, { k: 'dot', i: 0, y, to: [x, y] }, () => out.push(...gem(9).map((g) => ({ ...g, op: 0.4 }))));
  moving(out, { k: 'tip', i: 0 }, () => out.push(...gem(6.5).map((g) => ({ ...g, fill: c[3] })), ...gem(3.5).map((g) => ({ ...g, fill: c[4] }))));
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
  if (n >= 2) { const w = 54 + Math.min(beside, 5) * 10; e.city.push({ d: box(-w - 1, 31, w * 2 + 2, 6), fill: INK }, { d: box(-w, 32, w * 2, 2), fill: c[3] }, { d: box(-w, 34, w * 2, 2), fill: c[1] }); for (let i = 0; i < Math.min(n, 6); i++) for (const s of [-1, 1]) e.city.push({ d: box(snap(s * (50 + i * 8) - 5), 40 + (i % 3) * 4, 10 - snap(i), PX), fill: c[2], op: 0.55 - i * 0.06, move: { k: 'water', i: i * 2 + (s > 0 ? 1 : 0) } }); }

  // The card.
  const whole = inside(CARD()), face = inside(CARD(9)), t = steps(c), hue = steps([INK, c[0], mixHex(c[0], c[1], 0.7), c[1], c[2]]);
  rim(B, whole, 4);
  carve(B, (x, y) => whole(x, y) && !face(x, y), c, n < 1 ? 2.4 : 4.2, n < 1 ? 0.5 : 0.62, false);
  // The enamel inside: darker towards the point, a slanting shine, and from Platinum the lines of a chart.
  dots(B, face, (x, y) => {
    if (!face(x - PX, y) || !face(x, y - PX)) return INK;
    const shine = Math.abs(x + (y + 48) * 0.5 - 6) < 8 || Math.abs(x + (y + 48) * 0.5 - 22) < 2, grid = n >= 4 && Math.abs(((y + 60) % 16) - 1) < 1;
    return tone(hue, 0.4 - (y + 40) * 0.0042 + (shine ? 0.13 : 0) + (grid ? 0.1 : 0) + ((x + y) % 4 ? 0 : 0.03));
  });
  if (n >= 1) for (const [x, y] of [[-37, -41], [37, -41], [0, 47]] as Pt[]) B.push({ d: box(snap(x) - 1, snap(y), 4, 4), fill: INK }, { d: box(snap(x) - 1, snap(y), 2, 2), fill: t[8] });
  // Corner plates, the way the terminal marks something it is watching.
  const plate = (p: Pt[], move: Move) => moving(B, move, () => carve(B, inside(p), [c[1], c[2], c[3], c[4], '#ffffff'], 3, 0.6));
  if (n >= 3) for (const s of [-1, 1]) plate([[s * 38, -52], [s * 20, -52], [s * 26, -42], [s * 33, -42], [s * 38, -37], [s * 38, -28], [s * 48, -22], [s * 48, -42]], { k: 'lock', i: s, to: [s * 4, -4] });
  if (n >= 5) for (const s of [-1, 1]) plate([[s * 48, 32], [s * 48, 12], [s * 38, 17], [s * 38, 24], [s * 22, 33], [s * 22, 45]], { k: 'lock', i: s * 2, to: [s * 4, 3.5] });
  if (n >= 7) plate([[-13, 50], [0, 60], [13, 50], [13, 40], [0, 48], [-13, 40]], { k: 'lock', i: 3, to: [0, 5] });

  if (top) {
    // Nothing holds the mark any more: it cuts the card from edge to edge.
    const big = MARK.map((s) => scaled(s, 2.35, 3).map(([x, y]): Pt => [x * 0.72, y]));
    moving(B, { k: 'cut', i: 0 }, () => { for (const p of big) rim(B, inside(p), 4); });
    for (const [i, p] of big.entries()) moving(B, { k: 'mark', i }, () => { carve(B, inside(p), c, 5, 0.74, false); });
    for (const [i, [x, y, w]] of [[-70, -62, 4], [-82, -44, 4], [62, -70, 4], [78, -52, 6], [90, -30, 2], [-58, 58, 4], [52, 60, 4], [70, 50, 2], [-78, 48, 4], [-46, -84, 2], [40, -88, 4]].entries()) e.drift.push({ d: box(x, y, w, w), fill: x % 4 ? c[3] : c[4], move: { k: 'bit', i } });
  } else for (const [i, s] of MARK.entries()) moving(B, { k: 'mark', i }, () => { const p = inside(scaled(s, 0.86, 0)); dots(B, (x, y) => p(x - 4, y - 4) && !p(x, y), () => INK); carve(B, p, c, 3.4, n < 2 ? 0.68 : 0.8); });

  if (n >= 4) price(e.lit, [[-98, 22], [-88, 10], [-78, 17], [-66, -6], [-54, 2], [-40, -20], [40, -34], [52, -24], [64, -44], [74, -36], [94, -64]], c, 1.5 + n * 0.08);
  cache.set(tier, e); return e;
}

const solid = (p: Pt[]) => { const o: Shape[] = []; dots(o, inside(p), () => INK); return o[0].d; };
/** Four strokes of the mark below the card, like a signal: one lit for division IV, all four for division I. */
export function divisionBars(tier: RankTier, division: number): Shape[] {
  const c = RAMP[tier], out: Shape[] = [];
  for (let i = 0; i < 4; i++) { const x = -31 + i * 17, p: Pt[] = [[x + 6, 72], [x + 17, 72], [x + 11, 87], [x, 87]]; rim(out, inside(p), 4); out.push(i <= division ? { d: solid(p), fill: c[3], move: { k: 'step', i: i === division ? 4 : i } } : { d: solid(p), fill: steps(c)[2] }); }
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
    carve(out, inside(m(bracket)), c, 3, 0.66);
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

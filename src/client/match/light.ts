/**
 * The trail of light on the match chart. A light runs along the tops of the bars to the live price, again and again, and pulls an
 * upright ribbon behind it: a white-hot edge with its colour falling straight down from it. The ribbon is as long as the light is fast,
 * so it stretches when the price speeds up and draws together when it slows down. It turns only square corners: along the top of a
 * bar, straight up or down to the next, and it climbs a tall bar as fast as it runs along a flat stretch.
 */
export type LightPath = { /** Middles of the bars, left to right. */ xs: number[]; /** Upper ends of their bodies; the last one is the live price. */ tops: number[]; /** Their bodies: top and height. */ bodies: Array<[number, number]>; barW: number; /** Colour (#rrggbb) at each bar. */ colors: string[] };
/** One light: how far its front has come from the start of the path and how long its ribbon is, both in pixels along the way. The front runs on past the end, so the ribbon follows it in. */
export type Light = { front: number; len: number };

const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const hex = (a: number) => Math.round(clamp(a) * 255).toString(16).padStart(2, '0');
export const whiter = (c: string, k: number) => `#${[1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * clamp(k)).toString(16).padStart(2, '0'); }).join('')}`;

/** How brightly the spot `at` pixels from the start is lit: full at the front, fading to nothing at the end of the ribbon. */
export function litAt(lights: Light[], at: number): number {
  let best = 0;
  for (const l of lights) { const back = l.front - at; if (back >= 0 && back < l.len) best = Math.max(best, (1 - back / l.len) ** 1.35); }
  return best;
}

/** The way of the light: straight pieces with square corners, and the distance from the start to each. */
type Piece = { x: number; y: number; dx: number; dy: number; len: number; at: number; bar: number };
export type Track = { pieces: Piece[]; span: number };
export function trackOf(p: LightPath): Track {
  const pieces: Piece[] = [], n = p.xs.length - 1;
  let at = 0;
  const go = (x: number, y: number, dx: number, dy: number, bar: number) => { const len = Math.abs(dx + dy); if (len > 0) { pieces.push({ x, y, dx, dy, len, at, bar }); at += len; } };
  for (let i = 0; i <= n; i++) {
    const a = Math.round(i ? (p.xs[i - 1] + p.xs[i]) / 2 : p.xs[0] - p.barW / 2), b = Math.round(i < n ? (p.xs[i] + p.xs[i + 1]) / 2 : p.xs[n] + p.barW / 2);
    if (i) go(a, p.tops[i - 1], 0, p.tops[i] - p.tops[i - 1], i);
    go(a, p.tops[i], b - a, 0, i);
  }
  return { pieces, span: at };
}
/** The point `s` pixels along the way. */
export function pointAt({ pieces }: Track, s: number) {
  const q = pieces.find((v) => s < v.at + v.len) ?? pieces[pieces.length - 1], k = clamp((s - q.at) / q.len);
  return { x: q.x + q.dx * k, y: q.y + q.dy * k, bar: q.bar };
}

/** The colour of the ribbon from its edge down, as a picture one pixel wide that is stretched into place. */
const sheets = new Map<string, HTMLCanvasElement>();
function sheet(color: string): HTMLCanvasElement {
  let c = sheets.get(color);
  if (c) return c;
  if (sheets.size > 48) sheets.clear();
  c = document.createElement('canvas'); c.width = 1; c.height = 64;
  const ctx = c.getContext('2d')!, g = ctx.createLinearGradient(0, 0, 0, 64);
  for (const [at, a] of [[0, 0.95], [0.3, 0.72], [0.6, 0.36], [0.85, 0.1], [1, 0]]) g.addColorStop(at, whiter(color, 0.12 * (1 - at)) + hex(a));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1, 64);
  sheets.set(color, c);
  return c;
}

/** Pixels drawn in one go: short enough for an even fade. */
const STEP = 5;
export type Glow = { /** Height of the ribbon. */ height: number; /** Thickness of its edge, 1 is the usual one. */ size: number; /** 0 to 1. */ light: number; /** How white the edge is. */ core: number };

/** Draws the ribbon and the blade of light at its front. The bodies of the bars stay clear: the ribbon stands behind them, its edge runs over them. */
export function drawLight(ctx: CanvasRenderingContext2D, p: LightPath, track: Track, lights: Light[], g: Glow) {
  const { pieces, span } = track, up = 1.5 * g.size;
  /** Every lit bit of the way, `STEP` long. */
  const bits: Array<{ q: Piece; a: number; b: number; power: number }> = [];
  for (const q of pieces) {
    if (!lights.some((l) => l.front > q.at && l.front - l.len < q.at + q.len)) continue;
    const n = Math.max(1, Math.round(q.len / STEP));
    for (let k = 0; k < n; k++) { const power = g.light * litAt(lights, q.at + ((k + 0.5) / n) * q.len); if (power > 0.015) bits.push({ q, a: k / n, b: (k + 1) / n, power }); }
  }
  ctx.save();
  let from = Infinity, to = -Infinity;
  for (const { q, a, b, power } of bits) if (q.dx) {
    const x0 = Math.round(q.x + q.dx * a), x1 = Math.round(q.x + q.dx * b);
    from = Math.min(from, x0); to = Math.max(to, x1);
    ctx.globalAlpha = power; ctx.drawImage(sheet(p.colors[q.bar]), x0, q.y - up, x1 - x0, g.height);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
  p.bodies.forEach(([y, h], i) => { const x = p.xs[i] - p.barW / 2; if (x < to && x + p.barW > from) ctx.fillRect(x, y, p.barW, h); });
  ctx.globalCompositeOperation = 'source-over';
  for (const [w, white, k] of [[9, 0, 0.2], [4.5, 0.1, 0.9], [2, g.core, 1]]) {
    const t = w * g.size;
    for (const { q, a, b, power } of bits) {
      // Pieces overlap by half the line at the corners, so those are square and closed.
      const cap = k < 0.5 ? 0 : t / 2, l0 = a === 0 ? -cap : 0, l1 = b === 1 ? cap : 0, d = Math.sign(q.dx + q.dy), s0 = Math.abs(q.dx + q.dy) * a + l0, s1 = Math.abs(q.dx + q.dy) * b + l1;
      ctx.fillStyle = whiter(p.colors[q.bar], white) + hex(k * power);
      if (q.dx) ctx.fillRect(q.x + s0, q.y - up - t / 2, s1 - s0, t);
      else ctx.fillRect(q.x - t / 2, (d > 0 ? q.y + s0 : q.y - s1) - up, t, s1 - s0);
    }
  }
  for (const l of lights) {
    const past = l.front - span; // it goes out within a few pixels of the end
    if (l.front < 0 || past > 40) continue;
    const { x, y, bar } = pointAt(track, l.front), a = g.light * clamp(l.front / 30) * clamp((l.len - 8) / 30) * (past > 0 ? 1 - past / 40 : 1), c = p.colors[bar], top = y - 7 * g.size;
    for (const [w, white, k] of [[9, 0, 0.28], [3, g.core, 1]]) {
      const grad = ctx.createLinearGradient(0, top, 0, y + g.height * 1.1);
      grad.addColorStop(0, whiter(c, white) + hex(k * a)); grad.addColorStop(0.35, whiter(c, white * 0.7) + hex(k * a * 0.85)); grad.addColorStop(1, c + '00');
      ctx.fillStyle = grad; ctx.fillRect(x - (w * g.size) / 2, top, w * g.size, g.height * 1.1 + 7 * g.size);
    }
  }
  ctx.restore();
}

/** The live price over the last moments: [when, price], oldest first. */
export type Ticks = Array<[number, number]>;
/** The stretch of real time that counts as "right now" for the light, about four prices in a match. */
const NOW_MS = 2500;
/** Moves over that time: one that hardly shows, and one that is a rocket or a crash. In between it goes by ratio, as prices do. */
const CALM = 0.0002, WILD = 0.015;
/** Notes a new price. One far off the last is another coin, so it starts over. */
export function noteTick(ticks: Ticks, t: number, price: number) {
  const last = ticks[ticks.length - 1];
  if (last && Math.abs(price / last[1] - 1) > 0.08) ticks.length = 0;
  if (!last || last[1] !== price || !ticks.length) ticks.push([t, price]);
  while (ticks.length > 2 && ticks[1][0] < t - NOW_MS) ticks.shift();
}
/** How fast the price is moving at `t`, up or down, 0 to 1. */
export function paceNow(ticks: Ticks, t: number): number {
  const last = ticks[ticks.length - 1];
  if (!last) return 0;
  let was = ticks[0][1];
  for (const [at, p] of ticks) if (at <= t - NOW_MS) was = p;
  const move = Math.abs(last[1] / was - 1);
  return move <= CALM ? 0 : clamp(Math.log(move / CALM) / Math.log(WILD / CALM));
}

/** Speed of the live light in pixels a second: in a still market, and what a skyrocketing price adds to it. */
const SLOW = 150, FAST = 1150;
/** The ribbon is what the light covers in this time (seconds), but never the whole way, or nothing would seem to move. */
const STRETCH = 0.6, LONGEST = 0.7;
/** However fast, one pass takes at least about this long (seconds), so the eye can follow it. */
const QUICKEST = 0.6;
/** A slow light sets off nearer to the live price: about this long before it gets there (seconds). */
const WAY = 3;

/**
 * Moves the live lights on by `dt` ms. `pace` is how fast the price moves right now, 0 to 1. Each light speeds up on its way, so its
 * ribbon stretches as it runs. The next one sets off when most of the last ribbon has come in, after `rest` pixels more.
 */
export function moveLights(lights: Light[], dt: number, span: number, pace: number, scale = 1, rest = 0): Light[] {
  const top = Math.min((SLOW + FAST * clamp(pace)) * scale, span / QUICKEST), k = 1 - Math.exp(-dt / 160);
  const next = lights.map((l) => {
    const v = top * (0.6 + 0.8 * clamp(l.front / span));
    return { front: l.front + (v * dt) / 1000, len: l.len + (Math.min(v * STRETCH, span * LONGEST) - l.len) * k };
  }).filter((l) => l.front - l.len < span);
  const last = lights[lights.length - 1];
  return !last || last.front >= span + last.len * 0.55 + rest ? [...next, { front: Math.max(0, span - top * WAY), len: 12 }] : next;
}

/** A light `u` passes into its way (1 = arrived): it speeds up as it goes, and its ribbon reaches `stretch` of the way at full speed. */
export function lightAt(u: number, span: number, stretch: number): Light | null {
  if (u < 0) return null;
  const front = span * (u < 1 ? u ** 1.6 : 1 + 1.6 * (u - 1)), len = Math.max(12, span * stretch * Math.min(1, u) ** 0.6);
  return front - len < span ? { front, len } : null;
}

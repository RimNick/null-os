import type { Rarity } from '../../core/scoring/rarity';

/**
 * The moving bar as a ribbon of solid light: white-hot at the live price, solid colour behind it, a crisp bright line down both
 * edges and a clean cut at the far end. It is the bar itself, from its open to the price, so it stretches and shortens with it
 * and leaves nothing behind. After a sale the same ribbon lies on the bar you sold on, in the colour of the trade's rarity.
 */
export type RibbonBar = { x: number; w: number; /** Heights on the canvas: the live price, and where the bar opened. */ price: number; open: number };

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const hex = (a: number) => Math.round(clamp(a) * 255).toString(16).padStart(2, '0');
/** `color` (#rrggbb) moved towards white. */
const whiter = (color: string, k: number) => `#${[1, 3, 5].map((i) => { const v = parseInt(color.slice(i, i + 2), 16); return Math.round(v + (255 - v) * clamp(k)).toString(16).padStart(2, '0'); }).join('')}`;

/** Shortest ribbon, so a bar that has only just opened still shows its light. */
export const SHORTEST = 10;
/** The glow lies equally on every side: this far out, this strong. */
const GLOW = [[11, 0.05], [7.5, 0.08], [4.5, 0.13], [2.2, 0.24]];

/** `size` is the thickness of its light (1 on an ordinary screen), `reach` the least length, `core` how white it burns, `a` its strength. */
export function drawRibbon(ctx: CanvasRenderingContext2D, b: RibbonBar, color: string, { size = 1, reach = SHORTEST, core = 0.9, a = 1 } = {}) {
  const side = b.open < b.price ? -1 : 1, len = Math.max(reach, Math.abs(b.open - b.price)), end = b.price + side * len, left = b.x - b.w / 2, rail = Math.min(2.2 * size, b.w / 5);
  const box = (y0: number, y1: number, x: number, w: number) => ctx.fillRect(x, Math.min(y0, y1), w, Math.abs(y1 - y0));
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  for (const [out, k] of GLOW) {
    const o = out * size;
    ctx.fillStyle = color + hex(k);
    ctx.beginPath(); ctx.roundRect(left - o, Math.min(b.price, end) - o, b.w + 2 * o, len + 2 * o, o); ctx.fill();
  }
  const g = ctx.createLinearGradient(0, b.price, 0, end), hot = Math.min(0.5, (46 * size) / len); // most of it is colour, however short the bar
  g.addColorStop(0, whiter(color, core)); g.addColorStop(hot * 0.35, whiter(color, core * 0.55)); g.addColorStop(hot, whiter(color, core * 0.07)); g.addColorStop(1, color);
  ctx.fillStyle = g; box(b.price, end, left, b.w);
  ctx.fillStyle = whiter(color, 0.78); box(b.price, end, left, rail); box(b.price, end, left + b.w - rail, rail);
  ctx.fillStyle = whiter(color, 0.97); box(b.price - side * 1.5 * size, b.price + side * 2.5 * size, left - 1, b.w + 2);
  ctx.restore();
}

/** A finished trade to show on the chart. `time` is when it closed (market time). */
export type Award = { id: string; rarity: Rarity; time: number };
export type RibbonLook = { color: string; /** How long it lasts (ms). */ ms: number; /** Least length: a rare sale on a tiny bar still stretches out. */ reach: number; size: number; core: number; /** Strength of the colour, 0 to 1. */ light: number; sparks: number };
/** The rarer the trade, the longer, brighter and denser its light, and the longer it stays. */
export const RIBBON_LOOKS: Record<Rarity, RibbonLook> = {
  common: { color: '#A0A8B0', ms: 1100, reach: 24, size: 0.9, core: 0.5, light: 0.8, sparks: 0 },
  uncommon: { color: '#00FF88', ms: 1500, reach: 38, size: 1, core: 0.6, light: 0.88, sparks: 8 },
  rare: { color: '#00F0FF', ms: 2000, reach: 54, size: 1.15, core: 0.7, light: 0.92, sparks: 16 },
  epic: { color: '#BD45FF', ms: 2600, reach: 74, size: 1.35, core: 0.75, light: 0.95, sparks: 28 },
  legendary: { color: '#FF9D35', ms: 3400, reach: 98, size: 1.6, core: 0.85, light: 0.98, sparks: 44 },
  mythic: { color: '#FF247C', ms: 4400, reach: 126, size: 1.9, core: 1, light: 1, sparks: 70 },
};

/** Strength and least length of a rarity's light `t` ms in: it stretches out, stays, and draws back in while it fades. `still`: it only fades. */
export function awardAt(look: RibbonLook, t: number, still = false) {
  const u = clamp(t / look.ms), out = smooth((u - 0.58) / 0.42);
  return { a: look.light * smooth(t / 160) * (1 - out), reach: look.reach * (still ? 1 : smooth(t / 420) * (1 - out)) };
}

/** No spark gets further from the bar than this, so the candles around it stay readable. */
export const SPARK_REACH = 40;
/** The same "random" number for the same spark on every frame. */
const roll = (i: number, salt: number) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** The light of a finished trade, `t` ms in. False once it is over. */
export function drawAward(ctx: CanvasRenderingContext2D, b: RibbonBar, look: RibbonLook, t: number, { scale = 1, longest = Infinity, calm = false, still = false } = {}): boolean {
  if (t >= look.ms) return false;
  const { a, reach } = awardAt(look, t, still), least = Math.max(SHORTEST, Math.min(longest, reach * scale));
  drawRibbon(ctx, b, look.color, { size: look.size * scale, reach: least, core: look.core, a });
  if (calm || still) return true;
  const side = b.open < b.price ? -1 : 1, len = Math.max(least, Math.abs(b.open - b.price));
  ctx.save();
  for (let i = 0; i < look.sparks; i++) {
    const life = 500 + 500 * roll(i, 1), u = (t - roll(i, 2) * Math.max(0, look.ms - life)) / life;
    if (u <= 0 || u >= 1) continue;
    const dir = i % 2 ? 1 : -1, x = b.x + dir * (b.w / 2 + SPARK_REACH * scale * roll(i, 3) * (1 - (1 - u) ** 2)), y = b.price + side * len * roll(i, 4) - side * 14 * u * scale;
    ctx.fillStyle = whiter(look.color, 0.55 * (1 - u)) + hex(look.light * (1 - u)); ctx.fillRect(x - scale, y - 2 * scale, 2 * scale, 4 * scale);
  }
  ctx.restore();
  return true;
}

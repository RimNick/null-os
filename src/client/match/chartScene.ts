import type { Candle } from '../../core/market/types';
import { avatarUrl } from '../components/Avatar';

/** The match chart's drama (looks only): how hot or how broken the last few candles are. Reads revealed candles only. */
export type Mood = 'calm' | 'up' | 'down' | 'rocket' | 'crash';
/** Candles that count as "right now", and the move over them that sets off the full show. */
const RECENT = 12, BIG = 0.05;

/** -1 (crash) to 1 (rocket): the move out of the recent low or high, as a share of a big move. */
export function heatOf(c: Candle[]): number {
  const near = c.slice(-RECENT);
  if (near.length < 3) return 0;
  const now = near[near.length - 1].close;
  const up = now / Math.min(...near.map((d) => d.low)) - 1, down = 1 - now / Math.max(...near.map((d) => d.high));
  return Math.max(-1, Math.min(1, (up - down) / BIG));
}
export const moodOf = (h: number): Mood => (h >= 0.9 ? 'rocket' : h <= -0.9 ? 'crash' : h > 0.25 ? 'up' : h < -0.25 ? 'down' : 'calm');

/** Someone else's trade, shown on the chart as their portrait. */
export type RivalMark = { id: string; name: string; avatar: string; time: number; price: number; buy: boolean };

const faces = new Map<string, HTMLImageElement>();
/** The portrait as an image, or null until it has decoded; `ready` then asks for one more frame. */
export function face(code: string, ready: () => void): HTMLImageElement | null {
  let im = faces.get(code);
  if (!im) { im = new Image(); im.onload = ready; im.src = avatarUrl(code); faces.set(code, im); }
  return im.complete && im.naturalWidth ? im : null;
}

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Flames standing on a candle's top, in three layers from deep orange to near white. `t` is seconds. */
export function flames(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, size: number, seed: number, t: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const layers: Array<[string, number, number]> = [['255,92,24', 1, 0.5], ['255,168,50', 0.68, 0.6], ['255,240,190', 0.36, 0.75]];
  for (const [rgb, k, a] of layers) {
    for (let j = 0; j < 3; j++) {
      const n = hash(seed * 7 + j * 3.7), sway = Math.sin(t * (5 + n * 4) + n * 20);
      const h = size * k * (0.55 + n * 0.55 + sway * 0.12), cx = x + (j - 1) * w * 0.27 * k, half = w * (0.3 + 0.1 * n) * k;
      const g = ctx.createLinearGradient(0, top + size * 0.2, 0, top - h);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.55, `rgba(${rgb},${a * 0.6})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx - half, top + size * 0.2);
      ctx.bezierCurveTo(cx - half * 1.3, top - h * 0.35, cx - half * 0.1 + sway * 2, top - h * 0.5, cx + sway * w * 0.18, top - h);
      ctx.bezierCurveTo(cx + half * 0.5 + sway * 2, top - h * 0.5, cx + half * 1.3, top - h * 0.3, cx + half, top + size * 0.2);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

/** Sparks drifting up and back from the live price. */
export function embers(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, n: number, t: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = hash(i + 1), b = hash(i + 91), life = (t * (0.22 + a * 0.3) + b) % 1;
    const px = x - reach * (life * (0.3 + a * 0.8)) + Math.sin(t * 2 + i) * 8, py = y + reach * 0.3 * (b - 0.25) - life * reach * (0.2 + b * 0.45);
    ctx.fillStyle = `rgba(255,${150 + Math.round(a * 90)},${60 + Math.round(b * 80)},${(1 - life) * 0.9})`;
    const s = 1.2 + a * 2.6 * (1 - life);
    ctx.beginPath(); ctx.arc(px, py, s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Cracks through a falling candle, glowing from inside, with pieces breaking off its edges. */
export function cracks(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number, seed: number, bg: string, t: number, reach: number) {
  if (h > 14) {
    const run = () => {
      ctx.beginPath();
      const steps = Math.max(3, Math.min(16, Math.round(h / 13)));
      for (let i = 0; i <= steps; i++) {
        const px = x + (hash(seed + i * 1.7) - 0.5) * w * 0.72, py = top + (h * i) / steps;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        if (i && i < steps && hash(seed + i * 5.1) > 0.4) { const side = hash(seed + i) > 0.5 ? 1 : -1; ctx.lineTo(x + side * w * 0.5, py + (hash(seed + i * 9) - 0.3) * 12); ctx.moveTo(px, py); }
      }
    };
    ctx.save();
    ctx.beginPath(); ctx.rect(x - w / 2, top, w, h); ctx.clip();
    ctx.lineJoin = 'miter';
    run(); ctx.strokeStyle = bg; ctx.lineWidth = 3.4; ctx.stroke();
    run(); ctx.strokeStyle = 'rgba(255,196,180,0.85)'; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.restore();
  }
  const n = Math.min(12, Math.round(h / 14));
  for (let i = 0; i < n; i++) {
    const a = hash(seed * 3 + i), b = hash(seed * 5 + i), side = a > 0.5 ? 1 : -1, life = (b + t * 0.25) % 1;
    const px = x + side * (w * 0.5 + 4 + life * reach * (0.3 + a)), py = top + h * hash(seed + i * 11) + life * life * reach * 1.6, s = (3 + b * 6) * (1 - life * 0.6);
    ctx.save(); ctx.translate(px, py); ctx.rotate(a * 6 + life * 4);
    ctx.fillStyle = `rgba(214,104,112,${(1 - life) * 0.9})`;
    ctx.beginPath(); ctx.moveTo(-s, -s * 0.5); ctx.lineTo(s * 0.8, -s * 0.8); ctx.lineTo(s * 0.4, s * 0.9); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

import { RARITY, RARITY_ORDER, wheelSlices, type Odds, type Rarity, type Slice } from '../../core/loot/loot';
import { add, clamp, glow, mix, rgba, TAU } from '../finish/engine';
import { drawChest } from './chest';

/**
 * The rewards wheel (0.3.44): a machined dial. Its slices come from wheelSlices(), the same numbers that decide the
 * result, so a slice is always exactly as wide as its chance.
 */
export type WheelPose = {
  /** Turn of the dial, in radians. The pointer is at the top. */
  rot: number;
  /** Slice that has won: it lights up and the others go dark. */
  won?: number | null; wonK?: number;
  /** 0–1: the legendary slice glows while it grows. */
  hot?: number;
  t?: number;
};
/** Two odds blended, for the moment the slice grows. */
export const blend = (a: Odds, b: Odds, k: number): Odds => Object.fromEntries(RARITY_ORDER.map((r) => [r, mix(a[r], b[r], k)])) as Odds;
const INK: Record<Rarity, [string, string]> = { common: ['#2b3430', '#161c19'], uncommon: ['#1c4168', '#0d2036'], rare: ['#43277a', '#1e1138'], epic: ['#7a3a12', '#371808'], legendary: ['#c4932b', '#6a4a10'] };

function dial(c: CanvasRenderingContext2D, R: number, slices: Slice[], won: number | null, wonK: number, hot: number) {
  const r0 = R * 0.34, r1 = R * 0.86;
  slices.forEach((s, i) => {
    const a0 = s.from * TAU - Math.PI / 2, a1 = s.to * TAU - Math.PI / 2, mid = (a0 + a1) / 2, col = RARITY[s.tier].color, dark = won !== null && won !== i ? wonK * 0.72 : 0;
    const g = c.createRadialGradient(0, 0, r0, 0, 0, r1); g.addColorStop(0, INK[s.tier][1]); g.addColorStop(1, INK[s.tier][0]);
    c.beginPath(); c.arc(0, 0, r1, a0, a1); c.arc(0, 0, r0, a1, a0, true); c.closePath(); c.fillStyle = g; c.fill();
    c.save(); c.clip();
    glow(c, Math.cos(mid) * r1, Math.sin(mid) * r1, R * 0.34, col, s.tier === 'legendary' ? 0.55 + hot * 0.45 : 0.22);
    if (won === i) glow(c, Math.cos(mid) * R * 0.62, Math.sin(mid) * R * 0.62, R * 0.5, col, 0.65 * wonK);
    c.restore();
    c.strokeStyle = rgba(col, 0.9); c.lineWidth = R * 0.02; c.beginPath(); c.arc(0, 0, r1 - R * 0.01, a0, a1); c.stroke();
    // The chest in its slice, no wider than the slice itself.
    const wide = (s.to - s.from) * TAU * R * 0.64, size = Math.min(R * 0.23, wide * 0.8);
    c.save(); c.rotate(mid + Math.PI / 2); c.translate(0, -R * 0.63); if (size > R * 0.035) drawChest(c, 0, size * 0.05, size, s.tier, { yaw: -0.3 }); c.restore();
    if (dark) { c.beginPath(); c.arc(0, 0, r1 + 1, a0, a1); c.arc(0, 0, r0, a1, a0, true); c.closePath(); c.fillStyle = `rgba(5,8,6,${dark})`; c.fill(); }
  });
  for (const s of slices) { const a = s.from * TAU - Math.PI / 2; c.strokeStyle = '#050806'; c.lineWidth = R * 0.013; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); c.strokeStyle = 'rgba(230,245,235,0.2)'; c.lineWidth = Math.max(0.6, R * 0.003); c.beginPath(); c.moveTo(Math.cos(a + 0.008) * r0, Math.sin(a + 0.008) * r0); c.lineTo(Math.cos(a + 0.008) * r1, Math.sin(a + 0.008) * r1); c.stroke(); }
  // Marks around the edge, every 1% of a turn.
  for (let i = 0; i < 100; i++) { const a = (i / 100) * TAU - Math.PI / 2, big = i % 5 === 0; c.strokeStyle = big ? 'rgba(220,235,226,0.6)' : 'rgba(220,235,226,0.24)'; c.lineWidth = R * (big ? 0.006 : 0.004); c.beginPath(); c.moveTo(Math.cos(a) * R * 0.895, Math.sin(a) * R * 0.895); c.lineTo(Math.cos(a) * R * (big ? 0.935 : 0.918), Math.sin(a) * R * (big ? 0.935 : 0.918)); c.stroke(); }
}

let cache: { key: string; cv: HTMLCanvasElement } | null = null;
export function drawWheel(c: CanvasRenderingContext2D, x: number, y: number, R: number, odds: Odds, p: WheelPose) {
  if (R < 1) return; // the screen is closing and has no size left
  const slices = wheelSlices(odds), won = p.won ?? null, hot = p.hot ?? 0, t = p.t ?? 0, wonK = p.wonK ?? 1;
  c.save(); c.translate(x, y);
  const back = c.createRadialGradient(0, R * 0.1, R * 0.6, 0, R * 0.1, R * 1.22); back.addColorStop(0, 'rgba(0,0,0,0.85)'); back.addColorStop(0.75, 'rgba(0,0,0,0.5)'); back.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = back; c.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6);
  // Housing: a thick steel ring that does not turn.
  const metal = (r: number, a: string, b: string, d: string) => { const g = c.createLinearGradient(-r * 0.7, -r, r * 0.7, r); g.addColorStop(0, a); g.addColorStop(0.45, b); g.addColorStop(0.55, d); g.addColorStop(1, a); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); };
  metal(R * 1.04, '#8f9d95', '#3a4540', '#1d2521'); metal(R * 1.015, '#2b3530', '#141a17', '#0d1210'); metal(R * 0.96, '#0a0f0c', '#0d1310', '#070a08');
  // The face is drawn once and then only turned: it changes only while the slice grows or a slice has won.
  const moving = wonK < 1 || (hot > 0 && hot < 1), size = Math.ceil(R * 2), key = [size, odds.legendary.toFixed(4), won, c.getTransform().a].join(':');
  c.save(); c.rotate(p.rot);
  if (moving) dial(c, R, slices, won, wonK, hot);
  else {
    if (cache?.key !== key) { const d = c.getTransform(), k = Math.hypot(d.a, d.b), cv = document.createElement('canvas'); cv.width = cv.height = Math.ceil(size * k); const q = cv.getContext('2d')!; q.scale(k, k); q.translate(R, R); dial(q, R, slices, won, wonK, hot); cache = { key, cv }; }
    c.drawImage(cache.cv, -R, -R, size, size);
  }
  c.restore();
  if (won !== null) { const s = slices[won], a0 = s.from * TAU - Math.PI / 2 + p.rot, a1 = s.to * TAU - Math.PI / 2 + p.rot, col = RARITY[s.tier].color; add(c, () => { for (const [w, a] of [[0.05, 0.25], [0.018, 0.9]]) { c.strokeStyle = rgba(col, a * wonK * (0.8 + 0.2 * Math.sin(t * 5))); c.lineWidth = R * w; c.lineJoin = 'round'; c.beginPath(); c.arc(0, 0, R * 0.86, a0, a1); c.arc(0, 0, R * 0.34, a1, a0, true); c.closePath(); c.stroke(); } }); }
  // Light across the glass, and the hub.
  c.save(); c.beginPath(); c.arc(0, 0, R * 0.96, 0, TAU); c.clip(); const sheen = c.createLinearGradient(-R, -R, R * 0.2, R * 0.4); sheen.addColorStop(0, 'rgba(255,255,255,0.12)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)'); sheen.addColorStop(0.51, 'rgba(255,255,255,0)'); c.fillStyle = sheen; c.fillRect(-R, -R, R * 2, R * 2); c.restore();
  metal(R * 0.35, '#7f8d85', '#333d38', '#1a211e'); metal(R * 0.325, '#1a221e', '#0d1210', '#0a0e0c');
  const hub = won !== null ? RARITY[slices[won].tier].color : '#baff86';
  c.strokeStyle = rgba(hub, 0.75); c.lineWidth = R * 0.006; c.beginPath(); c.arc(0, 0, R * 0.295, 0, TAU); c.stroke(); glow(c, 0, 0, R * 0.36, hub, 0.22 + 0.3 * (won !== null ? wonK : 0));
  if (won === null) { c.fillStyle = '#e9ffd8'; for (const d of [-0.42, 0.42]) { const r = R * 0.115; c.beginPath(); c.moveTo((d - 0.45) * r, r); c.lineTo((d + 0.12) * r, -r); c.lineTo((d + 0.42) * r, -r); c.lineTo((d - 0.15) * r, r); c.closePath(); c.fill(); } }
  // Pointer at the top.
  const tip = -R * 0.83, top = -R * 1.12, w = R * 0.062, pg = c.createLinearGradient(-w, 0, w, 0); pg.addColorStop(0, '#f4fff0'); pg.addColorStop(0.5, '#baff86'); pg.addColorStop(0.51, '#7dbd4c'); pg.addColorStop(1, '#4f7d2c');
  glow(c, 0, tip - R * 0.06, R * 0.2, hub, 0.5); c.beginPath(); c.moveTo(0, tip); c.lineTo(w, tip - R * 0.14); c.lineTo(w * 0.72, top); c.lineTo(-w * 0.72, top); c.lineTo(-w, tip - R * 0.14); c.closePath(); c.fillStyle = pg; c.fill(); c.strokeStyle = '#0a0f0c'; c.lineWidth = R * 0.012; c.stroke();
  c.restore();
}

/** Turn of the dial that puts the place `at` (0–1) under the pointer, after `turns` whole turns. */
export const restAt = (at: number, turns: number) => turns * TAU - at * TAU;
/** How far the spin has come after `k` (0–1) of its time: quick away, long and slow to the end. */
export const ease = (k: number) => 1 - (1 - clamp(k)) ** 3.6;

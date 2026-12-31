import { RARITY, RARITY_ORDER, type Rarity } from '../../core/loot/loot';
import { add, clamp, glow, mix, rgba, rnd, TAU } from '../finish/engine';
import { hinged, place, render, type V3 } from './chest3d';
import { BODY, chestModel, DEPTH, HALF } from './chestModels';

/**
 * Drawing a chest on a canvas (0.3.44, redrawn 0.3.65): the pixel picture of its model, and around it the smooth light it gives off.
 * Everything is a pure function of the pose, so a still picture, the idle sway and the opening are the same drawing.
 */
const GLOW: Record<Rarity, string> = { common: '#e6f2ea', uncommon: '#5aa9ff', rare: '#b57bff', epic: '#ff9a3d', legendary: '#ffd45c' };
export const chestGlow = (r: Rarity) => GLOW[r];

export type ChestPose = {
  /** 0 closed, 1 fully open. */
  open?: number;
  /** Turn to the side, in radians. */
  yaw?: number;
  /** 0–1: light pressing out through the seam. */
  charge?: number;
  /** Seconds, for lights that move. Left out = still. */
  t?: number;
  /** Colour of the light inside (the rarity of what is in it). */
  light?: string;
  /** Screen pixels to a cell. Give the same one while a chest changes size, so its pixels do not. */
  cell?: number;
  /** Not owned: drawn as a dark shape. */
  empty?: boolean;
};

const rgb = (h: string): V3 => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** Pictures already drawn. A swaying chest needs a new one about twelve times a second, a still one never again. */
const kept = new Map<string, { img: HTMLCanvasElement; ox: number; oy: number }>();
function picture(rarity: Rarity, N: number, yaw: number, open: number, beat: number, light: string) {
  const key = [rarity, N, yaw.toFixed(3), open.toFixed(3), beat.toFixed(2), light].join('|'), hit = kept.get(key);
  if (hit) { kept.delete(key); kept.set(key, hit); return hit; }
  const s = render(chestModel(rarity), N, { yaw, open, beat, light: rgb(light), glow: rgb(GLOW[rarity]) }), img = document.createElement('canvas');
  img.width = s.w; img.height = s.h; const g = img.getContext('2d')!, d = g.createImageData(s.w, s.h); d.data.set(s.data); g.putImageData(d, 0, 0);
  const made = { img, ox: s.ox, oy: s.oy }; kept.set(key, made);
  if (kept.size > 48) kept.delete(kept.keys().next().value!);
  return made;
}
const step = (v: number, by: number) => Math.round(v / by) * by;
/** Below this size a chest is drawn larger and shrunk smoothly; above it, its cells show. */
const SMALL = 150;
/** Screen pixels to a cell for a chest of this size. */
export const cellOf = (S: number) => (S < SMALL ? S / SMALL : Math.max(2, Math.round(S / 150)));

export function drawChest(c: CanvasRenderingContext2D, x: number, y: number, S: number, rarity: Rarity, pose: ChestPose = {}) {
  if (!(S > 0)) return; // not laid out yet: there is nothing to draw on
  const tier = RARITY_ORDER.indexOf(rarity), own = GLOW[rarity], yaw = step(pose.yaw ?? -0.36, 0.014), open = clamp(pose.open ?? 0), charge = pose.charge ?? 0, t = pose.t ?? 1.2, light = pose.light ?? own, beat = pose.t === undefined ? 0.85 : 0.72 + 0.28 * Math.sin(t * 2.2);
  const cell = pose.cell ?? cellOf(S), m = chestModel(rarity), p = picture(rarity, Math.max(8, Math.round(S / cell)), yaw, step(open, 0.004), step(beat, 0.14), light);
  const at = (v: V3, lid = false): [number, number] => { const [a, b] = place(lid ? hinged(v, m.hinge, open) : v, yaw); return [x + a * S, y + b * S]; };
  c.save();
  // Shadow and the light the chest throws on the floor.
  const [fx, fy] = at([0, 0, 0]);
  c.save(); c.translate(fx, fy + S * 0.05); c.scale(1, 0.3); const sg = c.createRadialGradient(0, 0, S * 0.1, 0, 0, S * 0.82); sg.addColorStop(0, 'rgba(0,0,0,0.8)'); sg.addColorStop(0.62, 'rgba(0,0,0,0.46)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sg; c.beginPath(); c.arc(0, 0, S * 0.84, 0, TAU); c.fill(); c.restore();
  if (!pose.empty) glow(c, fx, fy + S * 0.02, S * (0.76 + tier * 0.07), own, 0.12 + tier * 0.05 + charge * 0.3, 0.32);
  c.imageSmoothingEnabled = cell < 1.5; c.imageSmoothingQuality = 'high';
  c.drawImage(p.img, x - p.ox * cell, y - p.oy * cell, p.img.width * cell, p.img.height * cell);
  if (!pose.empty) for (const l of m.lights) if (!l.lid || open < 0.4) glow(c, ...at(l.at, l.lid), S * l.r, own, Math.min(1, l.a * (beat + charge)));

  // Light out of the seam and, once open, out of the chest.
  const seam = Math.max(charge, tier >= 3 && open === 0 && !pose.empty ? 0.22 * beat : 0), sy = Math.sin(yaw);
  if (seam > 0.01 && open < 0.2) for (const [a, b] of [[[-HALF, BODY, -DEPTH - 0.02], [HALF, BODY, -DEPTH - 0.02]], [[HALF, BODY, -DEPTH - 0.02], [HALF, BODY, DEPTH]], [[-HALF, BODY, DEPTH], [-HALF, BODY, -DEPTH - 0.02]]] as Array<[V3, V3]>) {
    if (a[0] === b[0] && a[0] * sy < 0.12) continue; // that side faces away
    add(c, () => { c.lineCap = 'round'; for (const [w2, al] of [[0.05, 0.2], [0.022, 0.45], [0.008, 1]]) { c.strokeStyle = rgba(w2 < 0.01 ? '#ffffff' : light, al * seam); c.lineWidth = S * w2 * (0.7 + seam * 0.6); c.beginPath(); c.moveTo(...at(a)); c.lineTo(...at(b)); c.stroke(); } });
  }
  if (open > 0.05) {
    const l = at([-HALF * 0.9, BODY, 0]), r = at([HALF * 0.9, BODY, 0]), high = S * 1.5 * open, [mx, my] = at([0, BODY - 0.06, 0]);
    glow(c, mx, my, S * 0.6, light, 0.7 * open, 0.4); glow(c, mx, my, S * 0.34, '#ffffff', 0.75 * open, 0.35);
    add(c, () => { const g = c.createLinearGradient(0, l[1], 0, l[1] - high); g.addColorStop(0, rgba(light, 0.4 * open)); g.addColorStop(1, rgba(light, 0)); c.fillStyle = g; c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(r[0], r[1]); c.lineTo(r[0] + S * 0.36 * open, r[1] - high); c.lineTo(l[0] - S * 0.36 * open, l[1] - high); c.fill(); });
    for (let i = 0; i < 26; i++) { const q = (rnd(i, 3) + t * (0.25 + rnd(i, 4) * 0.3)) % 1; glow(c, mix(l[0], r[0], rnd(i, 5)) + (rnd(i, 6) - 0.5) * S * 0.5 * q, l[1] - q * high * 0.9, S * (0.012 + rnd(i, 7) * 0.03), i % 3 ? light : '#ffffff', Math.sin(q * Math.PI) * open); }
  }
  if (pose.empty) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(12,18,15,0.72)'; c.fillRect(x - S * 1.2, y - S * 1.4, S * 2.4, S * 2.6); }
  c.restore();
}
export const chestName = (r: Rarity) => `${RARITY[r].label} chest`;

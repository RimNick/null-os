import { RARITY, type Rarity } from '../../core/loot/loot';
import { add, clamp, glow, mix, rgba, rnd, TAU } from '../finish/engine';

/**
 * The five chests (0.3.44): one small 3D vault crate, drawn on a canvas from flat faces. The lid turns on a real hinge.
 * The further up the rarity, the more metalwork it carries. Everything is a pure function of the pose, so a still picture,
 * the idle sway and the opening are the same drawing.
 */
type P3 = [number, number, number];
type P2 = [number, number];
type Skin = { base: string; lid: string; trim: string; dark: string; lock: string; glow: string };
const SKIN: Record<Rarity, Skin> = {
  common: { base: '#525e58', lid: '#5f6c65', trim: '#93a199', dark: '#1c2320', lock: '#c5d0ca', glow: '#e6f2ea' },
  uncommon: { base: '#27486a', lid: '#2f5780', trim: '#9cc0de', dark: '#0d1a28', lock: '#bcd9f0', glow: '#5aa9ff' },
  rare: { base: '#3a2468', lid: '#4a2f82', trim: '#d5cdea', dark: '#150b28', lock: '#e6defa', glow: '#b57bff' },
  epic: { base: '#3d1c10', lid: '#532616', trim: '#e9a862', dark: '#190a05', lock: '#ffce94', glow: '#ff9a3d' },
  legendary: { base: '#17130b', lid: '#211b0f', trim: '#f2d07c', dark: '#0a0804', lock: '#ffe9ae', glow: '#ffd45c' },
};
export const chestGlow = (r: Rarity) => SKIN[r].glow;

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
  /** Not owned: drawn as a dark shape. */
  empty?: boolean;
};

/** "#rrggbb" made lighter (k > 0) or darker (k < 0). */
const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const PITCH = 0.4, DIST = 4.2, HALF = 0.5, DEPTH = 0.33, BODY = 0.44;
/** Lid outline seen from the side: [z, height above the body]. */
const LID: Array<[number, number]> = [[-DEPTH - 0.02, 0], [-DEPTH - 0.02, 0.1], [-DEPTH + 0.1, 0.23], [DEPTH - 0.1, 0.23], [DEPTH + 0.02, 0.1], [DEPTH + 0.02, 0]];

export function drawChest(c: CanvasRenderingContext2D, x: number, y: number, S: number, rarity: Rarity, pose: ChestPose = {}) {
  const k = SKIN[rarity], tier = ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(rarity), yaw = pose.yaw ?? -0.42, open = clamp(pose.open ?? 0), charge = pose.charge ?? 0, t = pose.t ?? 1.2, light = pose.light ?? k.glow, still = pose.t === undefined;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH), swing = open * 1.95, ch = Math.cos(swing), sh = Math.sin(swing);
  const proj = ([px, py, pz]: P3): P2 => { const x1 = px * cy + pz * sy, z1 = -px * sy + pz * cy, y1 = py - 0.3, y2 = y1 * cp + z1 * sp, z2 = -y1 * sp + z1 * cp, d = DIST / (DIST + z2); return [x + x1 * S * d, y - y2 * S * d]; };
  /** A point on the lid, turned about the hinge at the top of the back wall. */
  const lid = ([px, py, pz]: P3): P3 => { const dy = py, dz = pz - DEPTH; return [px, BODY + dy * ch - dz * sh, DEPTH + dy * sh + dz * ch]; };
  const area = (p: P2[]) => p.reduce((a, [ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; return a + ax * by - bx * ay; }, 0);
  const path = (p: P2[]) => { c.beginPath(); p.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.closePath(); };
  /** A flat face given by three corners; `on` draws details in its own 0–1 space. Hidden when it looks away. */
  const face = (o: P3, u: P3, v: P3, map: (p: P3) => P3, color: string, lum: number, on?: (at: (a: number, b: number) => P2, paint: (pts: P2[], fill: string, edge?: string) => void) => void) => {
    const at = (a: number, b: number) => proj(map([o[0] + (u[0] - o[0]) * a + (v[0] - o[0]) * b, o[1] + (u[1] - o[1]) * a + (v[1] - o[1]) * b, o[2] + (u[2] - o[2]) * a + (v[2] - o[2]) * b]));
    const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
    if (area(q) >= 0) return;
    const [bx, by] = at(0.5, 0), [tx, ty] = at(0.5, 1), g = c.createLinearGradient(tx, ty, bx, by);
    g.addColorStop(0, shade(color, lum + 0.13)); g.addColorStop(0.45, shade(color, lum)); g.addColorStop(1, shade(color, lum - 0.3));
    path(q); c.fillStyle = g; c.fill(); c.strokeStyle = shade(k.dark, 0); c.lineWidth = Math.max(0.6, S * 0.006); c.lineJoin = 'round'; c.stroke();
    on?.(at, (pts, fill, edge) => { path(pts.map(([a, b]) => at(a, b))); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = Math.max(0.5, S * 0.004); c.stroke(); } });
  };
  type Paint = (pts: P2[], fill: string, edge?: string) => void;
  const rect = (a: number, b: number, w: number, h: number): P2[] => [[a, b], [a + w, b], [a + w, b + h], [a, b + h]];
  const same = (p: P3) => p;
  const trim = (l: number) => shade(k.trim, l), edge = rgba('#000000', 0.55);
  const bolt = (at: (a: number, b: number) => P2, a: number, b: number, r = 0.011) => { if (S < 70) return; const [px, py] = at(a, b); c.fillStyle = trim(-0.55); c.beginPath(); c.arc(px, py + S * 0.002, S * r * 1.25, 0, TAU); c.fill(); c.fillStyle = trim(0.25); c.beginPath(); c.arc(px, py, S * r, 0, TAU); c.fill(); c.fillStyle = rgba('#ffffff', 0.55); c.beginPath(); c.arc(px - S * r * 0.3, py - S * r * 0.35, S * r * 0.35, 0, TAU); c.fill(); };
  const strip = (paint: Paint, a: number, b: number, w: number, h: number, l = 0) => { paint(rect(a, b, w, h), trim(l), edge); paint(rect(a, b + h * 0.8, w, h * 0.2), rgba('#ffffff', 0.28)); };
  /** Metal along the rim of a face; heavier the rarer the chest. */
  const rim = (paint: Paint, w: number, h: number, l: number) => { strip(paint, 0, 0, 1, h, l - 0.12); strip(paint, 0, 1 - h, 1, h, l); paint(rect(0, 0, w, 1), trim(l - 0.04), edge); paint(rect(1 - w, 0, w, 1), trim(l - 0.04), edge); };
  const beat = still ? 0.8 : 0.72 + 0.28 * Math.sin(t * 2.2);
  const lamp = (at: (a: number, b: number) => P2, pts: P2[], a = 1) => { const q = pts.map(([u, v]) => at(u, v)); path(q); c.fillStyle = rgba(k.glow, 0.55 + 0.45 * beat); c.fill(); const mx = q.reduce((s, p) => s + p[0], 0) / q.length, my = q.reduce((s, p) => s + p[1], 0) / q.length; glow(c, mx, my, S * 0.13, k.glow, 0.5 * a * beat); };

  c.save();
  // Shadow and the light the chest throws on the floor.
  const [fx, fy] = proj([0, 0, 0]);
  c.save(); c.translate(fx, fy + S * 0.05); c.scale(1, 0.3); const sg = c.createRadialGradient(0, 0, S * 0.1, 0, 0, S * 0.78); sg.addColorStop(0, 'rgba(0,0,0,0.75)'); sg.addColorStop(0.62, 'rgba(0,0,0,0.42)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sg; c.beginPath(); c.arc(0, 0, S * 0.8, 0, TAU); c.fill(); c.restore();
  if (!pose.empty) glow(c, fx, fy + S * 0.02, S * (0.72 + tier * 0.07), k.glow, 0.1 + tier * 0.05 + charge * 0.3, 0.32);

  const body = () => {
    const front = -DEPTH, side = (o: P3, u: P3, l: number) => face(o, u, [o[0], BODY, o[2]], same, k.base, l, (at, paint) => {
      if (tier >= 2) paint([[0.5, 0.2], [0.72, 0.5], [0.5, 0.8], [0.28, 0.5]], shade(k.base, l + 0.16), edge);
      rim(paint, 0.09, 0.13, l); strip(paint, 0.3, 0.52, 0.4, 0.1, l + 0.05); paint(rect(0.33, 0.36, 0.05, 0.18), trim(l), edge); paint(rect(0.62, 0.36, 0.05, 0.18), trim(l), edge); // the handle
      for (const [a, b] of [[0.045, 0.065], [0.955, 0.065], [0.045, 0.935], [0.955, 0.935]]) bolt(at, a, b);
    });
    side([HALF, 0, front], [HALF, 0, DEPTH], -0.34); side([-HALF, 0, DEPTH], [-HALF, 0, front], -0.18);
    face([-HALF, 0, front], [HALF, 0, front], [-HALF, BODY, front], same, k.base, 0, (at, paint) => {
      if (tier === 0) for (const b of [0.36, 0.64]) paint(rect(0.05, b, 0.9, 0.025), rgba('#000000', 0.34));
      if (tier === 1) { paint(rect(0.09, 0.4, 0.82, 0.2), rgba('#000000', 0.35)); lamp(at, rect(0.11, 0.46, 0.2, 0.08)); lamp(at, rect(0.69, 0.46, 0.2, 0.08)); }
      if (tier === 2) for (const a of [0.2, 0.8]) { paint([[a, 0.18], [a + 0.12, 0.5], [a, 0.82], [a - 0.12, 0.5]], shade(k.base, 0.22), trim(-0.1)); paint([[a, 0.18], [a + 0.12, 0.5], [a, 0.5]], rgba('#ffffff', 0.14)); lamp(at, [[a, 0.38], [a + 0.045, 0.5], [a, 0.62], [a - 0.045, 0.5]], 0.8); }
      if (tier === 3) for (const a of [0.1, 0.65]) { paint(rect(a, 0.2, 0.25, 0.6), rgba('#000000', 0.5), trim(-0.3)); for (let i = 0; i < 4; i++) { const f = still ? 0.85 : 0.55 + 0.45 * Math.sin(t * 2.6 - i * 0.9 + a * 4), b = 0.26 + i * 0.135; paint([[a + 0.02, b], [a + 0.23, b + 0.03], [a + 0.23, b + 0.09], [a + 0.02, b + 0.06]], rgba(k.glow, 0.35 + 0.65 * f)); } const [gx, gy] = at(a + 0.125, 0.5); glow(c, gx, gy, S * 0.2, k.glow, 0.4); }
      if (tier === 4) { const [ox, oy] = at(0.5, 0.55); c.strokeStyle = rgba(k.trim, 0.55); c.lineWidth = Math.max(0.5, S * 0.0045); c.beginPath(); for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU, s = Math.min(1, 0.45 / Math.max(0.001, Math.abs(Math.cos(a))), 0.36 / Math.max(0.001, Math.abs(Math.sin(a)))); const [ex, ey] = at(clamp(0.5 + Math.cos(a) * s, 0.05, 0.95), clamp(0.55 + Math.sin(a) * s * 1.1, 0.09, 0.91)); c.moveTo(ox, oy); c.lineTo(ex, ey); } c.stroke(); for (const a of [0.17, 0.83]) { paint([[a, 0.24], [a + 0.075, 0.5], [a, 0.76], [a - 0.075, 0.5]], '#7a5a1e', trim(0.1)); lamp(at, [[a, 0.33], [a + 0.05, 0.5], [a, 0.67], [a - 0.05, 0.5]], 1.3); paint([[a, 0.33], [a + 0.05, 0.5], [a, 0.5], [a - 0.05, 0.5]], rgba('#ffffff', 0.4)); } }
      rim(paint, 0.045 + tier * 0.004, 0.11, 0);
      if (tier < 2) for (const a of [0.24, 0.7]) strip(paint, a, 0, 0.06, 1, -0.05);
      // Corner guards.
      if (tier >= 2) for (const [a, b, da, db] of [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]]) paint([[a, b], [a + da * 0.15, b], [a + da * 0.1, b + db * 0.12], [a + da * 0.055, b + db * 0.24], [a + da * 0.055, b + db * 0.38], [a, b + db * 0.38]], trim(0.08), edge);
      for (const [a, b] of [[0.025, 0.055], [0.975, 0.055], [0.025, 0.945], [0.975, 0.945], ...(tier < 2 ? [[0.27, 0.055], [0.73, 0.055], [0.27, 0.945], [0.73, 0.945]] : [])]) bolt(at, a, b);
      // The lock: a six-sided plate with the mark in it.
      const L = (g: number): P2[] => [[0.5 - 0.1 * g, 0.62], [0.5 - 0.075 * g, 0.62 + 0.34 * g], [0.5 + 0.075 * g, 0.62 + 0.34 * g], [0.5 + 0.1 * g, 0.62], [0.5 + 0.06 * g, 0.62 - 0.36 * g], [0.5 - 0.06 * g, 0.62 - 0.36 * g]];
      paint(L(1.12), shade(k.lock, -0.5), edge); paint(L(1), k.lock, edge); paint(L(0.78), k.dark, shade(k.lock, -0.45));
      for (const d of [-0.019, 0.019]) lamp(at, [[0.5 + d - 0.021, 0.47], [0.5 + d - 0.005, 0.47], [0.5 + d + 0.021, 0.75], [0.5 + d + 0.005, 0.75]], 0.9 + charge);
    });
  };
  const inside = () => {
    if (open <= 0.001) return;
    face([-HALF, BODY, -DEPTH], [HALF, BODY, -DEPTH], [-HALF, BODY, DEPTH], same, k.trim, -0.15, (at, paint) => {
      paint(rect(0.05, 0.08, 0.9, 0.84), k.dark);
      const [mx, my] = at(0.5, 0.5); c.save(); path([at(0.05, 0.08), at(0.95, 0.08), at(0.95, 0.92), at(0.05, 0.92)]); c.clip(); c.fillStyle = rgba(light, 0.55 * open + 0.3); c.fillRect(x - S, y - S, S * 2, S * 2); glow(c, mx, my, S * 0.62, light, 1, 0.5); glow(c, mx, my, S * 0.36, '#ffffff', 0.95, 0.45); c.restore();
    });
  };
  const top = () => {
    const w = HALF + 0.02, P = (i: number, px: number): P3 => [px, LID[i][1], LID[i][0]];
    const panel = (i: number, l: number, on?: (at: (a: number, b: number) => P2, paint: Paint) => void) => face(P(i, -w), P(i, w), P(i + 1, -w), lid, k.lid, l, on);
    // Underside, seen once the lid is up.
    face([-w, 0, DEPTH + 0.02], [w, 0, DEPTH + 0.02], [-w, 0, -DEPTH - 0.02], lid, k.trim, -0.25, (at, paint) => {
      paint(rect(0.05, 0.08, 0.9, 0.84), k.dark, edge); const [mx, my] = at(0.5, 0.1); c.save(); path([at(0.05, 0.08), at(0.95, 0.08), at(0.95, 0.92), at(0.05, 0.92)]); c.clip(); glow(c, mx, my, S * 0.75, light, 0.85); c.restore();
      for (const d of [-0.035, 0.035]) paint([[0.5 + d - 0.045, 0.32], [0.5 + d - 0.012, 0.32], [0.5 + d + 0.045, 0.7], [0.5 + d + 0.012, 0.7]], rgba(light, 0.75));
    });
    const strap = (paint: Paint, l: number) => { if (tier < 2) for (const a of [0.24, 0.7]) strip(paint, a, 0, 0.06, 1, l); else paint(rect(0, 0, 0.055, 1), trim(l), edge), paint(rect(0.945, 0, 0.055, 1), trim(l), edge); };
    const caps = (px: number, order: number[], l: number) => { const q = order.map((i) => proj(lid(P(i, px)))); if (area(q) >= 0) return; path(q); c.fillStyle = shade(k.lid, l); c.fill(); c.strokeStyle = trim(l); c.lineWidth = Math.max(1, S * 0.02); c.lineJoin = 'round'; c.stroke(); };
    caps(w, [0, 5, 4, 3, 2, 1], -0.36); caps(-w, [5, 0, 1, 2, 3, 4], -0.2);
    panel(3, -0.5); panel(4, -0.55);
    panel(2, 0.2, (_at, paint) => {
      strap(paint, 0.12); strip(paint, 0, 0, 1, 0.09, 0.15); strip(paint, 0, 0.91, 1, 0.09, 0.05);
      if (tier >= 1) paint(rect(0.36, 0.26, 0.28, 0.48), shade(k.lid, 0.04), trim(-0.1));
      if (tier >= 2) for (const d of [-0.03, 0.03]) paint([[0.5 + d - 0.045, 0.32], [0.5 + d - 0.012, 0.32], [0.5 + d + 0.045, 0.68], [0.5 + d + 0.012, 0.68]], rgba(k.glow, 0.85));
    });
    panel(1, 0.06, (at, paint) => {
      strap(paint, 0.04); strip(paint, 0, 0, 1, 0.12, 0.05);
      if (tier === 2) for (let i = 0; i < 5; i++) paint([[0.14 + i * 0.15, 0.3], [0.24 + i * 0.15, 0.3], [0.26 + i * 0.15, 0.78], [0.16 + i * 0.15, 0.78]], shade(k.lid, 0.16), edge);
      if (tier === 3) for (const a of [0.12, 0.6]) lamp(at, [[a, 0.44], [a + 0.28, 0.44], [a + 0.27, 0.62], [a + 0.01, 0.62]], 1.1);
      if (tier === 4) for (let i = 0; i < 9; i++) { const a = 0.1 + i * 0.1; paint([[a, 0.24], [a + 0.035, 0.52], [a, 0.82], [a - 0.035, 0.52]], i === 4 ? k.glow : trim(-0.08), edge); }
    });
    panel(0, 0.02, (at, paint) => {
      strap(paint, 0); strip(paint, 0, 0, 1, 0.24, 0.02); strip(paint, 0, 0.8, 1, 0.2, 0.08);
      for (const a of [0.028, 0.972]) bolt(at, a, 0.5); paint([[0.42, 0], [0.58, 0], [0.56, 0.95], [0.44, 0.95]], k.lock, edge); paint([[0.45, 0.2], [0.55, 0.2], [0.54, 0.75], [0.46, 0.75]], shade(k.lock, -0.35));
    });
    if (tier === 4) {
      // A small crest on the highest edge.
      const s = (a: number, b: number): P2 => proj(lid([a, 0.23 + b, -DEPTH + 0.1])); if (open < 0.55) { path([s(-0.13, 0), s(-0.15, 0.09), s(-0.075, 0.05), s(0, 0.14), s(0.075, 0.05), s(0.15, 0.09), s(0.13, 0)]); const g = c.createLinearGradient(...s(0, 0.14), ...s(0, 0)); g.addColorStop(0, '#fff3c8'); g.addColorStop(1, '#b0822f'); c.fillStyle = g; c.fill(); c.strokeStyle = '#3a290c'; c.lineWidth = Math.max(0.6, S * 0.005); c.stroke(); const [gx, gy] = s(0, 0.05); glow(c, gx, gy, S * 0.1, '#ffffff', 0.7 * beat); }
    }
  };
  if (swing > 1.25) { top(); inside(); body(); } else { inside(); body(); top(); }

  // Light out of the seam and, once open, out of the chest.
  const seam = Math.max(charge, tier >= 3 && open === 0 ? 0.25 * beat : 0);
  if (seam > 0.01 && open < 0.2) for (const [a, b] of [[[-HALF, BODY, -DEPTH - 0.02], [HALF, BODY, -DEPTH - 0.02]], [[HALF, BODY, -DEPTH - 0.02], [HALF, BODY, DEPTH]], [[-HALF, BODY, DEPTH], [-HALF, BODY, -DEPTH - 0.02]]] as Array<[P3, P3]>) {
    const p = proj(a), q = proj(b); if (a[0] === b[0] && a[0] * sy < 0.12) continue; // that side faces away
    add(c, () => { c.lineCap = 'round'; for (const [w2, al] of [[0.05, 0.2], [0.022, 0.45], [0.008, 1]]) { c.strokeStyle = rgba(w2 < 0.01 ? '#ffffff' : light, al * seam); c.lineWidth = S * w2 * (0.7 + seam * 0.6); c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.stroke(); } });
  }
  if (open > 0.05) {
    const l = proj([-HALF * 0.9, BODY, 0]), r = proj([HALF * 0.9, BODY, 0]), up = S * 1.5 * open;
    add(c, () => { const g = c.createLinearGradient(0, l[1], 0, l[1] - up); g.addColorStop(0, rgba(light, 0.55 * open)); g.addColorStop(1, rgba(light, 0)); c.fillStyle = g; c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(r[0], r[1]); c.lineTo(r[0] + S * 0.36 * open, r[1] - up); c.lineTo(l[0] - S * 0.36 * open, l[1] - up); c.fill(); });
    for (let i = 0; i < 26; i++) { const p = (rnd(i, 3) + t * (0.25 + rnd(i, 4) * 0.3)) % 1; glow(c, mix(l[0], r[0], rnd(i, 5)) + (rnd(i, 6) - 0.5) * S * 0.5 * p, l[1] - p * up * 0.9, S * (0.012 + rnd(i, 7) * 0.03), i % 3 ? light : '#ffffff', Math.sin(p * Math.PI) * open); }
  }
  if (pose.empty) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(12,18,15,0.72)'; c.fillRect(x - S * 1.2, y - S * 1.4, S * 2.4, S * 2.6); }
  c.restore();
}
export const chestName = (r: Rarity) => `${RARITY[r].label} chest`;

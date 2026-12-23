import type { SeasonBannerId } from '../../core/season/items';
import { add, glow, rgba, rnd, TAU } from '../finish/engine';
import type { Sheet } from '../loot/banners';

/**
 * Art for the banners only the Seasonal Bank gives (milestones and season-end places). Same rules as the chest banners:
 * a 200 × 420 sheet drawn as a pure function of time, original vector work, no image files.
 */
type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
const W = 200, H = 420, GOLD = '#edca77', GREEN = '#baff86';

const lin = (c: Ctx, x0: number, y0: number, x1: number, y1: number, ...cols: string[]) => { const g = c.createLinearGradient(x0, y0, x1, y1); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); return g; };
const wash = (c: Ctx, ...cols: string[]) => { c.fillStyle = lin(c, 0, 0, 0, H, ...cols); c.fillRect(0, 0, W, H); };
const poly = (c: Ctx, pts: Pt[], fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const line = (c: Ctx, pts: Pt[], stroke: string | CanvasGradient, width: number) => { c.strokeStyle = stroke; c.lineWidth = width; c.lineJoin = 'round'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
const disc = (c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const ring = (c: Ctx, x: number, y: number, r: number, stroke: string | CanvasGradient, width: number) => { c.strokeStyle = stroke; c.lineWidth = width; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); };
/** Brushed metal seen from one side: light, dark, light. */
const metal = (c: Ctx, x0: number, y0: number, x1: number, y1: number, tone: 'gold' | 'silver' | 'bronze' | 'steel') => lin(c, x0, y0, x1, y1, ...{
  gold: ['#fff0bd', '#e2b95c', '#8f6a24', '#e9c672', '#6f4f17'], silver: ['#ffffff', '#c3cdc8', '#6f7a75', '#dbe3df', '#535d58'],
  bronze: ['#ffdcbf', '#cd9166', '#74472a', '#d8a079', '#54311b'], steel: ['#5d6b64', '#323c37', '#1b221f', '#3a4640', '#121715'],
}[tone]);
/** One slow band of light crossing the sheet every `every` seconds, only over what is already drawn in `clip`. */
function sweep(c: Ctx, t: number, every: number, clip: (c: Ctx) => void, strength = 0.5, color = '#fff6d8') {
  const k = ((t / every) % 1) * 2.4 - 0.7, x = k * W;
  if (k < -0.6 || k > 1.6) return;
  c.save(); clip(c); c.clip(); c.globalCompositeOperation = 'lighter';
  const g = c.createLinearGradient(x - 46, 0, x + 46, 34); g.addColorStop(0, rgba(color, 0)); g.addColorStop(0.5, rgba(color, strength)); g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
}
/** Dust in a beam: drifts up and never jumps, because each mote fades out before it starts again. */
function dust(c: Ctx, t: number, n: number, salt: number, color: string, y0: number, y1: number) {
  add(c, () => { for (let i = 0; i < n; i++) { const k = (rnd(i, salt) + t * (0.018 + rnd(i, salt + 1) * 0.03)) % 1, a = Math.sin(k * Math.PI) * (0.35 + rnd(i, salt + 3) * 0.65);
    glow(c, rnd(i, salt + 2) * W + Math.sin(t * 0.4 + i) * 7, y1 + (y0 - y1) * k, 1.6 + rnd(i, salt + 4) * 2.8, color, a); } });
}
/** Half a laurel wreath, leaf by leaf, around (x, y). */
function laurel(c: Ctx, x: number, y: number, r: number, side: 1 | -1, tone: 'gold' | 'silver' | 'bronze') {
  const at = (a: number, rr: number): Pt => [x + Math.sin(a) * rr * side, y + Math.cos(a) * rr];
  line(c, Array.from({ length: 24 }, (_, i) => at(0.18 + i * 0.105, r)), metal(c, x - r, y - r, x + r, y + r, tone), 1.8);
  for (let i = 0; i < 13; i++) for (const out of [1, -1]) {
    const a = 0.32 + i * 0.185, [lx, ly] = at(a, r), len = r * (0.3 - i * 0.008), dir = Math.atan2(-Math.sin(a), Math.cos(a) * side) + out * side * 0.62;
    c.save(); c.translate(lx, ly); c.rotate(dir);
    c.fillStyle = metal(c, 0, -len * 0.24, len, len * 0.24, tone); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.45, -len * 0.34, len, 0); c.quadraticCurveTo(len * 0.45, len * 0.34, 0, 0); c.fill();
    c.strokeStyle = 'rgba(40,24,4,0.45)'; c.lineWidth = 0.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(len * 0.9, 0); c.stroke(); c.restore();
  }
}
const markPath = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); for (const d of [-0.5, 0.5]) { c.moveTo(x + (d - 0.5) * r, y + r); c.lineTo(x + (d + 0.12) * r, y - r); c.lineTo(x + (d + 0.5) * r, y - r); c.lineTo(x + (d - 0.12) * r, y + r); c.closePath(); } };
/** Light falling from above the sheet. */
function beam(c: Ctx, x: number, top: number, bottom: number, color: string, a: number) { add(c, () => poly(c, [[x - top, 0], [x + top, 0], [x + bottom, H], [x - bottom, H]], lin(c, 0, 0, 0, H, rgba(color, a), rgba(color, a * 0.35), rgba(color, 0)))); }

/** A gold bar end-on in perspective: front face, top face, right face. */
function bar(c: Ctx, x: number, y: number, w: number, h: number, k: number) {
  const d = w * 0.13, up = h * 0.34;
  poly(c, [[x + d, y - up], [x + w - d + d * 1.6, y - up], [x + w - d, y], [x + d, y]], lin(c, x, y - up, x + w, y, '#fff3c4', '#f0cd7c', '#c99a41'));
  poly(c, [[x + w - d, y], [x + w - d + d * 1.6, y - up], [x + w + d * 0.9, y + h - up], [x + w, y + h]], lin(c, x + w - d, y, x + w, y + h, '#8a6120', '#4c330d'));
  poly(c, [[x + d, y], [x + w - d, y], [x + w, y + h], [x, y + h]], lin(c, x, y, x + w * 0.7, y + h, '#f7d98d', '#d3a349', '#a1762c'));
  line(c, [[x + d, y], [x + w - d, y]], 'rgba(255,250,225,0.95)', 0.9);
  c.strokeStyle = 'rgba(96,64,14,0.5)'; c.lineWidth = 0.8; c.strokeRect(x + w * 0.24, y + h * 0.26, w * 0.52, h * 0.48);
  c.fillStyle = 'rgba(96,64,14,0.6)'; markPath(c, x + w * 0.5, y + h * 0.5, h * 0.15); c.fill();
  c.fillStyle = `rgba(20,10,0,${0.34 * (1 - k)})`; c.fillRect(x - 1, y - up, w + d + 2, h + up);
}

export const SEASON_BANNER_ART: Record<SeasonBannerId, (s: Sheet) => void> = {
  // ---------------------------------------------------------------- milestones
  deposit: ({ c }) => {
    wash(c, '#1b211d', '#0f1412', '#070a08');
    const cw = 40, ch = 27;
    for (let r = 0; r < 16; r++) for (let k = 0; k < 5; k++) {
      const x = k * cw, y = r * ch - 4, i = r * 5 + k, mine = i === 27, open = rnd(i, 7);
      c.fillStyle = '#050706'; c.fillRect(x, y, cw, ch);
      c.fillStyle = mine ? metal(c, x, y, x + cw, y + ch, 'gold') : lin(c, x, y, x + cw * 0.8, y + ch, `rgb(${148 - open * 34},${124 - open * 30},${78 - open * 18})`, `rgb(${98 - open * 22},${80 - open * 20},${46 - open * 12})`, '#3b2f1a'); c.fillRect(x + 1.4, y + 1.4, cw - 2.8, ch - 2.8);
      c.strokeStyle = mine ? '#fff6d2' : 'rgba(255,232,178,0.3)'; c.lineWidth = 0.7; c.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
      c.strokeStyle = 'rgba(20,12,2,0.5)'; c.strokeRect(x + 4.6, y + 4.6, cw - 9.2, ch - 9.2);
      c.fillStyle = 'rgba(18,11,2,0.55)'; c.fillRect(x + cw / 2 - 7, y + 7, 14, 5); c.fillStyle = 'rgba(255,238,196,0.55)'; for (let d = 0; d < 3; d++) c.fillRect(x + cw / 2 - 4.6 + d * 3.6, y + 8.4, 2, 2.2);
      for (const kx of [-7, 7]) { disc(c, x + cw / 2 + kx, y + 18, 2.7, mine ? '#8a6420' : '#d9c18b'); c.fillStyle = '#120b02'; c.fillRect(x + cw / 2 + kx - 0.5, y + 16.6, 1, 2.8); }
    }
    glow(c, 100, 142, 62, '#ffe9a8', 0.75);
    c.fillStyle = lin(c, 0, 0, W, 0, 'rgba(0,0,0,0.72)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.72)'); c.fillRect(0, 0, W, H);
    c.fillStyle = lin(c, 0, 0, 0, H, 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.65)'); c.fillRect(0, 0, W, H);
  },
  bullion: ({ c, t, keep }) => {
    const bw = 58, bh = 25, rows = 12;
    const place = (f: (x: number, y: number, k: number) => void) => { for (let r = 0; r < rows; r++) { const y = 118 + r * bh, n = Math.min(5, 1 + Math.floor(r * 0.62) + 1); for (let i = 0; i < n; i++) f(100 - (n * bw) / 2 + i * bw, y, Math.min(1, 0.45 + r * 0.03 + (1 - Math.abs(i - (n - 1) / 2) / 2.6) * 0.4)); } };
    keep('pile', (x) => {
      wash(x, '#2b1d0b', '#1c1207', '#0a0602'); glow(x, 100, 120, 170, '#ffc75e', 0.5);
      for (let i = 0; i < 7; i++) { x.fillStyle = `rgba(255,214,134,${0.035 + (i % 2) * 0.025})`; x.fillRect(i * 30 - 4, 0, 13, H); }
      place((a, b, k) => bar(x, a, b, bw - 2, bh - 1, k));
      x.fillStyle = lin(x, 0, 230, 0, H, 'rgba(12,6,0,0)', 'rgba(12,6,0,0.72)'); x.fillRect(0, 230, W, 190);
    });
    sweep(c, t, 6.5, (x) => { x.beginPath(); place((a, b) => x.rect(a, b - 8, bw, bh + 8)); }, 0.62);
    add(c, () => { for (let i = 0; i < 9; i++) { const a = Math.max(0, Math.sin(t * (0.7 + rnd(i, 3) * 0.6) + i * 2.4)) ** 10; if (a > 0.02) { const x = 40 + rnd(i, 4) * 120, y = 116 + Math.floor(rnd(i, 5) * 8) * bh, r = 11 * a; glow(c, x, y, r, '#fff6d6', a); c.fillStyle = rgba('#ffffff', a); c.fillRect(x - r, y - 0.4, r * 2, 0.8); c.fillRect(x - 0.4, y - r, 0.8, r * 2); } } });
    dust(c, t, 22, 30, '#ffd98a', 10, 300);
  },
  reserve: ({ c, t, keep }) => {
    const X = 100, Y = 158;
    keep('room', (x) => {
      wash(x, '#101714', '#0b100e', '#050706');
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const a = j * 44 - 10 + (i % 2) * 22, b = i * 50 - 14; x.fillStyle = lin(x, a, b, a + 44, b + 50, '#27312c', '#171e1b', '#0d1210'); x.fillRect(a + 0.8, b + 0.8, 42.4, 48.4); for (const [p, q] of [[5, 5], [39, 5], [5, 45], [39, 45]]) disc(x, a + p, b + q, 1.3, '#4c5a53'); }
      disc(x, X, Y, 95, '#050706'); ring(x, X, Y, 90, metal(x, 10, 70, 190, 250, 'steel'), 12); ring(x, X, Y, 95.5, 'rgba(255,255,255,0.16)', 0.8); ring(x, X, Y, 83.5, metal(x, 20, 80, 180, 240, 'gold'), 2.2);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; disc(x, X + Math.cos(a) * 90, Y + Math.sin(a) * 90, 3.1, metal(x, X + Math.cos(a) * 90 - 3, Y + Math.sin(a) * 90 - 3, X + Math.cos(a) * 90 + 3, Y + Math.sin(a) * 90 + 3, 'silver')); }
      x.save(); x.beginPath(); x.arc(X, Y, 82, 0, TAU); x.clip();
      const g = x.createRadialGradient(X, Y - 6, 4, X, Y, 84); g.addColorStop(0, '#fffdf0'); g.addColorStop(0.22, '#ffe9a4'); g.addColorStop(0.55, '#d99d3a'); g.addColorStop(1, '#4d2e08'); x.fillStyle = g; x.fillRect(0, 60, W, 200);
      // A corridor of shelves running to the light.
      for (let i = 9; i >= 1; i--) { const k = 0.8 ** (9 - i), s = 84 * k; for (const d of [-1, 1]) { poly(x, [[X + d * s, Y - s * 0.95], [X + d * s * 0.8, Y - s * 0.76], [X + d * s * 0.8, Y + s * 0.6], [X + d * s, Y + s * 0.75]], `rgba(${60 + (9 - i) * 18},${36 + (9 - i) * 14},6,0.62)`); for (let q = 0; q < 4; q++) line(x, [[X + d * s, Y - s * (0.6 - q * 0.36)], [X + d * s * 0.8, Y - s * (0.48 - q * 0.29)]], `rgba(255,232,160,${0.75 - i * 0.04})`, 1.4 * k + 0.4); } }
      poly(x, [[X - 84, Y + 64], [X - 12, Y + 9], [X + 12, Y + 9], [X + 84, Y + 64], [X + 84, Y + 90], [X - 84, Y + 90]], lin(x, 0, Y + 9, 0, Y + 84, '#fff0b8', '#b87c26', '#4a2b07')); x.restore();
      // The open door, edge on.
      for (let i = 0; i < 5; i++) { x.fillStyle = metal(x, 172 + i * 6, 60, 186 + i * 6, 250, i % 2 ? 'silver' : 'steel'); x.beginPath(); x.ellipse(196 + i * 5, Y, 22 - i * 2, 94 - i * 5, 0, 0, TAU); x.fill(); }
      for (let i = 0; i < 5; i++) { x.fillStyle = metal(x, 166, 0, 184, 0, 'gold'); x.fillRect(163, Y - 58 + i * 28, 16, 5.6); }
      add(x, () => poly(x, [[X - 72, Y + 50], [X + 72, Y + 50], [X + 128, H], [X - 128, H]], lin(x, 0, Y + 50, 0, H, 'rgba(255,214,120,0.5)', 'rgba(255,200,100,0.1)', 'rgba(255,200,100,0)')));
    });
    const b = 0.5 + 0.5 * Math.sin(t * 0.7);
    glow(c, X, Y - 4, 66 + b * 10, '#fff2c0', 0.55 + b * 0.25);
    add(c, () => { for (let i = 0; i < 9; i++) { const a = i * (TAU / 9) + t * 0.05, w = 0.05 + 0.04 * Math.sin(t * 0.5 + i * 1.7); c.save(); c.beginPath(); c.arc(X, Y, 83, 0, TAU); c.clip(); const g = c.createRadialGradient(X, Y, 6, X, Y, 90); g.addColorStop(0, 'rgba(255,244,200,0.42)'); g.addColorStop(1, 'rgba(255,230,160,0)'); poly(c, [[X, Y], [X + Math.cos(a - w) * 110, Y + Math.sin(a - w) * 110], [X + Math.cos(a + w) * 110, Y + Math.sin(a + w) * 110]], g); c.restore(); } });
    dust(c, t, 34, 60, '#ffe2a0', 90, 400);
  },
  // ---------------------------------------------------------------- season-end places
  s0_champion: ({ c, t, keep }) => {
    const X = 100, Y = 150;
    keep('back', (x) => {
      wash(x, '#3a2508', '#1d1204', '#0a0601');
      add(x, () => { for (let i = 0; i < 24; i++) { const a = -Math.PI / 2 + (i / 24) * TAU, w = i % 2 ? 0.045 : 0.085; const g = x.createRadialGradient(X, Y, 30, X, Y, 300); g.addColorStop(0, 'rgba(255,206,104,0.32)'); g.addColorStop(1, 'rgba(255,190,80,0)'); poly(x, [[X, Y], [X + Math.cos(a - w) * 330, Y + Math.sin(a - w) * 330], [X + Math.cos(a + w) * 330, Y + Math.sin(a + w) * 330]], g); } });
      glow(x, X, Y, 135, '#ffcf6b', 0.62);
    });
    add(c, () => { for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + t * 0.06, w = 0.05; const g = c.createRadialGradient(X, Y, 40, X, Y, 230); g.addColorStop(0, 'rgba(255,232,170,0.2)'); g.addColorStop(1, 'rgba(255,220,140,0)'); poly(c, [[X, Y], [X + Math.cos(a - w) * 250, Y + Math.sin(a - w) * 250], [X + Math.cos(a + w) * 250, Y + Math.sin(a + w) * 250]], g); } });
    const crown = (x: Ctx) => { x.beginPath(); x.moveTo(62, 76); x.lineTo(53, 34); x.lineTo(77, 53); x.lineTo(100, 18); x.lineTo(123, 53); x.lineTo(147, 34); x.lineTo(138, 76); x.closePath(); };
    keep('crest', (x) => {
      laurel(x, X, Y, 78, 1, 'gold'); laurel(x, X, Y, 78, -1, 'gold');
      crown(x); x.fillStyle = metal(x, 56, 22, 146, 80, 'gold'); x.fill(); x.strokeStyle = '#fff4c9'; x.lineWidth = 0.9; x.stroke();
      x.fillStyle = metal(x, 60, 76, 140, 88, 'gold'); x.fillRect(60, 76, 80, 10); x.fillStyle = 'rgba(60,34,2,0.5)'; x.fillRect(60, 84, 80, 1.4);
      for (const [px, py, r, col] of [[53, 32, 4, '#fff1bd'], [100, 15, 5.2, '#fff1bd'], [147, 32, 4, '#fff1bd'], [80, 81, 2.7, GREEN], [100, 81, 3.4, '#e0848e'], [120, 81, 2.7, GREEN]] as Array<[number, number, number, string]>) { disc(x, px, py, r, lin(x, px - r, py - r, px + r, py + r, '#ffffff', col, col)); }
      x.fillStyle = metal(x, 60, 104, 140, 196, 'gold'); markPath(x, X, Y, 32); x.fill(); x.strokeStyle = 'rgba(255,248,220,0.85)'; x.lineWidth = 0.8; x.stroke();
      // Pleats of a hanging banner below the crest.
      for (let i = 0; i < 10; i++) { x.fillStyle = lin(x, i * 20, 0, i * 20 + 20, 0, 'rgba(255,214,130,0.13)', 'rgba(0,0,0,0.3)'); x.fillRect(i * 20, 262, 20, 158); }
      for (const y of [256, 262]) line(x, [[0, y], [W, y]], metal(x, 0, 0, W, 0, 'gold'), y === 256 ? 2.4 : 0.8);
    });
    sweep(c, t, 5, (x) => { crown(x); markPathAdd(x, X, Y, 32); }, 0.85);
    // Gold leaf, falling.
    for (let i = 0; i < 26; i++) { const k = (rnd(i, 81) + t * (0.035 + rnd(i, 82) * 0.03)) % 1, x = rnd(i, 83) * W + Math.sin(t * 0.9 + i * 1.9) * 9, y = -10 + k * (H + 20), f = Math.sin(t * (1.6 + rnd(i, 84)) + i); c.save(); c.translate(x, y); c.rotate(t * 0.5 + i); c.fillStyle = rgba(f > 0.3 ? '#fff3c6' : GOLD, 0.85 * Math.sin(k * Math.PI) ** 0.5); c.fillRect(-2.2, -1.6 * Math.abs(f) - 0.2, 4.4, 3.2 * Math.abs(f) + 0.4); c.restore(); }
  },
  s0_podium: ({ c, t, keep }) => {
    keep('hall', (x) => {
      wash(x, '#1f2624', '#121716', '#070909');
      for (let i = 0; i < 6; i++) { const a = i * 40 - 8; x.fillStyle = lin(x, a, 0, a + 18, 0, '#0c100f', '#38433f', '#141918'); x.fillRect(a, 0, 18, 262); }
      x.fillStyle = lin(x, 0, 0, 0, 262, 'rgba(6,9,8,0.75)', 'rgba(6,9,8,0.1)', 'rgba(6,9,8,0.6)'); x.fillRect(0, 0, W, 262);
      laurel(x, 100, 128, 64, 1, 'silver'); laurel(x, 100, 128, 64, -1, 'silver');
      x.fillStyle = metal(x, 70, 100, 130, 156, 'silver'); markPath(x, 100, 126, 25); x.fill();
      const step = (a: number, w: number, y: number, tone: 'gold' | 'silver' | 'bronze', n: string) => {
        poly(x, [[a + 5, y - 9], [a + w - 5, y - 9], [a + w, y], [a, y]], metal(x, a, y - 9, a + w, y, tone));
        x.fillStyle = lin(x, a, y, a + w, H, '#3c4642', '#1d2321', '#0c0f0e'); x.fillRect(a, y, w, H - y); x.fillStyle = metal(x, a, 0, a + w, 0, tone); x.fillRect(a, y, w, 3); x.fillRect(a, y + 8, w, 0.8);
        x.font = '700 34px "Segoe UI", Inter, sans-serif'; x.textAlign = 'center'; x.fillStyle = metal(x, a, y + 16, a + w, y + 54, tone); x.fillText(n, a + w / 2, y + 48);
      };
      step(4, 62, 292, 'silver', '2'); step(134, 62, 312, 'bronze', '3'); step(66, 68, 262, 'gold', '1');
    });
    for (const [x, col, p] of [[35, '#e6f0ea', 0], [100, '#ffdf94', 1.4], [165, '#f0b48a', 2.8]] as Array<[number, string, number]>) beam(c, x + Math.sin(t * 0.35 + p) * 7, 5, 30, col, 0.24 + 0.09 * Math.sin(t * 0.9 + p));
    sweep(c, t, 6, (x) => { x.beginPath(); x.rect(4, 283, 62, 14); x.rect(66, 253, 68, 14); x.rect(134, 303, 62, 14); markPathAdd(x, 100, 126, 25); }, 0.75, '#ffffff');
    dust(c, t, 26, 90, '#eef6f1', 20, 300);
  },
  s0_topten: ({ c }) => {
    wash(c, '#1b3a22', '#0f2214', '#060d08'); glow(c, 100, 140, 160, GREEN, 0.3);
    // Ten bars, the tallest in gold.
    for (let i = 0; i < 10; i++) { const x = 8 + i * 18.6, h = 46 + i ** 1.55 * 6.4, y = 400 - h; c.fillStyle = i === 9 ? metal(c, x, y, x + 15, 400, 'gold') : lin(c, x, y, x + 15, 400, rgba(GREEN, 0.6 + i * 0.03), rgba(GREEN, 0.1)); c.fillRect(x, y, 14.6, h + 20); c.fillStyle = i === 9 ? '#fff6d0' : 'rgba(236,255,220,0.85)'; c.fillRect(x, y, 14.6, 1.4); }
    c.fillStyle = lin(c, 0, 0, 0, 260, 'rgba(8,20,11,0.55)', 'rgba(8,20,11,0)'); c.fillRect(0, 0, W, 260);
    laurel(c, 100, 122, 62, 1, 'gold'); laurel(c, 100, 122, 62, -1, 'gold');
    c.font = '700 62px "Segoe UI", Inter, sans-serif'; c.textAlign = 'center'; c.fillStyle = metal(c, 66, 88, 134, 146, 'gold'); c.fillText('10', 99, 143); c.strokeStyle = 'rgba(255,248,214,0.6)'; c.lineWidth = 0.7; c.strokeText('10', 99, 143);
  },
};
/** The mark added to a path that is already open. */
function markPathAdd(c: Ctx, x: number, y: number, r: number) { for (const d of [-0.5, 0.5]) { c.moveTo(x + (d - 0.5) * r, y + r); c.lineTo(x + (d + 0.12) * r, y - r); c.lineTo(x + (d + 0.5) * r, y - r); c.lineTo(x + (d - 0.12) * r, y + r); c.closePath(); } }

import type { LootBannerId } from '../../core/cosmetics/loot-items';
import { add, clamp, glow, mix, rgba, rnd, seg, TAU } from '../finish/engine';

/**
 * Art for the chest banners (0.3.43). Every banner is drawn on a 200 × 420 sheet as a pure function of time, so a still
 * banner is the same code with the clock stopped. Original vector work, no image files.
 */
export const SHEET = { w: 200, h: 420 };
export type Sheet = {
  c: CanvasRenderingContext2D;
  /** Seconds. */
  t: number;
  /** Draw a part that never changes once, and reuse the picture on every later frame. */
  keep: (name: string, draw: (c: CanvasRenderingContext2D) => void) => void;
};
type Ctx = CanvasRenderingContext2D;
const W = 200, H = 420, GREEN = '#baff86', GOLD = '#edca77';

/** Vertical wash through any number of colours. */
function sky(c: Ctx, ...stops: Array<[number, string]>) { const g = c.createLinearGradient(0, 0, 0, H); for (const [k, col] of stops) g.addColorStop(k, col); c.fillStyle = g; c.fillRect(0, 0, W, H); }
function poly(c: Ctx, pts: Array<[number, number]>, fill: string | CanvasGradient) { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
function line(c: Ctx, pts: Array<[number, number]>, color: string | CanvasGradient, width: number) { c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
const lin = (c: Ctx, x0: number, y0: number, x1: number, y1: number, ...cols: string[]) => { const g = c.createLinearGradient(x0, y0, x1, y1); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); return g; };
/** Smooth hills: a sum of sines, the same every time for one `salt`. */
const ridge = (x: number, salt: number, rough = 1) => Math.sin(x * 0.021 + salt * 2.3) * 14 + Math.sin(x * 0.047 + salt * 5.1) * 7 * rough + Math.sin(x * 0.113 + salt * 1.7) * 3 * rough;
function hill(c: Ctx, y: number, salt: number, fill: string | CanvasGradient, amp = 1, rough = 1) { c.fillStyle = fill; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 2) c.lineTo(x, y + ridge(x, salt, rough) * amp); c.lineTo(W, H); c.closePath(); c.fill(); }
function stars(c: Ctx, n: number, salt: number, maxY: number, color = '#e8f3ff') { for (let i = 0; i < n; i++) { const r = rnd(i, salt) ** 3 * 0.9 + 0.25, y = rnd(i, salt + 2) * maxY; c.fillStyle = rgba(color, (0.25 + 0.7 * rnd(i, salt + 3)) * (1 - y / maxY * 0.7)); c.beginPath(); c.arc(rnd(i, salt + 1) * W, y, r, 0, TAU); c.fill(); } }
function twinkle(c: Ctx, t: number, n: number, salt: number, maxY: number) { for (let i = 0; i < n; i++) { const a = Math.max(0, Math.sin(t * (0.5 + rnd(i, salt + 4)) + i * 2.1)) ** 3; if (a > 0.05) glow(c, rnd(i, salt + 5) * W, rnd(i, salt + 6) * maxY, 5, '#ffffff', a * 0.8); } }
function pine(c: Ctx, x: number, y: number, s: number, fill: string) { c.fillStyle = fill; c.beginPath(); c.moveTo(x, y - s); for (let i = 0; i < 5; i++) { const k = (i + 1) / 5, r = s * 0.3 * k; c.lineTo(x + r, y - s + s * k); c.lineTo(x + r * 0.5, y - s + s * k - s * 0.03); } c.lineTo(x, y); for (let i = 4; i >= 0; i--) { const k = (i + 1) / 5, r = s * 0.3 * k; c.lineTo(x - r * 0.5, y - s + s * k - s * 0.03); c.lineTo(x - r, y - s + s * k); } c.closePath(); c.fill(); }
/** The two slashes of the mark, as a path centred on (x, y) with half-height r. */
function mark(c: Ctx, x: number, y: number, r: number) { c.beginPath(); for (const d of [-0.5, 0.5]) { c.moveTo(x + (d - 0.5) * r, y + r); c.lineTo(x + (d + 0.12) * r, y - r); c.lineTo(x + (d + 0.5) * r, y - r); c.lineTo(x + (d - 0.12) * r, y + r); c.closePath(); } }
/** A slow swell for lights that breathe. */
const breathe = (t: number, speed = 1, phase = 0) => 0.5 + 0.5 * Math.sin(t * speed + phase);

export const BANNER_ART: Record<LootBannerId, (s: Sheet) => void> = {
  // ---------------------------------------------------------------- still
  slate: ({ c }) => {
    sky(c, [0, '#2b332f'], [0.5, '#1a211d'], [1, '#0b0f0d']);
    for (let i = 0; i < 13; i++) {
      const y = -90 + i * 44, sh = rnd(i, 3), d = 58 + rnd(i, 4) * 26, h = 30 + rnd(i, 5) * 14, tone = 30 + sh * 26;
      poly(c, [[0, y + d], [W, y], [W, y + h], [0, y + d + h]], lin(c, 0, y, W, y + h, `rgb(${tone},${tone + 9},${tone + 4})`, `rgb(${tone + 26},${tone + 36},${tone + 30})`, `rgb(${tone * 0.7},${tone * 0.78},${tone * 0.72})`));
      line(c, [[0, y + d], [W, y]], 'rgba(220,235,226,0.32)', 0.8); line(c, [[0, y + d + h], [W, y + h]], 'rgba(0,0,0,0.6)', 2);
      for (let j = 0; j < 14; j++) { const x = rnd(i * 20 + j, 6) * W, yy = y + d * (1 - x / W) + 3 + rnd(i * 20 + j, 7) * (h - 6); line(c, [[x, yy], [x + 8 + rnd(j, 8) * 30, yy - 4 - rnd(j, 8) * 9]], `rgba(210,228,218,${0.04 + rnd(j, 9) * 0.06})`, 0.6); }
    }
    glow(c, 160, 70, 150, '#dfeee5', 0.16);
  },
  firstchart: ({ c }) => {
    sky(c, [0, '#12281a'], [0.55, '#0c1711'], [1, '#070b09']);
    c.strokeStyle = 'rgba(186,255,134,0.07)'; c.lineWidth = 0.6; c.beginPath(); for (let i = 1; i < 9; i++) { c.moveTo(i * 22, 0); c.lineTo(i * 22, H); } for (let i = 1; i < 19; i++) { c.moveTo(0, i * 22); c.lineTo(W, i * 22); } c.stroke();
    const p: Array<[number, number]> = Array.from({ length: 41 }, (_, i) => [i * 5, 330 - i * 5.1 - Math.sin(i * 0.52) * 17 - (rnd(i, 12) - 0.5) * 15 + (i > 14 && i < 21 ? 24 : 0)]);
    poly(c, [...p, [W, H], [0, H]], lin(c, 0, 110, 0, 380, 'rgba(186,255,134,0.42)', 'rgba(186,255,134,0.1)', 'rgba(186,255,134,0)'));
    add(c, () => { line(c, p, 'rgba(186,255,134,0.16)', 9); line(c, p, 'rgba(186,255,134,0.3)', 4.5); }); line(c, p, '#d8ffb8', 1.7);
    p.forEach(([x, y], i) => { if (i % 2) return; const v = 8 + rnd(i, 13) * 34; c.fillStyle = 'rgba(186,255,134,0.13)'; c.fillRect(x - 2.6, 400 - v, 5.2, v); void y; });
    const [ex, ey] = p[36]; glow(c, ex, ey, 34, GREEN, 0.9); c.fillStyle = '#f4ffe9'; c.beginPath(); c.arc(ex, ey, 3, 0, TAU); c.fill(); line(c, [[ex, ey], [ex, H]], 'rgba(186,255,134,0.2)', 0.7);
  },
  blueprint: ({ c }) => {
    sky(c, [0, '#17416a'], [0.6, '#0f2c4c'], [1, '#081828']);
    c.lineWidth = 0.4; for (let i = 0; i <= 20; i++) { c.strokeStyle = `rgba(190,224,255,${i % 5 ? 0.07 : 0.17})`; c.beginPath(); c.moveTo(i * 10, 0); c.lineTo(i * 10, H); c.stroke(); } for (let i = 0; i <= 42; i++) { c.strokeStyle = `rgba(190,224,255,${i % 5 ? 0.07 : 0.17})`; c.beginPath(); c.moveTo(0, i * 10); c.lineTo(W, i * 10); c.stroke(); }
    const ink = (a: number, w = 1) => { c.strokeStyle = `rgba(222,240,255,${a})`; c.lineWidth = w; };
    ink(0.95, 1.6); mark(c, 100, 150, 56); c.stroke(); c.fillStyle = 'rgba(200,230,255,0.08)'; c.fill();
    ink(0.42, 0.7); for (const r of [84, 78, 30]) { c.beginPath(); c.arc(100, 150, r, 0, TAU); c.stroke(); }
    c.setLineDash([5, 3]); c.beginPath(); c.moveTo(100, 40); c.lineTo(100, 300); c.moveTo(6, 150); c.lineTo(194, 150); for (const d of [-1, 1]) { c.moveTo(100 + d * 62 - 34, 270); c.lineTo(100 + d * 62 + 60, 40); } c.stroke(); c.setLineDash([]);
    ink(0.6, 0.8); c.beginPath(); c.moveTo(44, 262); c.lineTo(156, 262); for (const x of [44, 156]) { c.moveTo(x, 256); c.lineTo(x, 268); } c.moveTo(16, 94); c.lineTo(16, 206); for (const y of [94, 206]) { c.moveTo(11, y); c.lineTo(21, y); } c.stroke();
    ink(0.5, 0.8); c.strokeRect(14, 318, 172, 84); c.beginPath(); c.moveTo(14, 346); c.lineTo(186, 346); c.moveTo(118, 346); c.lineTo(118, 402); c.moveTo(118, 374); c.lineTo(186, 374); c.stroke();
    ink(0.34, 0.8); for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(22, 356 + i * 9); c.lineTo(60 + rnd(i, 1) * 48, 356 + i * 9); c.stroke(); }
    glow(c, 100, 140, 150, '#9fd0ff', 0.22);
  },
  dunes: ({ c }) => {
    sky(c, [0, '#0e1430'], [0.35, '#33305e'], [0.56, '#8a5a72'], [0.66, '#d9926c'], [1, '#1b1018']); stars(c, 90, 20, 190);
    glow(c, 138, 118, 92, '#ffe3c0', 0.5); c.fillStyle = '#fff1dc'; c.beginPath(); c.arc(138, 118, 21, 0, TAU); c.fill(); c.fillStyle = 'rgba(214,176,150,0.35)'; for (const [x, y, r] of [[131, 112, 5], [145, 124, 4], [141, 108, 2.6]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    const dune = (y: number, k: number, lit: string, dark: string) => {
      const f = (x: number) => y + Math.sin(x * 0.018 * k + k * 2) * 24 + Math.sin(x * 0.041 + k * 4) * 7;
      c.fillStyle = lin(c, 0, y - 28, 0, y + 110, lit, dark); c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 2) c.lineTo(x, f(x)); c.lineTo(W, H); c.fill();
      c.save(); c.clip(); for (let i = 1; i < 16; i++) { c.strokeStyle = `rgba(20,10,20,${0.16 - i * 0.008})`; c.lineWidth = 0.9; c.beginPath(); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x) + i * (5 + i * 0.35) + Math.sin(x * 0.12 + i) * 1.4); c.stroke(); } c.restore();
      c.strokeStyle = 'rgba(255,226,190,0.5)'; c.lineWidth = 0.9; c.beginPath(); for (let x = 0; x <= W; x += 2) c.lineTo(x, f(x)); c.stroke();
    };
    dune(252, 1, '#c77f63', '#5d3448'); dune(294, 1.7, '#94534f', '#3a2033'); dune(346, 1.2, '#5a3040', '#160c16');
  },
  contour: ({ c }) => {
    sky(c, [0, '#1f2e25'], [1, '#0a100c']);
    const f = (x: number, y: number) => Math.exp(-(((x - 126) / 62) ** 2 + ((y - 138) / 84) ** 2)) * 1.25 + Math.exp(-(((x - 42) / 50) ** 2 + ((y - 290) / 70) ** 2)) * 0.95 + Math.sin(x * 0.045) * Math.cos(y * 0.027) * 0.13;
    const n = 4; // marching squares on a 4-unit grid
    for (let l = 1; l < 15; l++) {
      const v = l * 0.088, major = l % 4 === 0; c.strokeStyle = major ? 'rgba(214,255,186,0.75)' : `rgba(186,255,134,${0.18 + l * 0.018})`; c.lineWidth = major ? 1.3 : 0.7; c.beginPath();
      for (let y = 0; y < H; y += n) for (let x = 0; x < W; x += n) {
        const a = f(x, y), b = f(x + n, y), d = f(x + n, y + n), e = f(x, y + n), q: Array<[number, number]> = [];
        if (a > v !== b > v) q.push([x + n * ((v - a) / (b - a)), y]); if (b > v !== d > v) q.push([x + n, y + n * ((v - b) / (d - b))]); if (e > v !== d > v) q.push([x + n * ((v - e) / (d - e)), y + n]); if (a > v !== e > v) q.push([x, y + n * ((v - a) / (e - a))]);
        if (q.length >= 2) { c.moveTo(...q[0]); c.lineTo(...q[1]); }
      }
      c.stroke();
    }
    glow(c, 126, 138, 92, GREEN, 0.3); c.strokeStyle = GOLD; c.lineWidth = 1.6; c.beginPath(); c.moveTo(121, 133); c.lineTo(131, 143); c.moveTo(131, 133); c.lineTo(121, 143); c.stroke();
    c.setLineDash([4, 4]); line(c, [[36, 392], [30, 340], [52, 292], [84, 250], [92, 204], [118, 168], [126, 144]], 'rgba(237,202,119,0.85)', 1.3); c.setLineDash([]);
  },
  monolith: ({ c }) => {
    sky(c, [0, '#0a1210'], [0.45, '#1d3b30'], [0.62, '#5a8a62'], [0.66, '#16241c'], [1, '#060a08']); stars(c, 70, 30, 200);
    glow(c, 100, 262, 175, '#d5ffb4', 0.62); glow(c, 100, 250, 80, '#ffffff', 0.4);
    for (let i = 0; i < 3; i++) hill(c, 256 + i * 10, 4 + i, ['#2a4a39', '#1a3227', '#0f1f18'][i], 0.55);
    poly(c, [[66, 292], [66, 62], [124, 48], [124, 296]], lin(c, 66, 0, 124, 0, '#0b1210', '#161f1b', '#070b09')); poly(c, [[124, 48], [140, 60], [140, 288], [124, 296]], lin(c, 124, 0, 140, 0, '#25392d', '#0c1410'));
    line(c, [[66, 292], [66, 62], [124, 48]], 'rgba(213,255,180,0.8)', 1.1); line(c, [[124, 48], [140, 60], [140, 288]], 'rgba(213,255,180,0.35)', 0.8);
    add(c, () => { c.fillStyle = rgba(GREEN, 0.85); mark(c, 95, 150, 19); c.fill(); }); glow(c, 95, 150, 48, GREEN, 0.5);
    poly(c, [[0, 292], [W, 286], [W, H], [0, H]], lin(c, 0, 288, 0, H, '#1a2b22', '#060a08')); poly(c, [[66, 292], [140, 288], [176, H], [30, H]], lin(c, 0, 290, 0, 410, 'rgba(0,0,0,0.78)', 'rgba(0,0,0,0)'));
    for (let i = 0; i < 40; i++) { const y = 296 + rnd(i, 31) ** 1.4 * 118; c.fillStyle = `rgba(190,230,190,${0.05 + rnd(i, 32) * 0.1})`; c.fillRect(rnd(i, 33) * W, y, 6 + rnd(i, 34) * 34, 0.8); }
  },
  skyline: ({ c }) => {
    sky(c, [0, '#070b1c'], [0.4, '#1b2350'], [0.66, '#6b3f74'], [0.8, '#d57a5e'], [1, '#120d18']); stars(c, 70, 40, 170); glow(c, 60, 330, 170, '#ff9e6b', 0.5);
    const row = (base: number, hMin: number, hVar: number, col: string, salt: number, lit: number, win: string) => {
      let x = -6; for (let i = 0; x < W; i++) {
        const w = 15 + rnd(i, salt) * 19, h = hMin + rnd(i, salt + 1) * hVar, y = base - h; c.fillStyle = col; c.fillRect(x, y, w, H - y); if (rnd(i, salt + 2) > 0.62) { c.fillRect(x + w / 2 - 0.8, y - 20, 1.6, 20); glow(c, x + w / 2, y - 20, 5, '#ff6b6b', 0.9); }
        if (rnd(i, salt + 3) > 0.6) c.fillRect(x + w * 0.2, y - 7, w * 0.6, 8); c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(x, y, 1, H - y);
        for (let yy = y + 5; yy < H - 4; yy += 6) for (let xx = x + 3; xx < x + w - 3; xx += 4.5) if (rnd(Math.round(xx * 7 + yy * 131), salt + 4) < lit) { c.fillStyle = rnd(Math.round(xx + yy * 17), 5) > 0.86 ? 'rgba(150,215,255,0.9)' : win; c.fillRect(xx, yy, 2.4, 3); }
        x += w + 1;
      }
    };
    row(330, 60, 150, '#2c2a55', 41, 0.16, 'rgba(255,205,140,0.5)'); row(362, 50, 150, '#191a3a', 51, 0.26, 'rgba(255,210,140,0.75)'); row(420, 40, 120, '#0b0c1d', 61, 0.3, 'rgba(255,218,150,0.95)');
  },
  marble: ({ c }) => {
    sky(c, [0, '#20241f'], [0.5, '#111412'], [1, '#090b0a']);
    for (let i = 0; i < 26; i++) glow(c, rnd(i, 1) * W, rnd(i, 2) * H, 30 + rnd(i, 3) * 60, i % 3 ? '#4a554d' : '#000000', 0.16);
    const vein = (x: number, y: number, a: number, len: number, w: number, salt: number, depth: number) => {
      const pts: Array<[number, number]> = [[x, y]]; for (let i = 0; i < len; i++) { a += (rnd(i, salt) - 0.5) * 0.75; a += (Math.PI * 0.36 - a) * 0.05; x += Math.cos(a) * 7; y += Math.sin(a) * 7; pts.push([x, y]); if (depth < 3 && rnd(i, salt + 1) > 0.86) vein(x, y, a + (rnd(i, salt + 2) > 0.5 ? 0.8 : -0.8), len * 0.4, w * 0.5, salt + i * 3 + 7, depth + 1); }
      line(c, pts, `rgba(255,236,190,${0.1})`, w * 5); line(c, pts, lin(c, pts[0][0], pts[0][1], x, y, '#8d6b2b', '#ffe9ac', '#b98d3f', '#f3d182'), w);
    };
    vein(-8, 20, 0.9, 74, 1.9, 101, 0); vein(70, -10, 1.3, 70, 1.2, 141, 1); vein(-8, 210, 0.7, 46, 1.5, 171, 1); vein(150, -6, 1.7, 40, 0.9, 211, 2);
    poly(c, [[0, 0], [90, 0], [0, 190]], lin(c, 0, 0, 70, 110, 'rgba(255,255,255,0.11)', 'rgba(255,255,255,0)'));
  },
  pines: ({ c }) => {
    sky(c, [0, '#16302f'], [0.36, '#4f7f74'], [0.52, '#c9d8b4'], [0.7, '#4c6f62'], [1, '#07100d']); glow(c, 58, 196, 120, '#fff3cf', 0.65);
    const cols = ['#7fa596', '#56806f', '#33594b', '#1a3529', '#0a1812'];
    cols.forEach((col, k) => { const y = 196 + k * 45, s = 22 + k * 17; hill(c, y, 9 + k, col, 0.9); const n = 30 - k * 4; for (let i = 0; i < n; i++) { const x = (i + rnd(i, 60 + k) * 0.8) * (W / n); pine(c, x, y + ridge(x, 9 + k) * 0.9 + 3, s * (0.65 + rnd(i, 70 + k) * 0.6), col); } if (k < 4) { const g = lin(c, 0, y + 6, 0, y + 52, 'rgba(214,232,214,0)', `rgba(214,232,214,${0.34 - k * 0.06})`, 'rgba(214,232,214,0)'); c.fillStyle = g; c.fillRect(0, y + 6, W, 46); } });
    c.strokeStyle = 'rgba(14,30,26,0.75)'; c.lineWidth = 1.2; for (const [x, y, s] of [[128, 96, 6], [142, 104, 4.5], [116, 108, 4]]) { c.beginPath(); c.moveTo(x - s, y - s * 0.4); c.quadraticCurveTo(x - s * 0.4, y - s * 0.7, x, y); c.quadraticCurveTo(x + s * 0.4, y - s * 0.7, x + s, y - s * 0.4); c.stroke(); }
  },
  glass: ({ c }) => {
    c.fillStyle = '#050706'; c.fillRect(0, 0, W, H);
    const cx = 100, cy = 146, cols = [['#d7ffb0', '#4f9a35'], ['#ffe6a6', '#b8862f'], ['#dcc0ff', '#6d3fb0'], ['#ffc0c6', '#a4454f'], ['#bfe6ff', '#336f9c']];
    const pane = (pts: Array<[number, number]>, k: number, i: number) => { const [a, b] = cols[k % 5]; const mx = pts.reduce((q, p) => q + p[0], 0) / pts.length, my = pts.reduce((q, p) => q + p[1], 0) / pts.length, d = Math.hypot(mx - cx, my - cy), g = c.createRadialGradient(cx, cy, 0, cx, cy, 300); g.addColorStop(0, a); g.addColorStop(0.55, b); g.addColorStop(1, '#0c0f14'); c.globalAlpha = 0.72 + rnd(i, 81) * 0.28; poly(c, pts, g); c.globalAlpha = 1; void d; line(c, [...pts, pts[0]], '#070908', 3); line(c, [...pts, pts[0]], 'rgba(255,255,255,0.13)', 0.6); };
    const at = (r: number, a: number): [number, number] => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.05]; let n = 0;
    const rings = [22, 50, 82, 120, 172, 240, 330];
    rings.forEach((r, j) => { const r0 = j ? rings[j - 1] : 0, seg2 = 12; for (let i = 0; i < seg2; i++) { const o = j % 2 ? 0 : Math.PI / seg2, a0 = (i / seg2) * TAU + (j % 2 ? Math.PI / seg2 : 0), a1 = a0 + TAU / seg2; pane(j ? [at(r0, a0), at(r, a0 + (o ? 0.06 : -0.06)), at(r * 1.08, (a0 + a1) / 2), at(r, a1), at(r0, a1), at(r0 * 1.08, (a0 + a1) / 2)] : [[cx, cy], at(r, a0), at(r, a1)], (i % 2 ? j : j + 2) + (i % 3 === 0 ? 1 : 0), n++); } });
    glow(c, cx, cy, 105, '#fffbe6', 0.75); c.fillStyle = 'rgba(12,18,13,0.88)'; mark(c, cx, cy, 15); c.fill();
    add(c, () => poly(c, [[70, 0], [130, 0], [200, H], [0, H]], lin(c, 0, 0, 0, H, 'rgba(255,250,220,0.14)', 'rgba(255,250,220,0.02)')));
  },
  summit: ({ c }) => {
    sky(c, [0, '#0b1636'], [0.34, '#2f4f86'], [0.52, '#e39a74'], [0.6, '#ffd9a0'], [1, '#0a0f1a']); stars(c, 80, 90, 130); glow(c, 150, 226, 130, '#ffd9a0', 0.6);
    hill(c, 250, 21, '#6d7ba4', 1.6); hill(c, 272, 24, '#4a5a85', 1.4);
    const P: [number, number] = [96, 78], L: Array<[number, number]> = [[-20, 340], [18, 268], [30, 276], [54, 196], [62, 202], [80, 122], P], R: Array<[number, number]> = [P, [112, 128], [120, 124], [142, 200], [150, 196], [184, 282], [220, 340]];
    poly(c, [...L, ...R.slice(1), [220, H], [-20, H]], lin(c, 0, 80, 0, 360, '#3a4a76', '#1b2442', '#0a0e1a'));
    poly(c, [P, [112, 128], [120, 124], [142, 200], [150, 196], [184, 282], [220, 340], [220, H], [176, H], [160, 372], [142, 330], [134, 284], [118, 262], [126, 230], [104, 176], [108, 140]], lin(c, 96, 80, 200, 330, '#ffe0b8', '#d68d6e', '#6a4a66'));
    poly(c, [P, [80, 122], [66, 184], [78, 168], [84, 190], [94, 160], [102, 186], [108, 158], [118, 180], [124, 150], [112, 128]], 'rgba(244,250,255,0.92)'); poly(c, [P, [80, 122], [66, 184], [78, 168], [84, 190], [94, 160], [98, 120]], 'rgba(150,176,220,0.85)');
    line(c, [[20, 392], [58, 352], [44, 318], [74, 280], [66, 244], [88, 208], [84, 172], [94, 130], P], 'rgba(186,255,134,0.95)', 1.4); glow(c, ...P, 30, GREEN, 0.9); line(c, [P, [96, 58]], '#e8efe9', 1.2); poly(c, [[96, 58], [112, 62], [96, 68]], GREEN);
    hill(c, 372, 27, '#070b14', 1); for (let i = 0; i < 3; i++) { const y = 300 + i * 26; c.fillStyle = lin(c, 0, y - 16, 0, y + 22, 'rgba(200,215,240,0)', 'rgba(200,215,240,0.2)', 'rgba(200,215,240,0)'); c.fillRect(0, y - 16, W, 38); }
  },
  vaultdoor: ({ c }) => {
    sky(c, [0, '#232b28'], [1, '#0b0f0d']); const x = 100, y = 150;
    for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.2)'; c.fillRect(0, i * 72, W, 70); line(c, [[0, i * 72], [W, i * 72]], 'rgba(0,0,0,0.7)', 1.5); for (const bx of [10, 190]) { c.fillStyle = '#5d6a63'; c.beginPath(); c.arc(bx, i * 72 + 36, 3.2, 0, TAU); c.fill(); } }
    const disc = (r: number, a: string, b: string, edge = 'rgba(0,0,0,0.75)') => { c.fillStyle = lin(c, x - r, y - r, x + r, y + r, a, b, a); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = edge; c.lineWidth = 1.6; c.stroke(); };
    glow(c, x + 6, y + 12, 128, '#000000', 0.1); disc(94, '#7d8a83', '#2c3531'); disc(86, '#333d38', '#111614'); disc(82, '#8c9a92', '#3a4540');
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; line(c, [[x + Math.cos(a) * 62, y + Math.sin(a) * 62], [x + Math.cos(a) * (i % 6 ? 66 : 71), y + Math.sin(a) * (i % 6 ? 66 : 71)]], i % 6 ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.85)', i % 6 ? 0.7 : 1.4); }
    disc(58, '#4a5650', '#1a201d');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = lin(c, 0, -6, 0, 6, '#f7e0a0', '#a37a30', '#5d441a'); c.fillRect(72, -6.5, 26, 13); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1; c.strokeRect(72, -6.5, 26, 13); c.restore(); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - 0.4; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = lin(c, 0, -5, 0, 5, '#dfe8e3', '#7b8882', '#39433e'); c.fillRect(0, -3.6, 46, 7.2); c.beginPath(); c.arc(47, 0, 7, 0, TAU); c.fillStyle = lin(c, 40, -7, 54, 7, '#ffe9ac', '#8d6b2b'); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 0.9; c.stroke(); c.restore(); }
    disc(19, '#f3d182', '#8d6b2b'); c.fillStyle = '#1b150a'; mark(c, x, y, 9); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1.6; c.beginPath(); c.arc(x, y, 90, Math.PI * 1.05, Math.PI * 1.5); c.stroke(); glow(c, 46, 74, 100, '#ffffff', 0.16);
    // A plate under the door with the mark cut into it, and a warning band.
    c.fillStyle = lin(c, 0, 274, 0, 352, '#53605a', '#27302c'); c.fillRect(30, 274, 140, 74); c.strokeStyle = 'rgba(0,0,0,0.75)'; c.lineWidth = 1.6; c.strokeRect(30, 274, 140, 74); line(c, [[31, 347], [31, 275], [169, 275]], 'rgba(255,255,255,0.3)', 1);
    for (const [px, py] of [[38, 282], [162, 282], [38, 340], [162, 340]]) { c.fillStyle = '#9aa8a1'; c.beginPath(); c.arc(px, py, 2.4, 0, TAU); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,0.7)'; mark(c, 101, 312, 17); c.fill(); c.fillStyle = lin(c, 80, 294, 120, 330, '#ffe9ac', '#a37a30'); mark(c, 100, 311, 17); c.fill();
    c.save(); c.beginPath(); c.rect(0, 372, W, 18); c.clip(); c.fillStyle = '#c9983f'; c.fillRect(0, 372, W, 18); for (let i = -1; i < 12; i++) poly(c, [[i * 20, 390], [i * 20 + 14, 372], [i * 20 + 24, 372], [i * 20 + 10, 390]], '#15120a'); c.restore();
  },
  gilded: ({ c }) => {
    sky(c, [0, '#15201a'], [1, '#070a08']); const g = () => lin(c, 0, 0, W, H, '#8d6b2b', '#ffeeb8', '#b98d3f', '#ffe39a', '#7a5a22');
    const x = 100, y = 236;
    for (let i = 0; i <= 24; i++) { const a = Math.PI + (i / 24) * Math.PI, a2 = a + Math.PI / 24; if (i < 24) poly(c, [[x, y], [x + Math.cos(a) * 300, y + Math.sin(a) * 300], [x + Math.cos(a2) * 300, y + Math.sin(a2) * 300]], i % 2 ? 'rgba(237,202,119,0.17)' : 'rgba(0,0,0,0.22)'); line(c, [[x + Math.cos(a) * 40, y + Math.sin(a) * 40], [x + Math.cos(a) * 300, y + Math.sin(a) * 300]], 'rgba(237,202,119,0.55)', i % 4 ? 0.6 : 1.4); }
    c.strokeStyle = g(); for (const [r, w] of [[40, 3], [47, 1], [92, 1.4], [97, 3], [150, 1], [156, 2.4]]) { c.lineWidth = w; c.beginPath(); c.arc(x, y, r, Math.PI, TAU); c.stroke(); }
    for (let i = 0; i < 12; i++) { const a = Math.PI + ((i + 0.5) / 12) * Math.PI, px = x + Math.cos(a) * 124, py = y + Math.sin(a) * 124; c.save(); c.translate(px, py); c.rotate(a + Math.PI / 2); poly(c, [[0, -13], [6, 0], [0, 13], [-6, 0]], g()); poly(c, [[0, -13], [6, 0], [0, 0]], 'rgba(255,255,255,0.4)'); c.restore(); }
    c.fillStyle = g(); mark(c, x, y - 14, 15); c.fill();
    c.fillStyle = g(); c.fillRect(0, y, W, 4); c.fillRect(0, y + 8, W, 1);
    for (let k = 0; k < 7; k++) for (const d of [-1, 1]) { const px = x + d * (10 + k * 14); c.strokeStyle = k % 2 ? 'rgba(237,202,119,0.45)' : g(); c.lineWidth = k % 2 ? 0.8 : 2; c.beginPath(); c.moveTo(px, y + 9); c.lineTo(px, 330 + k * 12); c.lineTo(x, 344 + k * 12 + k * 7); c.stroke(); }
    c.strokeStyle = g(); c.lineWidth = 2; c.strokeRect(6, 6, W - 12, H - 12); c.lineWidth = 0.8; c.strokeRect(11, 11, W - 22, H - 22); glow(c, x, 120, 130, '#ffeeb8', 0.2);
  },
  crystal: ({ c }) => {
    sky(c, [0, '#140a26'], [0.5, '#3a1f66'], [1, '#0b0616']); glow(c, 100, 214, 170, '#c08bff', 0.75); glow(c, 100, 214, 70, '#fff0ff', 0.7);
    const shard = (x: number, y: number, a: number, len: number, w: number, k: number) => { c.save(); c.translate(x, y); c.rotate(a); const tip: [number, number] = [0, -len], s = -len * 0.82; poly(c, [[-w, 0], [-w, s], tip, [-w * 0.15, s * 0.94], [-w * 0.15, 0]], lin(c, 0, 0, 0, -len, rgba('#3b1d6e', 1), rgba('#8a55d6', 1), rgba('#e3c8ff', k))); poly(c, [[-w * 0.15, 0], [-w * 0.15, s * 0.94], tip, [w * 0.55, s * 0.97], [w * 0.55, 0]], lin(c, 0, 0, 0, -len, '#5b2fa0', '#b98af5', '#fff3ff')); poly(c, [[w * 0.55, 0], [w * 0.55, s * 0.97], tip, [w, s], [w, 0]], lin(c, 0, 0, 0, -len, '#241046', '#6a3bb4', '#a878ee')); line(c, [[-w * 0.15, 0], [-w * 0.15, s * 0.94], tip], 'rgba(255,240,255,0.55)', 0.7); c.restore(); };
    for (let i = 0; i < 15; i++) shard(rnd(i, 1) * W, -14, Math.PI + (rnd(i, 2) - 0.5) * 0.7, 40 + rnd(i, 3) * 70, 6 + rnd(i, 4) * 8, 0.7);
    for (let i = 0; i < 7; i++) { shard(-6, 90 + i * 48, Math.PI * 0.42 + (rnd(i, 5) - 0.5) * 0.7, 34 + rnd(i, 6) * 44, 7 + rnd(i, 7) * 6, 0.8); shard(206, 80 + i * 48, -Math.PI * 0.42 + (rnd(i, 8) - 0.5) * 0.7, 34 + rnd(i, 9) * 44, 7 + rnd(i, 10) * 6, 0.8); }
    for (const [x, a, l, w] of [[58, -0.32, 130, 13], [146, 0.36, 120, 13], [82, -0.12, 176, 15], [122, 0.14, 160, 15], [102, 0.01, 212, 18], [30, -0.62, 96, 11], [172, 0.66, 92, 11], [68, -0.42, 70, 10], [136, 0.36, 76, 10]] as const) shard(x, 414, a, l, w, 1);
    for (let i = 0; i < 26; i++) glow(c, rnd(i, 11) * W, 60 + rnd(i, 12) * 300, 2 + rnd(i, 13) * 5, '#ffe9ff', 0.9);
  },

  // ---------------------------------------------------------------- animated
  tape: ({ c, t, keep }) => {
    keep('bg', (k) => { sky(k, [0, '#0f2418'], [0.5, '#0a140e'], [1, '#050806']); glow(k, 100, 120, 170, '#4f9a35', 0.4); });
    for (let layer = 0; layer < 3; layer++) {
      const n = 7 + (2 - layer) * 3, wide = W / n, speed = 14 + layer * 16, a = 0.18 + layer * 0.3;
      for (let i = 0; i < n; i++) {
        const v = speed * (0.7 + rnd(i, layer + 5) * 0.6), cell = 92 + layer * 26, off = (t * v + rnd(i, layer + 6) * cell * 9) , x = (i + 0.5) * wide + (rnd(i, layer + 7) - 0.5) * wide * 0.3;
        if (layer === 2 && i % 2) continue;
        for (let j = -1; j < H / cell + 1; j++) {
          const id = Math.floor(off / cell) - j, y = H - (((off / cell) % 1) + (H / cell - j - 1)) * cell; const up = rnd(id * 7 + i, layer + 8) > 0.28, h = cell * (0.22 + rnd(id * 3 + i, 9) * 0.38), col = up ? GREEN : '#bd737b', bw = wide * (0.2 + layer * 0.05);
          const yy = H - y; c.fillStyle = rgba(col, a * 0.8); c.fillRect(x - 0.5, yy - 12, 1, h + 24); c.fillStyle = rgba(col, a); c.fillRect(x - bw, yy, bw * 2, h); c.fillStyle = `rgba(255,255,255,${a * 0.28})`; c.fillRect(x - bw, yy, 1, h); if (layer === 2 && up) glow(c, x, yy + h / 2, 26, GREEN, 0.28);
        }
      }
    }
  },
  nightrain: ({ c, t, keep }) => {
    keep('bg', (k) => {
      sky(k, [0, '#070d1a'], [0.55, '#16243c'], [1, '#060910']);
      for (let i = 0; i < 34; i++) { const y = 90 + rnd(i, 1) ** 0.7 * 240, r = 9 + rnd(i, 2) * 22, col = ['#ffb45e', '#ff6f7d', '#7fd4ff', '#ffe2a6', '#8dff9e', '#c08bff'][i % 6], x = rnd(i, 3) * W; k.globalAlpha = 0.2 + rnd(i, 4) * 0.34; k.fillStyle = col; k.beginPath(); k.arc(x, y, r * 0.55, 0, TAU); k.fill(); k.globalAlpha = 0.5; k.strokeStyle = rgba(col, 0.5); k.lineWidth = 0.8; k.stroke(); k.globalAlpha = 1; glow(k, x, y, r * 1.7, col, 0.34); glow(k, x, 372 + rnd(i, 5) * 34, r * 1.4, col, 0.3, 0.35); }
    });
    c.lineCap = 'round'; for (let i = 0; i < 60; i++) { const p = (rnd(i, 6) + t * (0.9 + rnd(i, 7) * 0.6)) % 1, x = rnd(i, 8) * 230 - 10 - p * 14, y = p * 470 - 30; c.strokeStyle = 'rgba(190,215,240,0.24)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 0.9, y + 20); c.stroke(); }
    for (let i = 0; i < 80; i++) { const x = rnd(i, 9) * W, y = rnd(i, 10) * H, r = 0.7 + rnd(i, 11) * 1.7; c.fillStyle = 'rgba(8,14,24,0.6)'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = 'rgba(235,245,255,0.75)'; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.34, 0, TAU); c.fill(); }
    for (let i = 0; i < 13; i++) { const q = t * (0.035 + rnd(i, 12) * 0.05) + rnd(i, 13), p = q % 1, id = Math.floor(q) * 31 + i, y = (p + Math.sin(p * 21 + i) * 0.012) * (H + 60) - 20, x = rnd(id, 14) * W + Math.sin(p * 13 + i) * 2.4, r = 2 + rnd(i, 15) * 1.7; const g = c.createLinearGradient(0, y - 70, 0, y); g.addColorStop(0, 'rgba(210,230,250,0)'); g.addColorStop(1, 'rgba(210,230,250,0.2)'); c.fillStyle = g; c.fillRect(x - r * 0.6, y - 70, r * 1.2, 70); c.fillStyle = 'rgba(14,24,40,0.75)'; c.beginPath(); c.ellipse(x, y, r, r * 1.35, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(200,225,250,0.5)'; c.lineWidth = 0.6; c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.5, r * 0.32, 0, TAU); c.fill(); }
  },
  tide: ({ c, t, keep }) => {
    keep('bg', (k) => { sky(k, [0, '#060b1e'], [0.4, '#16315c'], [0.56, '#4f7fa8'], [0.57, '#0d2440'], [1, '#040914']); stars(k, 100, 120, 220); glow(k, 100, 112, 120, '#dcebff', 0.55); k.fillStyle = '#f3f7ff'; k.beginPath(); k.arc(100, 112, 31, 0, TAU); k.fill(); k.fillStyle = 'rgba(160,180,212,0.42)'; for (const [x, y, r] of [[90, 104, 8], [110, 122, 6], [106, 98, 4], [94, 126, 4]]) { k.beginPath(); k.arc(x, y, r, 0, TAU); k.fill(); } });
    twinkle(c, t, 16, 130, 190);
    for (let k = 0; k < 5; k++) { const y = 268 + k * 33, f = (x: number) => y + Math.sin(x * (0.05 - k * 0.005) + t * (0.8 + k * 0.12) * (k % 2 ? 1 : -1) + k * 2) * (3 + k * 1.7) + Math.sin(x * 0.11 + t * 1.1 + k) * 1.2; c.fillStyle = lin(c, 0, y - 6, 0, y + 60, `rgba(${38 - k * 5},${84 - k * 11},${128 - k * 16},0.85)`, 'rgba(4,10,22,0.92)'); c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x)); c.lineTo(W, H); c.fill(); c.strokeStyle = `rgba(206,230,255,${0.5 - k * 0.06})`; c.lineWidth = 0.9; c.beginPath(); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x)); c.stroke(); }
    add(c, () => { for (let i = 0; i < 44; i++) { const y = 240 + i * 4.1, w = (6 + i * 0.95) * (0.55 + 0.45 * Math.sin(t * 1.6 + i * 1.9)), x = 100 + Math.sin(t * 0.9 + i * 0.8) * (2 + i * 0.16); c.fillStyle = `rgba(214,232,255,${0.5 - i * 0.0085})`; c.fillRect(x - w, y, w * 2, 1.4); } });
  },
  forge: ({ c, t, keep }) => {
    keep('bg', (k) => { sky(k, [0, '#0e0a09'], [0.55, '#2c130b'], [0.86, '#8a3412'], [1, '#e87a28']); for (let i = 0; i < 14; i++) for (let j = -1; j < 5; j++) { const lit = (i / 13) ** 1.6, x = j * 46 + (i % 2) * 23, y = i * 26 - 6, v = 0.75 + rnd(i * 9 + j, 1) * 0.4; k.fillStyle = lin(k, 0, y, 0, y + 24, `rgb(${(24 + lit * 74) * v},${(16 + lit * 28) * v},${(14 + lit * 8) * v})`, `rgb(${(34 + lit * 120) * v},${(19 + lit * 46) * v},${(15 + lit * 12) * v})`); k.fillRect(x + 1, y + 1, 44, 24); k.fillStyle = `rgba(255,170,90,${0.05 + lit * 0.32})`; k.fillRect(x + 1, y + 24, 44, 1); } });
    glow(c, 100, 420, 210, '#ff7a24', 0.6 + 0.22 * breathe(t, 2.1) + 0.08 * Math.sin(t * 7)); glow(c, 100, 416, 90, '#ffe08a', 0.7);
    for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) { const p = (t * (0.5 + rnd(i, 1) * 0.35) + k / 4 + rnd(i, 2)) % 1; glow(c, i * 25 + Math.sin(t * 3 + i + p * 4) * 7, 418 - p * 118, 26 * (1.1 - p * 0.8), p < 0.3 ? '#ffd676' : p < 0.65 ? '#ff8b2e' : '#d8420f', Math.sin(p * Math.PI) * 0.34, 1.5); }
    keep('anvil', (k) => { const f = '#0b0706'; poly(k, [[38, 318], [156, 318], [156, 332], [130, 342], [116, 350], [116, 372], [138, 388], [62, 388], [84, 372], [84, 350], [66, 344], [30, 326]], f); line(k, [[30, 326], [38, 318], [156, 318], [156, 332]], 'rgba(255,196,120,0.85)', 1.5); poly(k, [[0, 396], [W, 396], [W, H], [0, H]], '#0a0605'); });
    const hot = breathe(t, 1.6); c.fillStyle = lin(c, 70, 0, 134, 0, '#ff9a3a', '#fff0b0', '#ff7a24'); c.fillRect(70, 311, 64, 7); glow(c, 102, 313, 52, '#ffb84d', 0.55 + hot * 0.35);
    for (let i = 0; i < 70; i++) { const v = 0.1 + rnd(i, 3) * 0.17, p = (rnd(i, 4) + t * v) % 1, y = 410 - p * 420, x = rnd(i, 5) * W + Math.sin(t * (0.6 + rnd(i, 6)) + i) * 13 * p; c.fillStyle = rgba(i % 3 ? '#ffb14a' : '#ffe7a8', Math.min(1, p * 8) * (1 - p) ** 0.7 * (0.6 + 0.4 * Math.sin(t * 9 + i * 3))); const r = 0.6 + rnd(i, 7) * 1.1; c.fillRect(x - r, y - r, r * 2, r * 2); }
  },
  fireflies: ({ c, t, keep }) => {
    keep('bg', (k) => { sky(k, [0, '#07131a'], [0.45, '#12343a'], [0.7, '#1f4d42'], [1, '#050c0a']); stars(k, 90, 140, 190); glow(k, 130, 200, 150, '#7fd8b8', 0.3); ['#1f4a44', '#133430', '#0a1f1c'].forEach((col, j) => { const y = 256 + j * 58, s = 88 + j * 50; hill(k, y, 31 + j, col, 0.7); for (let i = 0; i < 11 - j * 2; i++) { const x = (i + rnd(i, 150 + j)) * (W / (11 - j * 2)); pine(k, x, y + 14, s * (0.6 + rnd(i, 160 + j) * 0.6), col); } k.fillStyle = lin(k, 0, y, 0, y + 60, 'rgba(150,220,200,0)', `rgba(150,220,200,${0.16 - j * 0.04})`, 'rgba(150,220,200,0)'); k.fillRect(0, y, W, 60); }); });
    twinkle(c, t, 12, 170, 170);
    for (let i = 0; i < 34; i++) { const z = rnd(i, 1), x = rnd(i, 2) * W + Math.sin(t * (0.25 + rnd(i, 3) * 0.3) + i * 3) * 18 + Math.sin(t * 0.9 + i) * 4, y = 190 + rnd(i, 4) * 220 + Math.cos(t * (0.3 + rnd(i, 5) * 0.3) + i * 5) * 14, a = clamp(Math.sin(t * (0.9 + rnd(i, 6) * 0.9) + i * 2.4) * 1.3 + 0.25); glow(c, x, y, 7 + z * 13, '#d8ff7a', a * 0.75); c.fillStyle = rgba('#fbffe0', a); c.beginPath(); c.arc(x, y, 0.7 + z * 0.9, 0, TAU); c.fill(); }
  },
  northern: ({ c, t, keep }) => {
    keep('bg', (k) => { sky(k, [0, '#04081a'], [0.5, '#0b2036'], [0.72, '#12403f'], [1, '#04070c']); stars(k, 150, 180, 290); });
    twinkle(c, t, 14, 190, 160);
    add(c, () => { for (const [j, col, col2] of [[0, '#4dffb0', '#7a5cff'], [1, '#baff86', '#36c9c0'], [2, '#c46bff', '#ff6bb5']] as Array<[number, string, string]>) for (let x = -4; x < W + 4; x += 3) {
      const w = Math.sin(x * 0.021 + t * 0.22 + j * 2.1) * 34 + Math.sin(x * 0.052 - t * 0.31 + j) * 13, base = 214 - j * 30 + w, len = 96 + 50 * Math.sin(x * 0.03 + t * 0.17 + j * 3), a = (0.14 + 0.17 * (0.5 + 0.5 * Math.sin(x * 0.19 + t * 1.1 + j * 5)) * (0.6 + 0.4 * Math.sin(x * 0.47 - t * 0.8))) * (j === 2 ? 0.62 : 1);
      const g = c.createLinearGradient(0, base - len, 0, base + 9); g.addColorStop(0, rgba(col2, 0)); g.addColorStop(0.45, rgba(col2, a * 0.5)); g.addColorStop(0.9, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x, base - len, 3.3, len + 9);
    } });
    keep('land', (k) => { hill(k, 306, 41, '#0d2a30', 1.3); hill(k, 332, 44, '#081a20', 1); for (let i = 0; i < 17; i++) { const x = i * 12.6 + rnd(i, 1) * 8; pine(k, x, 366 + ridge(x, 44) * 0.4, 30 + rnd(i, 2) * 36, '#040c10'); } poly(k, [[0, 364], [W, 364], [W, H], [0, H]], lin(k, 0, 364, 0, H, '#0c2a30', '#03060a')); });
    add(c, () => { for (let i = 0; i < 16; i++) { const y = 368 + i * 3.2, w = 40 + 34 * Math.sin(t * 0.7 + i * 1.3); c.fillStyle = `rgba(110,255,190,${0.13 - i * 0.006})`; c.fillRect(100 + Math.sin(t * 0.4 + i) * 22 - w, y, w * 2, 1.3); } });
  },
  thunder: ({ c, t, keep }) => {
    const cyc = 5.6, k = Math.floor(t / cyc), p = t % cyc, hit = (at: number, len: number) => (p < at ? 0 : clamp(1 - (p - at) / len)), f = Math.max(hit(1.1, 0.5) * 0.9, hit(1.34, 0.9), hit(4.1, 0.6) * 0.5), side = rnd(k, 1);
    keep('bg', (q) => { sky(q, [0, '#0d0f1d'], [0.5, '#2a2c4a'], [0.75, '#4d4568'], [1, '#07070d']); });
    const lx = 40 + side * 120; glow(c, lx, 130, 190, '#b9a8ff', f * 0.85);
    const cloud = (y: number, n: number, r: number, col: string, salt: number, v: number) => { for (let i = 0; i < n; i++) { const x = ((rnd(i, salt) * 320 + t * v) % 320) - 60, yy = y + (rnd(i, salt + 1) - 0.5) * r; c.fillStyle = col; c.beginPath(); c.arc(x, yy, r * (0.55 + rnd(i, salt + 2) * 0.6), 0, TAU); c.fill(); } };
    c.fillStyle = '#1d1f35'; c.fillRect(0, 0, W, 96); cloud(112, 17, 34, '#2a2d4a', 11, 2.2); cloud(84, 17, 36, '#20223a', 21, 3.4); cloud(40, 18, 40, '#151728', 31, 5);
    glow(c, lx, 92, 84, '#e4dbff', f * 0.85);
    if (p > 1.08 && p < 2.2) { const bolt = (x: number, y: number, len: number, salt: number, w: number, a: number) => { const pts: Array<[number, number]> = [[x, y]]; for (let i = 0; i < 11; i++) { x += (rnd(i, salt) - 0.5) * 25; y += len / 11; pts.push([x, y]); if (w > 1.2 && (i === 3 || i === 6)) bolt(x, y, len * 0.42, salt + i * 9, w * 0.5, a * 0.8); } add(c, () => { line(c, pts, rgba('#8f7bff', a * 0.25), w * 7); line(c, pts, rgba('#cbbdff', a * 0.55), w * 2.6); }); line(c, pts, rgba('#ffffff', a), w); }; bolt(lx, 104, 226, 40 + k * 13, 2.2, Math.max(hit(1.1, 0.16), hit(1.34, 0.75))); }
    keep('land', (q) => { hill(q, 336, 51, '#15142a', 0.8); hill(q, 366, 54, '#0a0a16', 0.8); }); glow(c, lx, 338, 90, '#b9a8ff', f * 0.4, 0.3);
    c.strokeStyle = 'rgba(190,190,230,0.2)'; c.lineWidth = 0.7; c.beginPath(); for (let i = 0; i < 70; i++) { const q = (rnd(i, 61) + t * (1 + rnd(i, 62) * 0.5)) % 1, x = rnd(i, 63) * 250 - q * 46, y = 100 + q * 330; c.moveTo(x, y); c.lineTo(x - 2.6, y + 18); } c.stroke();
  },
  warp: ({ c, t, keep }) => {
    const x = 100, y = 150; keep('bg', (k) => { sky(k, [0, '#03040f'], [0.4, '#0d1440'], [1, '#020208']); glow(k, x, y, 210, '#3b4fd0', 0.55); glow(k, 40, 330, 130, '#7a3bb4', 0.35); });
    add(c, () => { c.lineCap = 'round'; for (let i = 0; i < 170; i++) { const a = rnd(i, 1) * TAU, q = (rnd(i, 2) + t * (0.14 + rnd(i, 3) * 0.26)) % 1, r0 = 8 + q ** 2.6 * 350, r1 = r0 + 2 + q ** 2 * 74, col = ['#ffffff', '#a9c4ff', GREEN, '#d8b8ff'][i % 9 === 0 ? 2 : i % 4 === 3 ? 3 : i % 4 === 1 ? 1 : 0]; c.strokeStyle = rgba(col, Math.min(1, q * 4) * 0.85); c.lineWidth = 0.4 + q * 1.9; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke(); } });
    for (let i = 0; i < 3; i++) { const q = (t * 0.16 + i / 3) % 1; c.strokeStyle = rgba('#a9c4ff', 0.3 * Math.sin(q * Math.PI)); c.lineWidth = 1 + q * 5; c.beginPath(); c.arc(x, y, 10 + q ** 2 * 300, 0, TAU); c.stroke(); }
    glow(c, x, y, 52 + 6 * breathe(t, 2), '#cfe0ff', 0.9); glow(c, x, y, 18, '#ffffff', 1);
  },
  molten: ({ c, t, keep }) => {
    c.fillStyle = '#ff8a2a'; c.fillRect(0, 0, W, H); for (let i = 0; i < 16; i++) glow(c, rnd(i, 1) * W + Math.sin(t * 0.4 + i) * 22, ((rnd(i, 2) * H + t * 9 * (0.5 + rnd(i, 3))) % (H + 120)) - 60, 60 + rnd(i, 4) * 50, i % 3 ? '#ffd65a' : '#ff3d10', 0.7);
    // Dark plates float on the light: a jittered grid, pulled in from its corners so the cracks glow.
    const n = 5, m = 10, cw = W / (n - 1), ch = H / (m - 1), P = (i: number, j: number): [number, number] => [(i - 0.5) * cw + (rnd(i * 37 + j, 5) - 0.5) * cw * 0.75 + Math.sin(t * 0.35 + i * 2 + j) * 2.2, (j - 0.5) * ch + (rnd(i * 41 + j, 6) - 0.5) * ch * 0.75 + Math.cos(t * 0.3 + i + j * 2) * 2.2];
    for (let j = 0; j < m; j++) for (let i = 0; i < n + 1; i++) { const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], cx = q.reduce((a, b) => a + b[0], 0) / 4, cy = q.reduce((a, b) => a + b[1], 0) / 4, pulse = 0.075 + 0.045 * breathe(t, 0.8, i * 2 + j * 3), s = (k: number) => q.map(([x, y]) => [mix(x, cx, k), mix(y, cy, k)] as [number, number]); poly(c, s(pulse), '#7a1d08'); poly(c, s(pulse + 0.05), '#33100a'); poly(c, s(pulse + 0.12), lin(c, cx - 26, cy - 26, cx + 26, cy + 26, '#2b1a17', '#130c0b', '#0c0807')); const w = s(pulse + 0.13); line(c, [w[3], w[0], w[1]], 'rgba(255,190,140,0.17)', 0.8); }
    for (let i = 0; i < 34; i++) { const p = (rnd(i, 7) + t * (0.05 + rnd(i, 8) * 0.09)) % 1; glow(c, rnd(i, 9) * W + Math.sin(t + i) * 8, H * (1 - p), 3.4, '#ffc36a', Math.sin(p * Math.PI) * 0.9); }
    keep('shade', (k) => { k.fillStyle = lin(k, 0, 0, 0, H, 'rgba(8,3,2,0.42)', 'rgba(8,3,2,0)', 'rgba(8,3,2,0.34)'); k.fillRect(0, 0, W, H); });
  },
  horizon: ({ c, t, keep }) => {
    const x = 100, y = 146, R = 37; keep('bg', (k) => { sky(k, [0, '#04030c'], [0.5, '#130c28'], [1, '#030208']); stars(k, 190, 220, 420); glow(k, 30, 300, 130, '#5a2f9a', 0.32); glow(k, 180, 60, 100, '#1f4a8a', 0.34); });
    twinkle(c, t, 16, 230, 400);
    c.save(); c.translate(x, y); c.rotate(-0.24);
    glow(c, 0, 0, 170, '#ff8a3a', 0.4, 0.62); glow(c, 0, 0, 100, '#ffd9a0', 0.34);
    const disk = (front: boolean) => add(c, () => { for (let i = 0; i < 30; i++) { const k = i / 29, r = R * (1.42 + k * 2.15), col = k < 0.2 ? '#fff4d6' : k < 0.5 ? '#ffc46a' : k < 0.78 ? '#ff7a34' : '#a8306a'; for (let s = 0; s < 3; s++) { const a0 = t * (1.5 - k * 0.95) + rnd(i, s + 1) * TAU, len = 1.1 + rnd(i, s + 5) * 1.3; c.strokeStyle = rgba(col, (0.7 - k * 0.5) * (0.5 + 0.5 * rnd(i, s + 9))); c.lineWidth = 2.5 - k * 0.9; const n = 14; let on = false; c.beginPath(); for (let q = 0; q <= n; q++) { const a = a0 + (q / n) * len, px = Math.cos(a) * r, py = Math.sin(a) * r * 0.2, vis = front ? Math.sin(a) >= -0.04 : Math.sin(a) <= 0.04; if (!vis) { on = false; continue; } if (on) c.lineTo(px, py); else c.moveTo(px, py); on = true; } c.stroke(); } } });
    disk(false);
    // Light from the far side of the disk, bent over the top and under the bottom.
    add(c, () => { for (let i = 0; i < 9; i++) { const r = R * (1.13 + i * 0.055), a = (0.6 - i * 0.055) * (0.85 + 0.15 * Math.sin(t * 2 + i)); c.strokeStyle = rgba(i < 3 ? '#fff4d6' : '#ff9e4a', a); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r, Math.PI * 1.02, Math.PI * 1.98); c.stroke(); c.strokeStyle = rgba('#ff9e4a', a * 0.42); c.beginPath(); c.arc(0, 0, r * 0.985, 0.1, Math.PI - 0.1); c.stroke(); } });
    c.fillStyle = '#000'; c.beginPath(); c.arc(0, 0, R * 1.08, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,244,214,0.95)'; c.lineWidth = 1.3; c.stroke(); disk(true); glow(c, -R * 1.9, 0, 54, '#ffe6b0', 0.5, 0.5); c.restore();
    for (let i = 0; i < 26; i++) { const q = (rnd(i, 21) + t * 0.05) % 1, a = rnd(i, 22) * TAU + q * 5, r = mix(200, 48, q ** 0.6); c.fillStyle = rgba('#ffe6c4', Math.sin(q * Math.PI)); c.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.72, 1.3, 1.3); }
  },
  nullcore: ({ c, t, keep }) => {
    const x = 100, y = 146; const paths = Array.from({ length: 22 }, (_, i) => { const s = i % 2 ? 1 : -1, r = Math.floor(i / 2), a = 62 + r * 7, up = r % 2 ? -1 : 1, y0 = y + up * (10 + r * 9); return [[x + s * 34, y + up * (r * 3.4)], [x + s * (40 + (r % 5) * 8), y + up * (r * 3.4)], [x + s * (46 + (r % 5) * 9), y0], [x + s * a, y0 + up * 14], [x + s * a, y0 + up * (90 + r * 14)], [x + s * (a + 14), y0 + up * (108 + r * 14)], [x + s * (a + 14), up > 0 ? 440 : -20]] as Array<[number, number]>; });
    keep('bg', (k) => { sky(k, [0, '#0b1a10'], [0.4, '#0a120c'], [1, '#040705']); for (let j = 0; j < 27; j++) for (let i = 0; i < 9; i++) { const px = i * 26 + (j % 2) * 13, py = j * 16; k.strokeStyle = `rgba(186,255,134,${0.035 + rnd(i * 31 + j, 1) * 0.05})`; k.lineWidth = 0.7; k.beginPath(); for (let q = 0; q < 6; q++) k.lineTo(px + Math.cos((q * TAU) / 6) * 8.6, py + Math.sin((q * TAU) / 6) * 8.6); k.closePath(); k.stroke(); } for (const p of paths) { line(k, p, 'rgba(0,0,0,0.7)', 3.4); line(k, p, 'rgba(120,190,84,0.36)', 1.2); const [ex, ey] = p[3]; k.fillStyle = '#8fd45f'; k.beginPath(); k.arc(ex, ey, 1.8, 0, TAU); k.fill(); } });
    const beat = Math.max(0, 1 - ((t % 2.4) / 1.3)) ** 2; glow(c, x, y, 150 + beat * 30, '#7fe03a', 0.42 + beat * 0.3);
    paths.forEach((p, i) => { const L = p.slice(1).reduce((a, q, j) => a + Math.hypot(q[0] - p[j][0], q[1] - p[j][1]), 0), d0 = ((t % 2.4) / 2.4 + rnd(i, 2) * 0.12) * (L + 90); for (let q = 0; q < 9; q++) { let d = d0 - q * 5; if (d < 0 || d > L) continue; for (let j = 1; j < p.length; j++) { const s = Math.hypot(p[j][0] - p[j - 1][0], p[j][1] - p[j - 1][1]); if (d <= s) { const k = d / s; glow(c, mix(p[j - 1][0], p[j][0], k), mix(p[j - 1][1], p[j][1], k), 7 - q * 0.45, '#d8ffb0', 0.85 - q * 0.09); break; } d -= s; } } });
    for (const [r, n, w, v, a] of [[58, 3, 2.2, 0.5, 0.9], [51, 24, 3.4, -0.3, 0.45], [66, 2, 1, -0.8, 0.8], [40, 5, 1.4, 1.1, 0.7]] as const) { c.strokeStyle = rgba(GREEN, a); c.lineWidth = w; for (let i = 0; i < n; i++) { const a0 = t * v + (i / n) * TAU; c.beginPath(); c.arc(x, y, r, a0, a0 + (TAU / n) * 0.62); c.stroke(); } }
    c.fillStyle = '#0a120c'; c.beginPath(); c.arc(x, y, 33, 0, TAU); c.fill(); c.strokeStyle = rgba(GREEN, 0.5); c.lineWidth = 1; c.stroke();
    const flick = 0.86 + 0.14 * Math.sin(t * 23) * (rnd(Math.floor(t * 9), 3) > 0.8 ? 1 : 0); glow(c, x, y, 56 + beat * 18, GREEN, 0.75 * flick); c.fillStyle = rgba('#f0ffe2', flick); mark(c, x, y, 18); c.fill();
    const wv = t % 2.4; if (wv < 1.4) { c.strokeStyle = rgba(GREEN, 0.5 * (1 - wv / 1.4)); c.lineWidth = 2; c.beginPath(); c.arc(x, y, 60 + seg(wv, 0, 1.4) * 170, 0, TAU); c.stroke(); }
  },
  liquidgold: ({ c, t, keep }) => {
    keep('bg', (k) => sky(k, [0, '#5e4218'], [0.5, '#2c1d08'], [1, '#0d0803']));
    // Folded metal: each sheet has a bright lip where it catches the light.
    for (let k = 0; k < 9; k++) {
      const base = -34 + k * 54, f = (x: number) => base + Math.sin(x * 0.019 + t * 0.42 + k * 1.3) * 25 + Math.sin(x * 0.043 - t * 0.33 + k * 2.7) * 11 + x * 0.1;
      const g = c.createLinearGradient(0, base - 22, 0, base + 92), s = 0.5 + 0.5 * Math.sin(t * 0.5 + k * 1.9); g.addColorStop(0, '#fff6cf'); g.addColorStop(0.09, '#ffe08a'); g.addColorStop(0.3, '#d9a63f'); g.addColorStop(0.58, s > 0.5 ? '#8f631d' : '#7d5518'); g.addColorStop(1, '#3c2608');
      c.fillStyle = 'rgba(30,16,2,0.42)'; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x) - 7); c.lineTo(W, H); c.fill();
      c.fillStyle = g; c.beginPath(); c.moveTo(0, H + 40); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x)); c.lineTo(W, H + 40); c.fill();
      c.strokeStyle = 'rgba(255,253,235,0.92)'; c.lineWidth = 1.5; c.beginPath(); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x) + 1); c.stroke();
      const gx = ((t * 0.13 + k * 0.37) % 1.4) * 260 - 40; glow(c, gx, f(gx) + 7, 36, '#fffbe0', 0.75, 0.4);
      c.strokeStyle = 'rgba(255,236,170,0.3)'; c.lineWidth = 2.4; c.beginPath(); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x) + 15 + Math.sin(x * 0.05 + t * 0.6 + k) * 4); c.stroke();
    }
    for (let i = 0; i < 26; i++) { const a = Math.max(0, Math.sin(t * (0.8 + rnd(i, 1)) + i * 2.3)) ** 6; if (a > 0.05) { const px = rnd(i, 2) * W, py = rnd(i, 3) * H, r = 6 + rnd(i, 4) * 7; glow(c, px, py, r, '#fffbe0', a); add(c, () => { c.fillStyle = rgba('#ffffff', a); c.fillRect(px - r, py - 0.35, r * 2, 0.7); c.fillRect(px - 0.35, py - r, 0.7, r * 2); }); } }
  },
};

/** Names and numbers sit on the lower half of a banner, so every one ends in the same quiet shade. */
export function finishSheet(c: Ctx) { const g = c.createLinearGradient(0, H * 0.42, 0, H); g.addColorStop(0, 'rgba(5,8,6,0)'); g.addColorStop(0.45, 'rgba(5,8,6,0.5)'); g.addColorStop(1, 'rgba(5,8,6,0.78)'); c.fillStyle = g; c.fillRect(0, H * 0.42, W, H); }
/** The second that shows an animated banner at its best when it stands still. */
export const STILL_AT = 1.42;

/** The colour a chest banner throws on the room it hangs in. */
export const LOOT_LIGHT: Record<LootBannerId, string> = {
  slate: '#b9c9c0', firstchart: '#a6e87a', blueprint: '#7ab8f0', dunes: '#e09a78', contour: '#a6e87a', monolith: '#a8f08a', skyline: '#c08ad0', marble: '#e8c878', pines: '#9ad8c0', tape: '#a6f070', nightrain: '#7a9ae0',
  glass: '#e8c08a', summit: '#f0b08a', vaultdoor: '#d8c08a', tide: '#8ab8f0', forge: '#ff9a50', fireflies: '#a8e8a0', gilded: '#f0d080', crystal: '#c08aff', northern: '#70e8b8', thunder: '#a89af0', warp: '#8aa8ff', molten: '#ff8a40', horizon: '#ffa868', nullcore: '#a6f070', liquidgold: '#ffd870',
};

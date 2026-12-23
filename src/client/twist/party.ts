import type { TwistId } from '../../core/match/twists';
import { add, back, body, bounce, burst, clamp, glow, in3, inOut, mix, motes, out3, portrait, pulse, rays, rgba, ring, rnd, seg, shock, TAU, wash } from '../finish/engine';
import { all, ambience, at, candles, ME, mid, poly, sky, stars, text, type Crowd, type Draw, type Seat } from './kit';

/** The scenario intros added in 0.3.41. Same rules as scenes.ts: pure functions of time, everyone takes part, no flashing. */
export type PartyId = Extract<TwistId, 'last_minute' | 'popcorn' | 'disco_fever' | 'musical_chairs' | 'robin_hood' | 'coin_flip' | 'tug_of_war' | 'zombie_coin' | 'rug_pull' | 'pinata' | 'twin_rockets' | 'one_in_a_million'>;

type C = CanvasRenderingContext2D;
const headroom = (s: Crowd) => Math.min(...s.seats.map((p) => p.y)) - s.S * 0.5;
const jig = (t: number, f: number, i: number) => Math.sin(t * f + i * 2.4);

/** A gold coin seen from the front (`turn` 1) or turned side-on (0), with a mark on it. */
function coin(c: C, x: number, y: number, r: number, turn: number, mark: string, face = '#f3c64d', rim = '#8a5f14', ink = '#6b4708') {
  const k = Math.max(0.06, Math.abs(turn));
  c.save(); c.translate(x, y); c.scale(k, 1);
  c.fillStyle = rim; c.beginPath(); c.arc(r * 0.1 * Math.sign(turn || 1) * (1 - k) * 2, 0, r, 0, TAU); c.fill();
  const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#fff3c2'); g.addColorStop(0.35, face); g.addColorStop(1, rim);
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
  c.strokeStyle = rgba(ink, 0.55); c.lineWidth = r * 0.05; c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); c.stroke();
  if (k > 0.2) text(c, mark, 0, r * 0.05, r * 0.95, ink);
  c.restore();
}
/** One popped kernel: a lump of soft circles. */
function puff(c: C, x: number, y: number, r: number, rot: number, a: number) {
  if (a <= 0) return;
  c.save(); c.globalAlpha *= a; c.translate(x, y); c.rotate(rot);
  for (const [dx, dy, q, col] of [[0, 0.32, 0.62, '#e2b45a'], [-0.46, -0.08, 0.56, '#f6e7bd'], [0.46, -0.04, 0.54, '#f3dfae'], [0, -0.42, 0.58, '#fff7de'], [0.06, 0.02, 0.5, '#fffaf0']] as const) { c.fillStyle = col; c.beginPath(); c.arc(dx * r, dy * r, q * r, 0, TAU); c.fill(); }
  c.restore();
}
/** Paper bits and streamers falling through the whole screen, from second `from`. */
function confetti(s: Crowd, from: number, n: number, colors: string[], a = 1) {
  const { c, w, h, S, t } = s, q = t - from; if (q <= 0) return;
  for (let i = 0; i < n; i++) {
    const v = 0.35 + rnd(i, 31) * 0.4, y = -S * 0.4 - rnd(i, 32) * h * 0.5 + q * h * v, x = rnd(i, 33) * w + Math.sin(q * 3 + i) * S * 0.25; if (y > h + S) continue;
    c.save(); c.globalAlpha *= a; c.translate(x, y); c.rotate(q * (rnd(i, 34) - 0.5) * 9 + i); c.scale(1, Math.cos(q * 7 + i)); c.fillStyle = colors[i % colors.length]; c.fillRect(-S * 0.05, -S * 0.03, S * 0.1, S * 0.06); c.restore();
  }
}
function note(c: C, x: number, y: number, r: number, color: string, a: number, twin: boolean) {
  if (a <= 0) return;
  c.save(); c.globalAlpha *= a; c.translate(x, y); c.fillStyle = c.strokeStyle = color; c.lineWidth = r * 0.16;
  for (const dx of twin ? [-0.45, 0.45] : [0]) { c.beginPath(); c.ellipse(dx * r, r * 0.5, r * 0.26, r * 0.19, -0.35, 0, TAU); c.fill(); c.beginPath(); c.moveTo(dx * r + r * 0.22, r * 0.45); c.lineTo(dx * r + r * 0.22, -r * 0.5); c.stroke(); }
  if (twin) { c.lineWidth = r * 0.24; c.beginPath(); c.moveTo(-r * 0.3, -r * 0.45); c.lineTo(r * 0.74, -r * 0.45); c.stroke(); } else { c.beginPath(); c.moveTo(r * 0.22, -r * 0.5); c.quadraticCurveTo(r * 0.65, -r * 0.25, r * 0.45, r * 0.1); c.stroke(); }
  c.restore();
}

// ---------- props ----------
function clock(c: C, x: number, y: number, r: number, hand: number, main: string, alarm: number) {
  glow(c, x, y, r * 2, alarm > 0 ? '#ff5a5a' : main, 0.25 + 0.35 * alarm);
  c.fillStyle = 'rgba(10,15,12,0.92)'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = main; c.lineWidth = r * 0.05; c.stroke();
  // The last minute is marked in red.
  c.fillStyle = rgba('#ff5a5a', 0.35 + 0.35 * alarm); c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 0.92, -Math.PI / 2 - 0.55, -Math.PI / 2); c.closePath(); c.fill();
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, q = i % 5 ? 0.93 : 0.84; c.strokeStyle = rgba(main, i % 5 ? 0.4 : 0.95); c.lineWidth = r * (i % 5 ? 0.012 : 0.03); c.beginPath(); c.moveTo(x + Math.cos(a) * r * q, y + Math.sin(a) * r * q); c.lineTo(x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97); c.stroke(); }
  c.lineCap = 'round';
  for (const [len, wd, a, col] of [[0.5, 0.06, hand / 12, main], [0.8, 0.035, hand, '#ff5a5a']] as const) { c.strokeStyle = col; c.lineWidth = r * wd; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(a) * r * len, y - Math.cos(a) * r * len); c.stroke(); }
  c.fillStyle = main; c.beginPath(); c.arc(x, y, r * 0.06, 0, TAU); c.fill();
}
function chair(c: C, x: number, y: number, S: number, color: string, a: number) {
  if (a <= 0) return;
  c.save(); c.globalAlpha *= a; c.translate(x, y); c.lineJoin = 'round';
  c.fillStyle = '#2a1c10'; for (const d of [-0.42, 0.34]) c.fillRect(d * S, S * 0.5, S * 0.08, S * 0.34);
  c.fillStyle = rgba(color, 0.95); c.beginPath(); c.roundRect(-S * 0.56, -S * 0.74, S * 1.12, S * 1.24, S * 0.16); c.fill(); c.fillStyle = 'rgba(8,12,10,0.55)'; c.beginPath(); c.roundRect(-S * 0.46, -S * 0.64, S * 0.92, S * 0.9, S * 0.1); c.fill();
  c.fillStyle = color; c.beginPath(); c.roundRect(-S * 0.6, S * 0.42, S * 1.2, S * 0.15, S * 0.06); c.fill(); c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(-S * 0.54, S * 0.44, S * 1.08, S * 0.03);
  c.restore();
}
/** A green hat with a feather, sitting on top of a tile centred at (0, 0). */
function hat(c: C, S: number) {
  c.fillStyle = '#d9483b'; c.beginPath(); c.moveTo(S * 0.16, -S * 0.6); c.quadraticCurveTo(S * 0.5, -S * 1.02, S * 0.78, -S * 0.98); c.quadraticCurveTo(S * 0.52, -S * 0.72, S * 0.24, -S * 0.52); c.closePath(); c.fill();
  c.fillStyle = '#2f7d43'; c.beginPath(); c.moveTo(-S * 0.66, -S * 0.4); c.quadraticCurveTo(-S * 0.3, -S * 0.52, -S * 0.34, -S * 0.66); c.quadraticCurveTo(0, -S * 0.98, S * 0.36, -S * 0.62); c.lineTo(S * 0.76, -S * 0.44); c.quadraticCurveTo(0, -S * 0.32, -S * 0.66, -S * 0.4); c.closePath(); c.fill();
  c.fillStyle = '#1b4f2a'; c.beginPath(); c.moveTo(-S * 0.38, -S * 0.52); c.quadraticCurveTo(0, -S * 0.66, S * 0.4, -S * 0.56); c.lineTo(S * 0.42, -S * 0.46); c.quadraticCurveTo(0, -S * 0.52, -S * 0.4, -S * 0.44); c.closePath(); c.fill();
}
function grave(c: C, x: number, y: number, S: number, i: number) {
  c.save(); c.translate(x, y); c.rotate((rnd(i, 4) - 0.5) * 0.16);
  c.fillStyle = '#39423e'; c.beginPath(); c.moveTo(-S * 0.62, 0); c.lineTo(-S * 0.62, -S * 0.95); c.quadraticCurveTo(-S * 0.6, -S * 1.5, 0, -S * 1.5); c.quadraticCurveTo(S * 0.6, -S * 1.5, S * 0.62, -S * 0.95); c.lineTo(S * 0.62, 0); c.closePath(); c.fill();
  c.strokeStyle = '#66736c'; c.lineWidth = S * 0.035; c.stroke(); c.strokeStyle = 'rgba(10,14,12,0.6)'; c.lineWidth = S * 0.02; c.beginPath(); c.moveTo(S * 0.3, -S * 1.35); c.lineTo(S * 0.16, -S * 1.1); c.lineTo(S * 0.3, -S * 0.92); c.stroke();
  text(c, 'RIP', 0, -S * 1.16, S * 0.32, '#8d9b93'); c.restore();
}
function tree(c: C, x: number, y: number, H: number, col: string) { c.fillStyle = col; c.fillRect(x - H * 0.03, y - H * 0.3, H * 0.06, H * 0.3); for (let k = 0; k < 4; k++) poly3(c, x, y - H * (0.16 + k * 0.2), H * (0.3 - k * 0.055), H * 0.36); }
function poly3(c: C, x: number, y: number, half: number, up: number) { c.beginPath(); c.moveTo(x - half, y); c.lineTo(x, y - up); c.lineTo(x + half, y); c.closePath(); c.fill(); }
/** A rocket pointing up, `u` tall, centred on (0, 0). */
function rocket(c: C, u: number, stripe: string) {
  c.fillStyle = stripe; poly(c, [[-u * 0.12, u * 0.2], [-u * 0.27, u * 0.52], [-u * 0.1, u * 0.44]]); c.fill(); poly(c, [[u * 0.12, u * 0.2], [u * 0.27, u * 0.52], [u * 0.1, u * 0.44]]); c.fill();
  const g = c.createLinearGradient(-u * 0.17, 0, u * 0.17, 0); g.addColorStop(0, '#fbfdff'); g.addColorStop(0.6, '#cfd6e2'); g.addColorStop(1, '#7f889c'); c.fillStyle = g;
  c.beginPath(); c.moveTo(0, -u * 0.55); c.bezierCurveTo(u * 0.2, -u * 0.32, u * 0.2, u * 0.2, u * 0.12, u * 0.46); c.lineTo(-u * 0.12, u * 0.46); c.bezierCurveTo(-u * 0.2, u * 0.2, -u * 0.2, -u * 0.32, 0, -u * 0.55); c.fill();
  c.fillStyle = stripe; c.beginPath(); c.moveTo(0, -u * 0.55); c.bezierCurveTo(u * 0.1, -u * 0.44, u * 0.13, -u * 0.36, u * 0.145, -u * 0.28); c.lineTo(-u * 0.145, -u * 0.28); c.bezierCurveTo(-u * 0.13, -u * 0.36, -u * 0.1, -u * 0.44, 0, -u * 0.55); c.fill(); c.fillRect(-u * 0.13, u * 0.34, u * 0.26, u * 0.05);
  c.fillStyle = '#26324a'; c.beginPath(); c.arc(0, -u * 0.12, u * 0.075, 0, TAU); c.fill(); c.strokeStyle = '#9fe8ff'; c.lineWidth = u * 0.018; c.stroke();
}
/** A donkey made of paper strips, hanging at (0, 0). */
function donkey(c: C, u: number, P: string[]) {
  const strip = (x: number, y: number, wd: number, ht: number, rot = 0) => { c.save(); c.translate(x * u, y * u); c.rotate(rot); const n = Math.max(3, Math.round(ht * 12)); for (let k = 0; k < n; k++) { c.fillStyle = P[k % P.length]; const y0 = -ht * u / 2 + (k * ht * u) / n; c.fillRect(-wd * u / 2, y0, wd * u, (ht * u) / n + 0.6); c.fillStyle = 'rgba(0,0,0,0.14)'; for (let q = 0; q < 6; q++) c.fillRect(-wd * u / 2 + ((q + 0.5) * wd * u) / 6, y0 + (ht * u) / n * 0.5, u * 0.012, (ht * u) / n * 0.5); } c.restore(); };
  for (const x of [-0.36, -0.2, 0.2, 0.36]) strip(x, 0.42, 0.12, 0.42);
  strip(0, 0.05, 0.98, 0.46); strip(0.52, -0.24, 0.24, 0.5, 0.45); strip(0.74, -0.42, 0.42, 0.24, 0.25); strip(0.52, -0.66, 0.09, 0.3, -0.15); strip(0.66, -0.66, 0.09, 0.3, 0.2); strip(-0.55, 0.12, 0.07, 0.42, 0.35);
  c.fillStyle = '#101410'; c.beginPath(); c.arc(u * 0.74, -u * 0.46, u * 0.035, 0, TAU); c.fill();
}

const CANDY = ['#ff5f7e', '#ffd45c', '#5ad1ff', '#7bed8a', '#c78bff'];

export const PARTY: Record<PartyId, Draw> = {
  last_minute(s) {
    const { c, w, h, t, S } = s, ring0 = 1.25, wild = seg(t, ring0, ring0 + 0.25), R = '#ff5a5a', cy = mix(headroom(s) + S * 0.2, headroom(s) + S * 0.3, 0.5), r = S * 1.15;
    ambience(s, 0.25 + 0.35 * wild);
    c.save(); c.translate(jig(t, 47, 0) * S * 0.03 * wild, jig(t, 53, 1) * S * 0.03 * wild);
    // Two warning lights turn slowly once the alarm goes.
    if (wild) for (const side of [-1, 1]) { const x = s.x + side * w * 0.44, a = t * 4.2 * side; add(c, () => { const g = c.createRadialGradient(x, h * 0.5, 0, x, h * 0.5, w * 0.5); g.addColorStop(0, rgba(R, 0.34 * wild)); g.addColorStop(1, rgba(R, 0)); c.fillStyle = g; for (const o of [0, Math.PI]) { poly(c, [[x, h * 0.5], [x + Math.cos(a + o - 0.2) * w, h * 0.5 + Math.sin(a + o - 0.2) * w], [x + Math.cos(a + o + 0.2) * w, h * 0.5 + Math.sin(a + o + 0.2) * w]]); c.fill(); } }); }
    if (wild) { candles(s, 1, s.tone[0], 0.2 * wild, 6); candles(s, -1, s.tone[1], 0.2 * wild, 5); }
    clock(c, s.x + jig(t, 61, 3) * S * 0.05 * wild, cy, r, -0.9 + Math.floor(t * 4) * 0.09 * (1 - wild) + wild * (t - ring0) * 15, s.main, wild);
    // Bells and hammer.
    for (const d of [-1, 1]) { c.fillStyle = s.main; c.save(); c.translate(s.x + d * r * 0.6, cy - r * 0.86); c.rotate(d * 0.6 + jig(t, 60, d) * 0.2 * wild); c.beginPath(); c.arc(0, 0, r * 0.24, Math.PI, 0); c.fill(); c.restore(); }
    // Asleep on their feet, then everyone panics.
    all(s, (i, p) => {
      const nod = Math.sin(t * 2 + i * 0.7) * 0.06, run = wild * Math.sin(t * (7 + rnd(i, 2) * 4) + i * 2);
      return { rot: (0.2 + nod) * (i % 2 ? 1 : -1) * (1 - wild) + run * 0.22, dy: 0.08 * (1 - wild) - wild * Math.abs(Math.sin(t * 13 + i)) * 0.28 - 0.5 * Math.sin(seg(t, ring0, ring0 + 0.4) * Math.PI), dx: run * 0.5, sy: 1 - 0.04 * (1 - wild), grey: 0.55 * (1 - wild), edge: p.me ? ME : s.main };
    });
    s.seats.forEach((p, i) => { for (let k = 0; k < 2; k++) { const q = (t * 0.6 + k * 0.5 + rnd(i, 6)) % 1; text(c, 'z', p.x + S * (0.35 + q * 0.35), p.y - S * (0.5 + q * 0.55), S * (0.16 + q * 0.2), '#aebfe0', Math.sin(q * Math.PI) * (1 - wild)); } if (t > ring0) text(c, '!', p.x, p.y - S * (0.8 + 0.12 * Math.abs(jig(t, 9, i))), S * 0.42 * back(seg(t, ring0, ring0 + 0.2)), R, wild); });
    // Papers thrown everywhere.
    for (let i = 0; i < 46; i++) { const q = t - ring0 - rnd(i, 11) * 0.5; if (q < 0) continue; const x = rnd(i, 12) * w + (rnd(i, 13) - 0.5) * S * 4 * q, y = s.ground - S * (5.2 * q * (0.6 + rnd(i, 14) * 0.6)) + S * 2.9 * q * q; c.save(); c.translate(x, y); c.rotate(q * 6 * (rnd(i, 15) - 0.5) + i); c.scale(1, Math.cos(q * 8 + i)); c.fillStyle = i % 4 ? '#e9efe9' : i % 8 ? s.tone[0] : s.tone[1]; c.fillRect(-S * 0.1, -S * 0.13, S * 0.2, S * 0.26); c.restore(); }
    c.restore();
  },

  popcorn(s) {
    const { c, w, h, t, S } = s, G = s.tone[0];
    ambience(s, 0.5); glow(c, s.x, s.ground + S * 0.2, w * 0.5, '#ffb347', 0.35 * seg(t, 0, 0.6), 0.35);
    const heat = seg(t, 0, 0.6), popAt = (i: number) => 0.55 + (rnd(i, 1) * 0.5 + (i / s.seats.length) * 0.5) * 1.15;
    // Loose kernels flying up from the tubs, more and more of them.
    for (let i = 0; i < 90; i++) {
      const a = 0.35 + Math.sqrt(rnd(i, 3)) * 2.3, q = t - a; if (q < 0 || q > 1.5) continue;
      const p = s.seats[i % s.seats.length], x = p.x + (rnd(i, 4) - 0.5) * S * 3.6 * q, y = p.y + S * 0.2 - S * (3.4 + rnd(i, 5) * 2.4) * q + S * 4.1 * q * q;
      puff(c, x, y, S * (0.09 + rnd(i, 6) * 0.07) * back(seg(q, 0, 0.12)), q * 5 + i, 1 - seg(q, 1.2, 1.5));
    }
    const pose = (i: number) => { const k = t - popAt(i); if (k < 0) return { dy: 0.44 + jig(t, 40, i) * 0.02 * heat, sy: 0.72, sx: 0.9, tint: '#e2a63c', tintA: 0.5 * heat, edge: '#e2b45a' }; const hop = Math.abs(Math.sin(Math.min(k, 1.5) * 4.2)) * Math.exp(-k * 1.3); return { dy: -0.14 - hop * 1.05, rot: Math.sin(k * 7 + i) * 0.4 * Math.exp(-k * 1.6), size: 0.8 + 0.2 * back(seg(k, 0, 0.18)), edge: s.main }; };
    s.seats.forEach((p, i) => {
      const q = pose(i); portrait(at(s, p), { ...q, y: p.y + q.dy * S, edge: p.me ? ME : q.edge });
      // A striped tub in front of everyone.
      const top = p.y + S * 0.28, bot = p.y + S * 0.98; for (let k = 0; k < 6; k++) { const u0 = -0.6 + k * 0.2, u1 = u0 + 0.2; c.fillStyle = k % 2 ? '#f7f3e8' : '#d8433f'; poly(c, [[p.x + u0 * S, top], [p.x + u1 * S, top], [p.x + u1 * S * 0.8, bot], [p.x + u0 * S * 0.8, bot]]); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(p.x - S * 0.6, top, S * 1.2, S * 0.05);
      for (let k = 0; k < 7; k++) puff(c, p.x + (k - 3) * S * 0.17, top - S * 0.02 + (rnd(i * 7 + k, 8) - 0.5) * S * 0.1, S * 0.12 * seg(t, popAt(i) - 0.1, popAt(i) + 0.2), k + i, 1);
      burst(at(s, p), popAt(i), 18, ['#fff7de', '#ffd98a', G], { reach: 1.5, salt: i * 5, from: -Math.PI / 2, spread: 2.6 });
      const k = seg(t, popAt(i), popAt(i) + 0.14), side = i % 2 ? 1 : -1; text(c, 'POP', p.x + side * S * 0.2, p.y - S * (1.15 + seg(t, popAt(i), popAt(i) + 0.8) * 0.35), S * 0.28 * back(k), i % 3 ? '#fff3cf' : G, k * (1 - seg(t, popAt(i) + 0.5, popAt(i) + 0.8)));
    });
    if (h > 0) motes(mid(s), 30, '#ffdf9a', { up: 0.08, a: 0.5 });
  },

  disco_fever(s) {
    const { c, w, h, t, S } = s, P = ['#ff5fa8', '#ffd45c', '#4fd6ff', s.tone[0], '#b57bff'], on = seg(t, 0, 0.5), bpm = 5.2, beat = t * bpm / TAU * 2, hit = 1 - (beat % 1), step = Math.floor(beat);
    ambience(s, 0.3);
    // A lit floor in perspective; the tiles change colour on the beat.
    const hy = s.y - S * 0.1, rows = 7, cols = 14; for (let r = 0; r < rows; r++) { const k0 = (r / rows) ** 1.6, k1 = ((r + 1) / rows) ** 1.6, y0 = mix(hy, h, k0), y1 = mix(hy, h, k1), W0 = w * mix(0.62, 1.7, k0), W1 = w * mix(0.62, 1.7, k1); for (let q = 0; q < cols; q++) { const id = r * cols + q, lit = rnd(id, step % 97) > 0.45; c.fillStyle = rgba(P[(id * 3 + step) % P.length], on * (lit ? 0.18 + 0.3 * hit : 0.05) * (0.35 + 0.65 * k1)); poly(c, [[s.x - W0 / 2 + (q / cols) * W0, y0], [s.x - W0 / 2 + ((q + 1) / cols) * W0 - 1.5, y0], [s.x - W1 / 2 + ((q + 1) / cols) * W1 - 2, y1 - 2], [s.x - W1 / 2 + (q / cols) * W1, y1 - 2]]); c.fill(); } }
    // The market as an equaliser behind the dancers.
    const n = 34; for (let i = 0; i < n; i++) { const v = 0.25 + 0.75 * Math.abs(Math.sin(t * bpm + i * 0.55) * Math.cos(i * 1.7 + step)), H = S * 1.5 * v * on, x = w * 0.04 + (i / n) * w * 0.92; c.fillStyle = rgba(P[i % P.length], 0.3); c.fillRect(x, hy - H, (w * 0.92) / n - 3, H); }
    // Two mirror balls come down on their cables.
    for (const side of [-1, 1]) {
      const x = s.x + side * w * 0.4, y = mix(-S, h * (w < h ? 0.09 : 0.27), out3(seg(t, 0, 0.7))), r = S * (w < h ? 0.5 : 0.62);
      c.strokeStyle = '#8b98a6'; c.lineWidth = S * 0.02; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, y); c.stroke();
      add(c, () => { for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + t * 0.8 * side, L = w * 0.62; const g = c.createRadialGradient(x, y, r, x, y, L); g.addColorStop(0, rgba(P[i % 5], 0.22 * on)); g.addColorStop(1, rgba(P[i % 5], 0)); c.fillStyle = g; poly(c, [[x, y], [x + Math.cos(a - 0.05) * L, y + Math.sin(a - 0.05) * L], [x + Math.cos(a + 0.05) * L, y + Math.sin(a + 0.05) * L]]); c.fill(); } });
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); c.fillStyle = '#39424f'; c.fillRect(x - r, y - r, r * 2, r * 2);
      for (let j = -5; j < 5; j++) { const la = ((j + 0.5) / 10) * Math.PI, ry = Math.cos(la) * r; for (let i = 0; i < 12; i++) { const lo = ((i / 12 + 9 + t * 0.12 * side) % 1) * Math.PI - Math.PI / 2, lx = Math.sin(lo) * ry, wd = (Math.cos(lo) * ry * Math.PI) / 12; c.fillStyle = rgba(rnd(i * 13 + j, step % 31) > 0.7 ? '#ffffff' : P[(i + j + 20) % 5], 0.3 + 0.6 * rnd(i * 7 + j, 2)); c.fillRect(x + lx - wd / 2, y + Math.sin(la) * r - r * 0.09, Math.max(0.5, wd - 1), r * 0.17); } }
      c.restore(); glow(c, x - r * 0.3, y - r * 0.35, r * 0.8, '#ffffff', 0.35);
    }
    // One dance, everyone in step: slide, slide, turn, point.
    const move = Math.floor(beat / 2) % 4, k = (beat / 2) % 1, e = inOut(clamp(k * 1.4));
    all(s, (i, p) => { const bob = Math.abs(Math.sin(t * bpm)) * 0.12, side = i % 2 ? 1 : -1, dx = move === 0 ? e * 0.22 : move === 1 ? 0.22 - e * 0.44 : move === 2 ? -0.22 + e * 0.22 : 0; return { dx: dx * on, dy: -bob * on - (move === 3 ? Math.sin(k * Math.PI) * 0.35 : 0), sx: move === 2 ? Math.cos(e * TAU) || 0.02 : 1, rot: (move === 3 ? side * 0.22 * Math.sin(k * Math.PI) : Math.sin(t * bpm) * 0.09) * on, tint: P[(i + step) % 5], tintA: 0.16 * hit * on, edge: p.me ? ME : P[(i + step) % 5] }; });
  },

  musical_chairs(s) {
    const { c, w, t, S } = s, stop = 1.95, k = inOut(seg(t, stop, stop + 0.28)), n = s.seats.length, P = CANDY, spin = t < stop ? t * 2.1 + Math.sin(t * 5) * 0.1 : stop * 2.1 + Math.sin(stop * 5) * 0.1;
    ambience(s, 0.45); glow(c, s.x, s.ground + S * 0.2, w * 0.42, '#ffdf9a', 0.35 * seg(t, 0, 0.4), 0.22);
    // Somebody never finds a chair, and it is not you.
    const odd = s.seats.reduce((best, p, i) => (!p.me && (best < 0 || rnd(i, 77) > rnd(best, 77)) ? i : best), -1);
    // A spotlight that swings with the music, then freezes.
    add(c, () => { for (const d of [-1, 1]) { const x = s.x + d * w * 0.3, a = Math.sin(Math.min(t, stop) * 2.2 + d) * 0.35 * -d, L = s.h * 1.2, g = c.createLinearGradient(x, 0, x + Math.sin(a) * L, L); g.addColorStop(0, rgba(d < 0 ? '#ff9ad0' : '#8fd8ff', 0.26)); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; poly(c, [[x - 3, 0], [x + 3, 0], [x + Math.sin(a + 0.16) * L, L], [x + Math.sin(a - 0.16) * L, L]]); c.fill(); } });
    s.seats.forEach((p, i) => { if (i !== odd) chair(c, p.x, p.y + (1 - back(seg(t, 0.05 + i * 0.04, 0.35 + i * 0.04))) * S, S, P[i % 5], seg(t, 0.05 + i * 0.04, 0.2 + i * 0.04)); });
    // Everyone runs round the chairs; whoever is further back is drawn first.
    const rx = Math.min(w * 0.45, (n > 1 ? Math.abs(s.seats[n - 1].x - s.seats[0].x) / 2 : S) + S * 0.9), go = inOut(seg(t, 0.3, 0.75));
    const spot = (i: number) => { const a = (i / n) * TAU + spin * 1.6 - 1; return { x: s.x + Math.cos(a) * rx, y: s.y + Math.sin(a) * S * 0.62 - Math.abs(Math.sin(t * 12 + i)) * S * 0.12, z: Math.sin(a), lean: -Math.sin(a) * 0.16 }; };
    const order = s.seats.map((p, i) => ({ p, i, o: spot(i) })).sort((a, b) => (k > 0.5 ? a.i - b.i : a.o.z - b.o.z));
    for (const { p, i, o } of order) {
      const lost = i === odd, x = mix(mix(p.x, o.x, go), p.x, k), y = mix(mix(p.y, o.y, go), p.y, k), fall = lost ? bounce(seg(t, stop + 0.25, stop + 0.75)) : 0, sit = lost ? 0 : Math.sin(seg(t, stop + 0.2, stop + 0.45) * Math.PI);
      portrait(at(s, p), { x, y: y + (lost ? fall * S * 0.42 : sit * S * 0.08), rot: o.lean * go * (1 - k) + fall * 1.45, sy: 1 - sit * 0.14, size: mix(1, 0.86 + 0.16 * (o.z + 1) / 2, go * (1 - k)), grey: fall * 0.6, edge: p.me ? ME : lost && k ? '#ff5a5a' : s.main });
      if (lost && fall > 0.5) for (let q = 0; q < 4; q++) { const a = t * 5 + q * (TAU / 4); text(c, '★', p.x + Math.cos(a) * S * 0.55, p.y - S * 0.35 + Math.sin(a) * S * 0.14, S * 0.2, '#ffe07a', fall); }
    }
    for (let i = 0; i < 16; i++) { const q = (rnd(i, 1) + t * 0.32) % 1; note(c, w * (0.04 + 0.92 * rnd(i, 2)) + Math.sin(t * 3 + i) * S * 0.12, s.h * (1.02 - q * 0.62), S * (0.2 + rnd(i, 3) * 0.14), P[i % 5], Math.sin(q * Math.PI) * (1 - seg(t, stop, stop + 0.12)) * seg(t, 0, 0.3), i % 2 === 0); }
    if (t > stop) { const q = back(seg(t, stop, stop + 0.2)); text(c, 'STOP!', s.x, headroom(s) - S * 0.42, S * 0.62 * q, '#ffffff', 1 - seg(t, stop + 1.0, stop + 1.3)); }
  },

  robin_hood(s) {
    const { c, w, h, t, S } = s, hit = 1.05, bx = s.x, by = headroom(s) - S * 0.64, k = seg(t, hit, hit + 0.25), G = s.tone[0];
    sky(s, [[0, 'rgba(6,18,14,0.95)'], [1, 'rgba(18,44,28,0.85)']]); stars(s, 60, 0.5, 21); ambience(s, 0.35); glow(c, w * 0.8, h * 0.16, S * 2.4, '#f4f0c8', 0.35);
    // Three rows of pines, paler the further away, with moonlight and fireflies between them.
    for (const [row, n, H, col] of [[0, 15, 3.9, '#1c4a33'], [1, 12, 3.2, '#133624'], [2, 9, 2.4, '#0c2619']] as const) { for (let i = 0; i <= n; i++) tree(c, ((i + row * 0.4) / n) * w + (rnd(i, row) - 0.5) * S * 0.7, s.ground + S * 0.15, S * H * (0.75 + rnd(i, row + 5) * 0.4) * out3(seg(t, row * 0.08, 0.35 + row * 0.08)), col); glow(c, s.x, s.ground, w * 0.55, '#5fbf8a', 0.09, 0.3); }
    for (let i = 0; i < 18; i++) glow(c, w * rnd(i, 61) + Math.sin(t * 1.3 + i) * S * 0.3, s.ground - S * (0.2 + rnd(i, 62) * 2.4) + Math.cos(t * 1.7 + i) * S * 0.2, S * 0.13, '#d9ff9a', 0.5 + 0.5 * Math.sin(t * 4 + i * 2));
    c.fillStyle = '#0a1c12'; c.fillRect(0, s.ground + S * 0.12, w, h); c.fillStyle = rgba(G, 0.35); c.fillRect(0, s.ground + S * 0.12, w, Math.max(1, S * 0.02));
    // The rich coin hangs over the crowd in a net until the arrow finds it.
    const swing = Math.sin(t * 2.4) * 0.1, r = S * 0.56;
    if (t < hit + 0.04) { c.strokeStyle = '#b9a67a'; c.lineWidth = S * 0.025; c.beginPath(); c.moveTo(bx, 0); c.lineTo(bx + swing * S, by - r); c.stroke(); glow(c, bx + swing * S, by, r * 2.4, '#ffd45c', 0.6); coin(c, bx + swing * S, by, r * back(seg(t, 0.15, 0.45)), 1, '$'); }
    const fly = seg(t, 0.72, hit); if (fly > 0) { const x = mix(-S * 1.5, bx, fly), y = mix(s.y - S * 0.4, by, fly) - Math.sin(fly * Math.PI) * S * 0.45, a = Math.atan2(by - s.y + S * 0.4 - Math.cos(fly * Math.PI) * S * 1.4, bx + S * 1.5); c.save(); c.globalAlpha = 1 - seg(t, hit + 0.3, hit + 0.6); c.translate(x, y); c.rotate(a); c.strokeStyle = '#e6d6ab'; c.lineWidth = S * 0.045; c.beginPath(); c.moveTo(-S * 1.1, 0); c.lineTo(0, 0); c.stroke(); c.fillStyle = '#dfe8ee'; poly(c, [[S * 0.2, 0], [-S * 0.05, -S * 0.1], [-S * 0.05, S * 0.1]]); c.fill(); c.fillStyle = '#d9483b'; for (const d of [-1, 1]) { poly(c, [[-S * 1.15, 0], [-S * 1.3, d * S * 0.13], [-S * 1.0, d * S * 0.13], [-S * 0.85, 0]]); c.fill(); } c.restore(); if (fly < 1) for (let i = 1; i < 6; i++) glow(c, x - i * S * 0.4, y + i * S * 0.03, S * 0.2, '#ffffff', 0.25 / i); }
    const catchAt = (i: number) => hit + 0.55 + rnd(i, 5) * 0.35;
    // Small coins arc down, one stream for each player.
    if (t > hit) { shock({ ...mid(s), y: by }, hit, '#ffd45c', 3.5, 0.6, by, 0.7); burst(mid(s), hit, 60, ['#ffd45c', '#fff3cf', G], { y: by, reach: 3.4, fall: 2 }); s.seats.forEach((p, i) => { for (let j = 0; j < 5; j++) { const a = hit + j * 0.17 + rnd(i * 5 + j, 6) * 0.1, q = seg(t, a, a + 0.62); if (q <= 0 || q >= 1) continue; coin(c, mix(bx, p.x + (rnd(i * 5 + j, 7) - 0.5) * S * 0.5, q), mix(by, p.y - S * 0.35, q * q) - Math.sin(q * Math.PI) * S * 0.7, S * 0.13, Math.cos(t * 12 + j + i), '$'); } }); }
    s.seats.forEach((p, i) => {
      const on = seg(t, 0.35 + i * 0.05, 0.65 + i * 0.05), joy = seg(t, catchAt(i), catchAt(i) + 0.2), hop = joy * Math.abs(Math.sin((t - catchAt(i)) * 7)) * 0.24, y = p.y - hop * S, rot = Math.sin(t * 2 + i) * 0.03 + joy * Math.sin(t * 7 + i) * 0.06;
      portrait(at(s, p), { y, rot, tint: '#ffd45c', tintA: 0.18 * joy, edge: p.me ? ME : joy ? '#ffd45c' : s.main });
      if (on > 0) { c.save(); c.globalAlpha = Math.min(1, on * 3); c.translate(p.x, y - (1 - bounce(on)) * S * 1.4); c.rotate(rot - 0.06); hat(c, S * 0.92); c.restore(); }
      const plus = seg(t, catchAt(i), catchAt(i) + 0.9); if (plus > 0) text(c, '+$', p.x + S * 0.3, p.y - S * (1.0 + plus * 0.5), S * 0.3, G, Math.sin(plus * Math.PI));
    });
    if (k > 0) motes(mid(s), 40, '#ffe39a', { up: -0.12, a: 0.6 * k, from: hit });
  },

  coin_flip(s) {
    const { c, w, h, t, S } = s, up = 0.45, land = 2.15, q = seg(t, up, land), y0 = headroom(s) - S * 0.62, cy = y0 - Math.sin(q * Math.PI) * h * 0.13, flips = t < land ? q * 9 : 9, wob = t > land ? Math.exp(-(t - land) * 1.6) : 0, r = S * 0.64;
    ambience(s, 0.6);
    // The room is split: heads on one side, tails on the other.
    for (const d of [0, 1]) { const col = s.tone[d], g = c.createLinearGradient(d ? w : 0, 0, s.x, 0); g.addColorStop(0, rgba(col, 0.16)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(d ? s.x : 0, 0, w / 2, h); }
    for (let i = 0; i < 26; i++) { const d = i % 2, x = (d ? 0.56 : 0.02) * w + rnd(i, 1) * w * 0.42, v = (rnd(i, 2) + t * (0.25 + rnd(i, 3) * 0.2)) % 1, y = d ? mix(-S, h + S, v) : mix(h + S, -S, v), a = Math.sin(v * Math.PI) * 0.3, e = d ? 1 : -1; c.strokeStyle = rgba(s.tone[d], a); c.lineWidth = S * 0.07; c.beginPath(); c.moveTo(x - S * 0.16, y - e * S * 0.1); c.lineTo(x, y + e * S * 0.08); c.lineTo(x + S * 0.16, y - e * S * 0.1); c.stroke(); }
    // Every player flips like a coin too: green on one side, red on the other.
    s.seats.forEach((p, i) => {
      const a = up + 0.15 + rnd(i, 4) * 0.35, len = 1.25 + rnd(i, 5) * 0.25, k = seg(t, a, a + len), turn = Math.cos(k * TAU * 3), y = p.y - Math.sin(k * Math.PI) * S * 0.95, side = turn < 0 || (k > 0 && k < 1 && Math.floor(k * 6) % 2 === 1), squash = Math.sin(seg(t, a + len, a + len + 0.22) * Math.PI) * 0.14;
      const lean = (t < up ? Math.sin(t * 3 + i) * 0.04 : 0);
      c.save(); c.translate(p.x, y + squash * S * 0.4); c.rotate(lean); c.scale(Math.max(0.05, Math.abs(turn)), 1 - squash); if (side && k < 1) { const col = s.tone[i % 2]; c.fillStyle = '#0b120e'; c.fillRect(-S / 2, -S / 2, S, S); c.fillStyle = rgba(col, 0.85); c.fillRect(-S * 0.46, -S * 0.46, S * 0.92, S * 0.92); text(c, i % 2 ? '▼' : '▲', 0, S * 0.04, S * 0.6, '#0b120e'); } else body(c, p.face, S, { edge: p.me ? ME : s.main, tint: s.tone[i % 2], tintA: 0.12 }); c.restore();
      if (k >= 1) burst(at(s, p), a + len, 8, [s.tone[i % 2]], { y: p.y + S * 0.5, reach: 0.7, from: -Math.PI / 2, spread: 2.8, salt: i, len: 0.5 });
    });
    // The big one lands on its edge and will not say.
    const turn = t < land ? Math.cos(flips * Math.PI) : Math.cos(9 * Math.PI + (t - land) * 9 * (0.35 + wob)), face = turn >= 0;
    glow(c, s.x, cy, r * 2.4, '#ffd45c', 0.55); c.save(); c.translate(s.x, cy); c.rotate(t < land ? Math.sin(q * 6) * 0.25 : Math.sin((t - land) * 14) * 0.12 * wob); coin(c, 0, 0, r * back(seg(t, 0, 0.3)), turn, face ? '▲' : '▼', face ? '#9be07a' : '#ee8f86', face ? '#2e6b2c' : '#7c2a26', face ? '#173d18' : '#4a1413'); c.restore();
    if (t > land) { shock({ ...mid(s), y: y0 }, land, '#ffd45c', 2.6, 0.3, y0 + r, 0.6); for (const d of [-1, 1]) text(c, '?', s.x + d * S * 1.35, y0, S * 0.7 * back(seg(t, land + 0.15, land + 0.4)), s.tone[d < 0 ? 0 : 1], 1); }
  },

  tug_of_war(s) {
    const { c, w, h, t, S } = s, on = seg(t, 0.1, 0.4), G = s.tone, give = Math.sin(t * 3.1) * 0.16 + Math.sin(t * 7.3) * 0.05, yank = in3(seg(t, 2.35, 2.6)) * (1 - inOut(seg(t, 2.75, 3.15))), pull = (give + yank * 0.9) * on, wide = h * 0.99;
    ambience(s, 0.6);
    for (const d of [0, 1]) candles(s, d ? 1 : -1, G[d], 0.08, 0.8);
    // Grass, and a line nobody wants to cross.
    c.fillStyle = '#12241a'; c.fillRect(0, s.ground + S * 0.08, w, wide); for (let i = 0; i < 90; i++) { const x = rnd(i, 1) * w, y = s.ground + S * 0.08; c.strokeStyle = rgba(i % 3 ? '#2f6a42' : '#4b9a5e', 0.8); c.lineWidth = Math.max(1, S * 0.018); c.beginPath(); c.moveTo(x, y + S * 0.03); c.quadraticCurveTo(x, y - S * 0.1, x + (rnd(i, 2) - 0.5) * S * 0.14, y - S * (0.1 + rnd(i, 3) * 0.1)); c.stroke(); }
    c.fillStyle = 'rgba(244,248,244,0.85)'; c.fillRect(s.x - S * 0.04, s.ground + S * 0.08, S * 0.08, S * 0.5);
    all(s, (i, p) => {
      const side = p.x < s.x ? -1 : 1, heave = Math.max(0, Math.sin(t * 6.2 + (side > 0 ? Math.PI : 0) + i * 0.15)), slip = yank * (side < 0 ? 1 : 0);
      return { dx: pull * 0.9 + side * (0.1 + heave * 0.08) * on, rot: side * (0.24 + heave * 0.1) * on * (1 - slip) + slip * 0.55, dy: slip * 0.05 - heave * 0.03, sx: 1 + heave * 0.03, tint: '#ff5a5a', tintA: 0.13 * heave, edge: G[side < 0 ? 0 : 1] };
    });
    const rows = [...new Set(s.seats.map((p) => p.y))];
    for (const y of rows) {
      const ry = y + S * 0.33, dx = pull * S; c.lineCap = 'round';
      c.strokeStyle = '#6d4f27'; c.lineWidth = S * 0.13; c.beginPath(); c.moveTo(0, ry); c.lineTo(w, ry); c.stroke(); c.strokeStyle = '#d2a866'; c.lineWidth = S * 0.085; c.stroke();
      c.strokeStyle = 'rgba(90,60,24,0.7)'; c.lineWidth = S * 0.02; c.beginPath(); for (let x = ((dx % (S * 0.16)) + S * 0.16) % (S * 0.16) - S * 0.16; x < w; x += S * 0.16) { c.moveTo(x, ry + S * 0.04); c.lineTo(x + S * 0.07, ry - S * 0.04); } c.stroke();
      c.fillStyle = '#ff5a5a'; poly(c, [[s.x + dx - S * 0.09, ry], [s.x + dx + S * 0.09, ry], [s.x + dx + S * 0.07 + Math.sin(t * 9) * S * 0.03, ry + S * 0.42], [s.x + dx, ry + S * 0.32], [s.x + dx - S * 0.07 + Math.sin(t * 9) * S * 0.03, ry + S * 0.42]]); c.fill();
    }
    // Hands on the rope, dust at their feet, sweat on their faces.
    s.seats.forEach((p, i) => { const side = p.x < s.x ? -1 : 1, x = p.x + (pull * 0.9 + side * 0.1) * S; for (const d of [-0.2, 0.14]) { const hx = x - side * d * S, hy = p.y + S * 0.33, u = S * 0.105 * on; c.fillStyle = ['#f0c9a0', '#8a5a3a', '#d9a070', '#6fae5c'][Math.floor(rnd(i, 17) * 4)]; c.strokeStyle = 'rgba(20,14,8,0.85)'; c.lineWidth = S * 0.02; c.beginPath(); c.roundRect(hx - u, hy - u * 0.95, u * 2, u * 1.9, u * 0.5); c.fill(); c.stroke(); c.lineWidth = S * 0.012; c.beginPath(); for (const f of [-0.45, 0, 0.45]) { c.moveTo(hx + f * u, hy - u * 0.6); c.lineTo(hx + f * u, hy + u * 0.35); } c.stroke(); } for (let k = 0; k < 4; k++) { const q = (t * 1.5 + k / 4 + rnd(i, 7)) % 1; glow(c, x + side * -q * S * 0.6, p.y + S * (0.58 - q * 0.2), S * 0.2 * (0.4 + q), '#b9a98a', 0.22 * (1 - q) * on); const z = (t * 1.1 + k / 4 + rnd(i, 8)) % 1; c.fillStyle = rgba('#9fdcff', (1 - z) * 0.9 * on); c.beginPath(); c.arc(x - side * S * (0.2 + z * 0.4) + (k - 1.5) * S * 0.1, p.y - S * (0.52 + Math.sin(z * Math.PI) * 0.3), S * 0.03, 0, TAU); c.fill(); } });
    const cy = headroom(s) - S * 0.38; text(c, 'BIG', s.x - S * 1.5 + pull * S * 0.4, cy, S * 0.5 * back(seg(t, 0.35, 0.6)), G[0], 0.95); text(c, 'SMALL', s.x + S * 1.6 + pull * S * 0.4, cy, S * 0.5 * back(seg(t, 0.5, 0.75)), G[1], 0.95); text(c, 'VS', s.x + pull * S * 0.4, cy, S * 0.34 * back(seg(t, 0.65, 0.9)), '#ffffff');
  },

  zombie_coin(s) {
    const { c, w, h, t, S } = s, G = '#8dff6a', on = seg(t, 0, 0.6), line = (p: Seat) => p.y + S * 0.52;
    sky(s, [[0, 'rgba(7,12,20,0.97)'], [0.6, 'rgba(18,36,34,0.95)'], [1, 'rgba(10,22,16,0.97)']]); stars(s, 70, 0.5, 31);
    const mx = w * 0.88, my = h * 0.2; glow(c, mx, my, S * 2.6, '#d6ffc4', 0.5); c.fillStyle = '#e2f2d2'; c.beginPath(); c.arc(mx, my, S * 0.68, 0, TAU); c.fill(); for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(120,146,112,0.4)'; c.beginPath(); c.arc(mx + (rnd(i, 1) - 0.5) * S, my + (rnd(i, 2) - 0.5) * S * 0.9, S * (0.05 + rnd(i, 3) * 0.1), 0, TAU); c.fill(); }
    // Bare trees and bats.
    for (const d of [0, 1]) { c.strokeStyle = '#0a130f'; c.lineCap = 'round'; const x0 = d ? w * 0.97 : w * 0.03, branch = (x: number, y: number, a: number, L: number, wd: number, n: number) => { const x1 = x + Math.cos(a) * L, y1 = y + Math.sin(a) * L; c.lineWidth = wd; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke(); if (n) for (const q of [-0.5, 0.36]) branch(x1, y1, a + q + Math.sin(t + n) * 0.02, L * 0.7, wd * 0.62, n - 1); }; branch(x0, s.ground + S * 0.6, -Math.PI / 2 + (d ? -0.12 : 0.12), S * 1.5, S * 0.22, 4); }
    for (let i = 0; i < 7; i++) { const q = (t * 0.22 + rnd(i, 5)) % 1, x = mix(-S, w + S, i % 2 ? q : 1 - q), y = h * (0.42 + rnd(i, 6) * 0.12) + Math.sin(t * 5 + i) * S * 0.2, f = Math.sin(t * 16 + i) * 0.5; c.fillStyle = '#060a08'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - S * 0.12, y - S * (0.16 + f * 0.16), x - S * 0.3, y - S * f * 0.22); c.quadraticCurveTo(x - S * 0.14, y + S * 0.03, x, y + S * 0.07); c.quadraticCurveTo(x + S * 0.14, y + S * 0.03, x + S * 0.3, y - S * f * 0.22); c.quadraticCurveTo(x + S * 0.12, y - S * (0.16 + f * 0.16), x, y); c.fill(); }
    ambience(s, 0.35 * on);
    s.seats.forEach((p, i) => grave(c, p.x, line(p) + S * 0.04, S * 0.82 * out3(seg(t, i * 0.03, 0.35 + i * 0.03)), i));
    // Up they come, one shudder at a time, then they sway.
    s.seats.forEach((p, i) => {
      const a = 0.7 + rnd(i, 7) * 0.9, k = seg(t, a, a + 1.05), steps = 4, up = k >= 1 ? 1 : (Math.floor(k * steps) + out3((k * steps) % 1)) / steps, y = p.y + (1 - up) * S * 1.12, live = seg(t, 2.95 + i * 0.04, 3.25 + i * 0.04), sway = Math.sin(t * 2.6 + i * 1.3) * 0.13 * up * (1 - live);
      c.save(); c.beginPath(); c.rect(p.x - S * 1.2, p.y - S * 2, S * 2.4, line(p) - p.y + S * 2); c.clip(); glow(c, p.x, line(p), S * 0.95, G, 0.5 * seg(t, a - 0.3, a) * (1 - live), 0.5); portrait(at(s, p), { y: y - Math.sin(live * Math.PI) * S * 0.14, rot: sway + (1 - up) * 0.18 * (i % 2 ? 1 : -1), grey: 0.55 * (1 - live), tint: '#4fa83a', tintA: 0.42 * (1 - live), edge: p.me ? ME : live > 0.5 ? s.main : '#7fb86a' }); c.restore();
      // Earth thrown up, and a mound left behind.
      c.fillStyle = '#1b130c'; c.beginPath(); c.ellipse(p.x, line(p) + S * 0.05, S * 0.72, S * 0.13 * seg(t, a - 0.2, a + 0.2), 0, 0, TAU); c.fill();
      for (let q = 0; q < 10; q++) { const b = a + (q % steps) * 0.26, z = t - b; if (z < 0 || z > 0.6) continue; c.fillStyle = q % 2 ? '#4a3524' : '#2d2015'; c.fillRect(p.x + (rnd(i * 10 + q, 8) - 0.5) * S * (0.9 + z * 1.4), line(p) - S * (1.9 * z * (0.5 + rnd(i * 10 + q, 9))) + S * 3.4 * z * z, S * 0.07, S * 0.07); }
      if (live > 0) burst(at(s, p), 2.95 + i * 0.04, 10, [G, s.main], { reach: 0.9, salt: i * 3, len: 0.7 });
    });
    c.fillStyle = 'rgba(8,16,12,0.9)'; c.fillRect(0, s.ground + S * 0.1, w, h);
    for (let i = 0; i < 12; i++) glow(c, ((rnd(i, 10) + t * 0.03 * (i % 2 ? 1 : -1) + 1) % 1) * w, s.ground + S * (0.1 + rnd(i, 11) * 0.3), S * 2.2, '#a9e6b0', 0.15 * on, 0.22);
  },

  rug_pull(s) {
    const { c, w, h, t, S } = s, warn = 1.15, go = 1.7, k = in3(seg(t, go, go + 0.42)), R = s.tone[0], tug = Math.sin(seg(t, warn, warn + 0.3) * Math.PI) * 0.12;
    // A theatre behind them. The curtain comes down with the rug, and the chart with it.
    const drop = in3(seg(t, go + 0.05, go + 0.75)) * h * 1.2; if (drop < h) for (let i = 0; i < 40; i++) { const x = (i / 40) * w, g = c.createLinearGradient(x, 0, x + w / 40, 0); g.addColorStop(0, '#1d0609'); g.addColorStop(0.5, '#571019'); g.addColorStop(1, '#1d0609'); c.fillStyle = g; c.fillRect(x, drop + Math.sin(i * 1.7) * S * 0.1 * seg(drop, 0, S), w / 40 + 1, h); }
    if (drop < h) { c.fillStyle = 'rgba(5,4,5,0.35)'; c.fillRect(0, 0, w, h); }
    candles(s, 1, s.tone[1], 0.22 * (1 - seg(t, go, go + 0.2)) * seg(t, 0.1, 0.5), 2.5); if (t > go) candles(s, -1, R, 0.28, 6);
    ambience(s, 0.4 + 0.25 * k); glow(c, s.x, s.y, w * 0.45, '#ffd98a', 0.3 * (1 - k) * seg(t, 0, 0.5), 0.6);
    // Red carpet treatment, right up to the moment there is no carpet.
    if (t < go) for (let i = 0; i < 9; i++) { const q = (t * 1.3 + rnd(i, 1)) % 1, x = rnd(i, 2) * w, y = s.y - S * (0.9 + rnd(i, 3) * 0.7); glow(c, x, y, S * 0.5, '#ffffff', Math.max(0, 0.35 - q * 1.2)); }
    c.fillStyle = '#1a1512'; c.fillRect(0, s.ground + S * 0.05, w, h);
    const rows = [...new Set(s.seats.map((p) => p.y))];
    for (const y of rows) {
      const top = y + S * 0.5, th = S * 0.3, L = Math.min(...s.seats.filter((p) => p.y === y).map((p) => p.x)) - S * 0.95, W = (s.x - L) * 2, off = k * (w + S * 3) + tug * S, wave = (x: number) => Math.sin(x / (S * 0.42) - t * 26) * S * (0.05 * seg(t, warn, go) + 0.2 * seg(t, go - 0.05, go + 0.1)), roll = out3(seg(t, 0, 0.45));
      c.save(); c.beginPath(); c.rect(0, 0, L + W * roll + (roll >= 1 ? w * 2 : 0), h); c.clip();
      for (const [a, b, col] of [[0, 1, '#a51f2b'], [0.08, 0.2, '#e8b94a'], [0.8, 0.92, '#e8b94a']] as const) { c.fillStyle = col; c.beginPath(); for (let q = 0; q <= 40; q++) { const x = L + off + (q / 40) * W; c.lineTo(x, top + th * a + wave(x)); } for (let q = 40; q >= 0; q--) { const x = L + off + (q / 40) * W; c.lineTo(x - S * 0.12 * b, top + th * b + wave(x)); } c.closePath(); c.fill(); }
      c.strokeStyle = '#e8b94a'; c.lineWidth = Math.max(1, S * 0.025); for (const e of [0, 1]) for (let q = 0; q < 7; q++) { const x = L + off + e * W, yy = top + (q / 6) * th + wave(x); c.beginPath(); c.moveTo(x, yy); c.lineTo(x + (e ? 1 : -1) * S * 0.14, yy + S * 0.02); c.stroke(); }
      c.restore();
    }
    // Feet go first.
    s.seats.forEach((p, i) => {
      const a = go + 0.06 + (p.x / w) * 0.16, q = seg(t, a, a + 0.62), air = Math.sin(clamp(q * 1.1) * Math.PI), ko = bounce(seg(t, a + 0.3, a + 0.85)), proud = (1 - seg(t, warn, warn + 0.2)) * (t < go ? 1 : 0), flip = (i % 3 === 0 ? 1.5 : i % 3 === 1 ? Math.PI : -1.5) * inOut(q), y = p.y - air * S * 0.95 + ko * S * 0.14 - Math.abs(Math.sin(t * 5 + i)) * S * 0.05 * proud;
      portrait(at(s, p), { x: p.x + tug * S * 0.5 - q * S * 0.12, y, rot: flip + Math.sin(t * 2.5 + i) * 0.05 * proud, sy: 1 - Math.sin(seg(t, a + 0.5, a + 0.72) * Math.PI) * 0.14, edge: p.me ? ME : t < go ? '#e8b94a' : s.main });
      if (t < go) text(c, '!', p.x, p.y - S * 0.82, S * 0.4 * back(seg(t, warn + 0.12, warn + 0.3)), R, seg(t, warn + 0.12, warn + 0.2));
      burst(at(s, p), a + 0.5, 12, ['#b9a98a', '#e8b94a', R], { y: p.y + S * 0.55, reach: 1.1, from: -Math.PI / 2, spread: 3, salt: i * 4, len: 0.8 });
      for (let j = 0; j < 4; j++) { const z = t - a - j * 0.03; if (z < 0 || z > 1.3) continue; coin(c, p.x + (rnd(i * 4 + j, 6) - 0.5) * S * 2.4 * z, p.y - S * 2.6 * z * (0.6 + rnd(i * 4 + j, 7) * 0.5) + S * 2.7 * z * z, S * 0.1, Math.cos(z * 14 + j), '$'); }
    });
    if (t > go) { const z = seg(t, go, go + 0.5); add(c, () => { for (let i = 0; i < 24; i++) { c.fillStyle = rgba('#ffffff', 0.25 * (1 - z)); c.fillRect((z * 1.6 - rnd(i, 8) * 0.8) * w, s.y - S * 0.6 + rnd(i, 9) * S * 1.5, S * (1 + rnd(i, 10) * 2), S * 0.02); } }); }
  },

  pinata(s) {
    const { c, w, h, t, S } = s, hits = [0.7, 1.2, 1.65], open = 2.15, px = s.x, py = headroom(s) - S * 0.66, on = back(seg(t, 0, 0.35));
    ambience(s, 0.5);
    // Bunting across the room.
    for (let j = 0; j < 2; j++) { const y = (x: number) => h * (0.4 + j * 0.05) + Math.sin((x / w) * Math.PI) * S * (0.5 - j * 0.9) + Math.sin(t * 2 + x / S) * S * 0.02; c.strokeStyle = 'rgba(240,240,230,0.5)'; c.lineWidth = S * 0.015; c.beginPath(); for (let x = 0; x <= w; x += w / 40) c.lineTo(x, y(x)); c.stroke(); for (let i = 0; i < 26; i++) { const x = ((i + 0.5) / 26) * w; if (Math.abs(x - s.x) < S * 2.2) continue; c.fillStyle = rgba(CANDY[(i + j) % 5], 0.8); poly(c, [[x - S * 0.11, y(x)], [x + S * 0.11, y(x)], [x + Math.sin(t * 3 + i) * S * 0.03, y(x) + S * 0.24]]); c.fill(); } }
    const kick = hits.reduce((q, a, i) => q + (t > a ? (i % 2 ? -1 : 1) * Math.exp(-(t - a) * 3) * Math.sin((t - a) * 9) : 0), 0), ang = Math.sin(t * 2.2) * 0.12 + kick * Math.min(0.75, (w * 0.42) / (py + S * 0.7)), L = py + S * 0.7;
    if (t < open) { const x = px + Math.sin(ang) * L, y = -S * 0.7 + Math.cos(ang) * L; c.strokeStyle = '#d9cba6'; c.lineWidth = S * 0.03; c.beginPath(); c.moveTo(px, -S * 0.7); c.lineTo(x, y - S * 0.2); c.stroke(); glow(c, x, y, S * 1.6, '#ffd45c', 0.35 + 0.4 * seg(t, hits[2], open)); const swell = 1 + 0.18 * seg(t, hits[2] + 0.1, open) + Math.sin(t * 60) * 0.015 * seg(t, hits[2] + 0.1, open); c.save(); c.translate(x, y); c.rotate(-ang * 1.3); c.scale(swell * on, swell * on); donkey(c, S * 0.86, CANDY); c.restore(); }
    hits.forEach((a, i) => { burst(mid(s), a, 26, CANDY, { y: py, reach: 1.9, salt: i * 11, fall: 1.6 }); const k = seg(t, a, a + 0.12); text(c, ['BONK', 'WHACK', 'CRACK'][i], px + (i % 2 ? 1 : -1) * S * 1.55, py - S * 0.1, S * 0.42 * back(k), CANDY[i + 1], k * (1 - seg(t, a + 0.3, a + 0.45))); });
    // Blindfolded, everyone swings. Three of them connect.
    s.seats.forEach((p, i) => {
      const who = hits.findIndex((_, j) => j === i % 3), a = hits[who], wind = seg(t, a - 0.32, a - 0.06), swing = seg(t, a - 0.06, a + 0.08), rest = seg(t, a + 0.1, a + 0.5), arm = -0.5 - wind * 0.9 + swing * 2.4 - rest * 1.0, hop = Math.sin(seg(t, a - 0.12, a + 0.28) * Math.PI) * 0.42, joy = seg(t, open, open + 0.2), y = p.y - hop * S - joy * Math.abs(Math.sin((t - open) * 7 + i)) * S * 0.34, rot = (swing - rest) * 0.22 * (i % 2 ? 1 : -1) + joy * Math.sin(t * 8 + i) * 0.1, d = p.x < px ? 1 : -1;
      if (!joy) { c.save(); c.translate(p.x + d * S * 0.36, y + S * 0.1); c.rotate(d * arm); c.fillStyle = '#c9995a'; c.beginPath(); c.roundRect(-S * 0.045, -S * 0.95, S * 0.09, S * 1.05, S * 0.04); c.fill(); for (let q = 0; q < 4; q++) { c.fillStyle = CANDY[q]; c.fillRect(-S * 0.045, -S * 0.9 + q * S * 0.2, S * 0.09, S * 0.08); } c.restore(); }
      portrait(at(s, p), { y, rot, edge: p.me ? ME : CANDY[i % 5] });
      const mask = 1 - seg(t, open + 0.05, open + 0.3); if (mask > 0) { c.save(); c.globalAlpha = mask; c.translate(p.x, y - (1 - mask) * S * 0.7); c.rotate(rot); c.fillStyle = CANDY[(i + 2) % 5]; c.fillRect(-S * 0.5, -S * 0.17, S, S * 0.2); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(-S * 0.5, -S * 0.02, S, S * 0.05); poly(c, [[S * 0.5, -S * 0.12], [S * 0.72, -S * 0.22 + jig(t, 7, i) * S * 0.04], [S * 0.68, 0]]); c.fillStyle = CANDY[(i + 2) % 5]; c.fill(); c.restore(); }
    });
    if (t > open) {
      wash(mid(s), '#fff1c4', 0.28 * (1 - seg(t, open, open + 0.5))); shock({ ...mid(s), y: py }, open, '#ffd45c', 5, 0.7, py, 0.8); burst(mid(s), open, 130, CANDY, { y: py, reach: 5, len: 1.7, size: 0.03, fall: 2.6 });
      // Sweets raining down: wrapped ones and round ones.
      for (let i = 0; i < 70; i++) { const q = t - open - rnd(i, 21) * 0.25; if (q < 0) continue; const x = px + (rnd(i, 22) - 0.5) * w * 1.05 * out3(clamp(q / 1.1)), y = py - S * (1.6 * rnd(i, 23)) * Math.sin(clamp(q / 0.5) * Math.PI) + S * 3.1 * q * q * (0.5 + rnd(i, 24) * 0.5); if (y > h + S) continue; const r = S * (0.07 + rnd(i, 25) * 0.05), col = CANDY[i % 5]; c.save(); c.translate(x, y); c.rotate(q * 7 + i); c.fillStyle = col; if (i % 2) { poly(c, [[-r * 2, -r * 0.8], [-r * 0.7, 0], [-r * 2, r * 0.8]]); c.fill(); poly(c, [[r * 2, -r * 0.8], [r * 0.7, 0], [r * 2, r * 0.8]]); c.fill(); } c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = r * 0.28; c.beginPath(); c.arc(0, 0, r * 0.55, 0.3, 2.4); c.stroke(); c.restore(); }
      confetti(s, open, 90, CANDY, 0.9);
    }
  },

  twin_rockets(s) {
    const { c, w, h, t, S } = s, lift = 1.15, fail = 2.65, end = 3.75, G = s.tone, xs = [w * 0.27, w * 0.73], u = S * 2.5, y0 = s.ground - S * 0.75, climb = in3(seg(t, lift, 2.5)), home = inOut(seg(t, end, end + 0.55));
    sky(s, [[0, 'rgba(8,8,24,0.96)'], [1, 'rgba(40,24,40,0.9)']]); stars(s, 110, 0.75, 41); ambience(s, 0.35);
    add(c, () => { const rush = seg(t, 1.6, 2.1) * (1 - seg(t, end, end + 0.4)); for (let i = 0; i < 80; i++) { const y = ((rnd(i, 3) + t * (1.1 + rnd(i, 2))) % 1.2) * h * 1.2 - h * 0.15; c.fillStyle = rgba(i % 2 ? '#ffffff' : s.main, 0.4 * rush); c.fillRect(rnd(i, 1) * w, y, S * 0.018, S * (0.3 + rnd(i, 4))); } });
    // The pad falls away.
    const pad = s.ground + S * 0.42 + climb * h * 0.8; c.fillStyle = '#232a33'; for (const x of xs) { c.fillRect(x - S * 1.1, pad, S * 2.2, h); c.fillStyle = '#39434f'; c.fillRect(x - S * 1.1, pad, S * 2.2, S * 0.06); c.fillStyle = '#232a33'; }
    if (t < lift + 0.1) { const n = 3 - Math.floor(t / (lift / 3)), k = (t % (lift / 3)) / (lift / 3); if (n > 0) text(c, String(n), s.x, s.y - S * 0.1, S * (1.5 - 0.35 * k), '#ffffff', 1 - k * 0.7); }
    const split = s.seats.map((p, i) => ({ p, i, side: p.x < s.x ? 0 : 1 })), pos = (side: number) => { const f = side === 1 ? seg(t, fail, end) : 0, hover = Math.sin(t * 2.4 + side) * S * 0.08 * climb; return { x: xs[side] + jig(t, 55, side) * S * 0.025 * seg(t, 0.4, lift) * (1 - f) + f * S * 0.9, y: y0 - climb * S * 0.45 + hover + (side === 0 ? -out3(seg(t, fail, end)) * S * 0.35 - in3(seg(t, end + 0.1, end + 0.75)) * h * 1.3 : in3(f) * h * 0.9), rot: side === 1 ? f * 3.6 + jig(t, 30, 1) * 0.08 * seg(t, fail - 0.35, fail) : Math.sin(t * 1.8) * 0.03 * climb }; };
    for (const side of [0, 1]) {
      const q = pos(side), burn = seg(t, 0.55, lift) * (side === 1 ? 1 - seg(t, fail - 0.05, fail + 0.12) : 1), sputter = side === 1 && t > fail - 0.45 && t < fail ? (Math.sin(t * 40) > 0 ? 1 : 0.35) : 1;
      for (let k = 0; k < 14; k++) { const z = (t * 0.9 + k / 14) % 1; glow(c, q.x + (rnd(k, 5 + side) - 0.5) * S * (0.6 + z * 3) * (1 - climb * 0.7), Math.min(q.y + u * 0.6 + z * S * (0.6 + climb * 2.6), h), S * (0.4 + z * 0.9), side === 1 && t > fail - 0.4 ? '#6a6570' : '#cfc7d8', 0.26 * (1 - z) * burn, 0.8); }
      if (side === 1 && t > fail) for (let k = 0; k < 16; k++) { const z = k / 16, b = seg(t - z * 0.7, fail, end); if (t - z * 0.7 < fail) continue; glow(c, xs[1] + b * S * 0.9 + (rnd(k, 9) - 0.5) * S * 0.4, y0 - S * 0.45 + in3(b) * h * 0.9, S * (0.5 + z), '#4d4954', 0.6 * (1 - z)); }
      c.save(); c.translate(q.x, q.y); c.rotate(q.rot);
      if (burn > 0) { const L = u * (0.5 + 0.12 * Math.sin(t * 50 + side)) * burn * sputter, g = c.createLinearGradient(0, u * 0.44, 0, u * 0.44 + L); g.addColorStop(0, '#fff6d8'); g.addColorStop(0.3, '#ffc14a'); g.addColorStop(1, 'rgba(255,80,30,0)'); add(c, () => { c.fillStyle = g; c.beginPath(); c.moveTo(-u * 0.1, u * 0.45); c.quadraticCurveTo(-u * 0.13, u * 0.45 + L * 0.5, 0, u * 0.45 + L); c.quadraticCurveTo(u * 0.13, u * 0.45 + L * 0.5, u * 0.1, u * 0.45); c.fill(); }); }
      rocket(c, u, side ? G[1] : G[0]); c.restore();
    }
    // The crew climbs aboard. When one engine dies, its crew floats home by parachute.
    split.forEach(({ p, i, side }) => {
      const crew = split.filter((x) => x.side === side), n = crew.findIndex((x) => x.i === i), a = (n / Math.max(1, crew.length)) * TAU + (side ? 0.4 : 0), board = inOut(seg(t, 0.15 + n * 0.05, 0.6 + n * 0.05)), q = pos(side), sx = q.x + (n % 2 ? 1 : -1) * S * (0.62 + 0.12 * Math.sin(a)), sy = (side ? q.y : Math.max(q.y, y0 - S * 0.95)) + S * (-0.75 + (Math.floor(n / 2) + 0.5) * (1.7 / Math.max(1, Math.ceil(crew.length / 2)))), size = 0.62;
      let x = mix(p.x, sx, board), y = mix(p.y, sy, board) - Math.sin(board * Math.PI) * S * 0.5, sz = mix(1, size, board), rot = side ? 0 : q.rot, chute = 0;
      if (side === 1 && t > fail) { const f = seg(t, fail, end), x0 = xs[1] + (n % 2 ? 1 : -1) * S * 0.62, y1 = y0 - S * 0.45 + S * (-0.75 + (Math.floor(n / 2) + 0.5) * (1.7 / Math.max(1, Math.ceil(crew.length / 2)))); chute = back(seg(t, fail + 0.15, fail + 0.45)) * (1 - home); x = mix(x0, p.x, out3(f)) + Math.sin(t * 2.6 + i) * S * 0.1 * (1 - home); y = mix(y1 - Math.sin(clamp(f * 2) * Math.PI) * S * 0.7, p.y - S * 0.25, inOut(f)); rot = Math.sin(t * 2.6 + i) * 0.16 * (1 - home); }
      x = mix(x, p.x, home); y = mix(y, p.y, home); sz = mix(sz, 1, home);
      if (chute > 0.02) { const r = S * 0.62 * chute, cy = y - S * 0.95 * chute; c.strokeStyle = 'rgba(240,240,240,0.7)'; c.lineWidth = Math.max(1, S * 0.012); c.beginPath(); for (const d of [-1, -0.35, 0.35, 1]) { c.moveTo(x + d * r * 0.95, cy); c.lineTo(x + Math.sign(d) * S * 0.18, y - S * 0.25); } c.stroke(); for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? '#f4f0ea' : G[1]; c.beginPath(); c.moveTo(x + (k / 2 - 1) * r, cy); c.quadraticCurveTo(x + (k / 2 - 1) * r * 0.72, cy - r * 0.95, x, cy - r * 0.95); c.quadraticCurveTo(x + ((k + 1) / 2 - 1) * r * 0.72, cy - r * 0.95, x + ((k + 1) / 2 - 1) * r, cy); c.closePath(); c.fill(); } }
      portrait(at(s, p), { x, y, size: sz, rot, edge: p.me ? ME : G[side] });
    });
    if (t > end - 0.05) burst(mid(s), end - 0.05, 60, ['#ff8a3d', '#ffd45c', G[1]], { x: xs[1] + S * 0.9, y: h, reach: 3.4, from: -Math.PI / 2, spread: 2.2, fall: 1.2 });
    glow(c, xs[1] + S * 0.9, h, S * 4, '#ff8a3d', 0.7 * pulse(t, end - 0.05, 0.6)); burst(mid(s), fail, 40, ['#ffb14a', '#8b8490'], { x: xs[1], y: y0, reach: 1.8 });
  },

  one_in_a_million(s) {
    const { c, w, h, t, S } = s, M = s.main, P = [M, '#ffd45c', '#6fe7ff', '#ffffff'], out = seg(t, 1.35, 1.95), pick = 1.95, rise = 2.35, boom = 4.35, k = in3(seg(t, rise, boom)), home = inOut(seg(t, 5.35, 5.95)), cx = s.x, cy = headroom(s) - S * 0.62;
    sky(s, [[0, 'rgba(6,4,16,0.97)'], [1, 'rgba(22,8,30,0.95)']]); stars(s, 160, 0.7, 51);
    const after = seg(t, boom, boom + 0.4);
    // Curtains of light after the burst.
    if (after > 0) add(c, () => { for (let j = 0; j < 4; j++) { const col = P[j % 3]; for (let i = 0; i < 44; i++) { const x = (i / 43) * w, a = 0.1 + 0.1 * Math.sin(i * 0.4 + t * 1.6 + j * 2), y = h * (0.1 + j * 0.05) + Math.sin(i * 0.23 + t * 1.1 + j) * S * 0.7, g = c.createLinearGradient(0, y, 0, y + S * 4); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.3, rgba(col, a * after)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x, y, w / 43 + 1, S * 4); } } });
    ambience(s, 0.3 * after);
    // A million coins, all the same. They go dark from the edges in, until one is left.
    if (t < pick + 0.6) { const cols = 34, rows = 15; for (let i = 0; i < cols * rows; i++) { const gx = i % cols, gy = Math.floor(i / cols), x = ((gx + 0.5 + (gy % 2) * 0.5) / cols) * w * 1.06 - w * 0.03, y = ((gy + 0.5) / rows) * h * 1.08 - h * 0.04, d = Math.hypot((x - cx) / w, (y - cy) / h), on = seg(t, d * 0.45, d * 0.45 + 0.2) * (1 - seg(out, 1 - d * 1.25 - 0.12, 1 - d * 1.25)); if (on <= 0.01) continue; const tw = Math.cos(t * 3 + i * 1.7); c.globalAlpha = on * (0.26 + 0.2 * Math.abs(tw)); c.fillStyle = '#a69a72'; c.beginPath(); c.ellipse(x, y, S * 0.13 * Math.max(0.15, Math.abs(tw)), S * 0.13, 0, 0, TAU); c.fill(); c.strokeStyle = '#51482c'; c.lineWidth = Math.max(1, S * 0.015); c.stroke(); } c.globalAlpha = 1; }
    if (t < pick) { const v = Math.floor(mix(1, 1e6, seg(t, 0.25, 1.25) ** 2.4)); text(c, `1 in ${v.toLocaleString('en-US')}`, cx, cy, S * 0.52, '#ffffff', seg(t, 0.2, 0.35) * (1 - seg(t, 1.5, 1.8))); }
    // It wakes up, and the price goes with it.
    const curve = (x: number) => Math.exp(x * 4.2) / Math.exp(4.2), left = w * 0.04, right = w * 0.96, base = s.ground + S * 0.1, top = h * 0.44, gone = 1 - seg(t, boom, boom + 0.35), front = seg(t, rise, boom);
    if (t > rise && gone > 0) { c.save(); c.globalAlpha = gone; const pts: Array<[number, number]> = []; for (let i = 0; i <= 70; i++) { const q = (i / 70) * front; pts.push([mix(left, right, q), mix(base, top, curve(q)) + Math.sin(q * 60) * S * 0.05 * q]); } const g = c.createLinearGradient(0, top, 0, base); g.addColorStop(0, rgba(M, 0.4)); g.addColorStop(1, rgba(M, 0)); c.fillStyle = g; poly(c, [...pts, [pts[pts.length - 1][0], base], [left, base]]); c.fill(); for (const [lw, a, col] of [[0.18, 0.2, M], [0.07, 1, M], [0.025, 1, '#ffffff']] as const) { c.strokeStyle = rgba(col, a); c.lineWidth = S * lw; c.lineJoin = 'round'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); } const e = pts[pts.length - 1]; glow(c, e[0], e[1], S * 1.3, M, 0.9); c.restore(); }
    if (t > pick - 0.45) {
      const wake = back(seg(t, pick - 0.1, pick + 0.25)), r = S * (0.13 + 0.47 * wake + 0.1 * k + 0.12 * Math.sin(after * Math.PI)), beat = 1 + 0.05 * Math.sin(t * (8 + 14 * k)), y = cy - Math.sin(t * 2.2) * S * 0.05;
      if (after > 0) rays(c, cx, y, 20, t * 0.16, Math.max(w, h) * 0.8, M, 0.42 * (0.4 + 0.6 * (1 - seg(t, boom, boom + 1.2))));
      glow(c, cx, y, r * (3 + 2 * k), M, 0.5 + 0.4 * k); glow(c, cx, y, r * 1.9, '#ffd45c', 0.7);
      coin(c, cx, y, r * beat, t < boom ? Math.cos((t - pick) * (2 + 5 * k)) : Math.cos((t - boom) * 3.4), '1', '#ffd45c', '#8a3f86', '#5a1f57');
    }
    // Lifted off their feet, then swept into orbit around it, then home.
    const n = s.seats.length, orbit = inOut(seg(t, boom - 0.1, boom + 0.35)) * (1 - home), order = s.seats.map((p, i) => { const a = (i / n) * TAU + (t - boom) * 2.6; return { p, i, a, z: Math.sin(a) }; }).sort((a, b) => (orbit > 0.3 ? a.z - b.z : a.i - b.i));
    for (const { p, i, a, z } of order) {
      const up = inOut(seg(t, rise + i * 0.05, rise + 0.7 + i * 0.05)) * (1 - orbit) * (1 - home), ox = cx + Math.cos(a) * Math.min(w * 0.4, S * 4.2), oy = s.y - S * 0.3 + z * S * 0.5, shake = k * (1 - after) * 0.04, q = (p.x - left) / (right - left), ride = Math.min(S * 0.95, up * S * (0.1 + 0.05 * Math.sin(t * 3 + i)) + Math.max(0, base - mix(base, top, curve(q))) * seg(front, q - 0.12, q + 0.02) * (1 - orbit) * (1 - home));
      portrait(at(s, p), { x: mix(p.x + jig(t, 57, i) * S * shake, ox, orbit), y: mix(p.y - ride, oy, orbit), size: mix(1, 0.8 + 0.24 * (z + 1) / 2, orbit), rot: Math.sin(t * 2 + i) * 0.05 * up + Math.cos(a) * 0.16 * orbit, tint: t < pick ? '#0a0612' : M, tintA: t < pick ? 0.35 * seg(t, 0.2, 0.8) : 0.16 * k * (1 - home), grey: t < pick ? 0.6 * seg(t, 0.2, 0.8) : 0.6 * (1 - seg(t, pick, pick + 0.3)), edge: p.me ? ME : t < pick ? '#6e6780' : P[i % 3] });
    }
    if (t > rise) { const pct = Math.round(mix(0, 2000, k) / 10) * 10, big = 0.5 + 0.34 * k + 0.16 * pulse(t, boom, 0.4); text(c, `+${pct}%`, cx, Math.min(h * 0.915, s.ground + S * 0.62), S * big, '#ffffff', (1 - home) * seg(t, rise, rise + 0.15)); }
    if (t >= boom) { wash(mid(s), '#ffe3f6', 0.42 * (1 - seg(t, boom, boom + 0.7))); for (const [d, col, reach] of [[0, '#ffffff', 9], [0.12, M, 7.5], [0.26, '#ffd45c', 6.5], [0.4, '#6fe7ff', 5.5]] as const) shock({ ...mid(s), y: cy }, boom + d, col, reach, 0.6, cy, 1.4); burst(mid(s), boom, 170, P, { y: cy, reach: 7.5, len: 2.4, size: 0.032, fall: 0.6 }); confetti(s, boom + 0.15, 130, P, 0.9); }
    // Will it hold? Up and down take turns, and neither wins.
    if (home > 0) for (const d of [0, 1]) { const q = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 5 + d * Math.PI)); text(c, d ? '▼' : '▲', cx + (d ? 1 : -1) * S * 1.3, cy, S * 0.55, s.tone[d], home * q); }
    ring(c, cx, cy, S * 0.95, S * 0.02, '#ffd45c', 0.5 * home);
  },
};

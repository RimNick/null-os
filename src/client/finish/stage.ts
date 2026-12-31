import { decodeAvatar, DEFAULT_AVATAR, movesIn, renderAvatar } from '../../core/avatar/avatar';
import { LIVE_FPS, LOOP } from '../../core/avatar/live';
import { blend, ink, nullMark, Px, type Pt } from '../art/px';
import { clamp, inOut, out3, rnd, seg, TAU } from './engine';

/**
 * Drawing kit for the win and loss animations, redrawn as pixel art after 0.3.68. A scene is drawn on a small grid where the
 * player's portrait is always 80 pixels wide (two for each pixel of the avatar), and the screen enlarges the grid. Every scene
 * is a pure function of time, so it can be paused, shown as a still, or tested frame by frame. No DOM.
 */
export type Look = { px: Uint32Array; at: (t: number) => Uint32Array };
export type Stage = {
  p: Px; w: number; h: number;
  /** Seconds since the scene began. */
  t: number;
  /** Centre of the portrait at rest, and the floor it stands over. */
  x: number; y: number; fy: number;
  look: Look;
  /** Draws a part that never changes once, and lays it down again on every later picture. */
  keep: (name: string, draw: (p: Px) => void) => void;
};
export type Scene = {
  /** Second at which the moment lands: the title appears and the sound plays then. */
  hit: number;
  /** Second that makes the best still picture. */
  still: number;
  color: string;
  draw: (s: Stage) => void;
};
export const SIDE = 80, HALF = SIDE / 2;
const GRID = 40, RIM = 2, FRAMED = GRID + RIM * 2, EDGE = 0xff010203;
const looks = new Map<string, Look>();
/** The portrait of an avatar code, with room for its frame around it. */
export function lookOf(code: string): Look {
  let l = looks.get(code); if (l) return l;
  const a = decodeAvatar(code) ?? DEFAULT_AVATAR;
  const make = (px: string[]) => { const d = new Uint32Array(FRAMED * FRAMED).fill(ink('#0a100c')); for (let j = 0; j < FRAMED; j++) for (let i = 0; i < FRAMED; i++) { if (i === 0 || j === 0 || i === FRAMED - 1 || j === FRAMED - 1) d[j * FRAMED + i] = EDGE; const c = i >= RIM && j >= RIM && i < GRID + RIM && j < GRID + RIM ? px[(j - RIM) * GRID + i - RIM] : ''; if (c) d[j * FRAMED + i] = ink(c); } return d; };
  const first = make(renderAvatar(a)), frames: Uint32Array[] = [], moves = movesIn(a);
  l = { px: first, at: (t) => { if (!moves) return first; const n = ((Math.floor(t * LIVE_FPS) % LOOP) + LOOP) % LOOP; return frames[n] ??= make(renderAvatar(a, { frame: n })); } };
  if (looks.size > 60) looks.clear(); looks.set(code, l); return l;
}

export type Pose = { x?: number; y?: number; size?: number; rot?: number; sx?: number; sy?: number; a?: number; grey?: number; tint?: string; tintA?: number; edge?: string; shadow?: number; /** Leaves out the pixels this returns false for (0 to 1 from the top left). */ cut?: (u: number, v: number) => boolean };
const toward = (v: number, c: number, k: number) => { const m = (s: number) => Math.round(((v >> s) & 255) * (1 - k) + ((c >> s) & 255) * k); return (0xff000000 | (m(16) << 16) | (m(8) << 8) | m(0)) >>> 0; };
/** The player's portrait in its frame. Every scene draws it, so the player is always in their own moment. */
export function you(s: Stage, o: Pose = {}) {
  const x = o.x ?? s.x, y = o.y ?? s.y, S = 2 * FRAMED * (o.size ?? 1), edge = ink(o.edge ?? '#b5beb9'), lit = ink(blend(o.edge ?? '#b5beb9', '#ffffff', 0.55)), grey = clamp(o.grey ?? 0), tint = o.tint ? ink(o.tint) : 0, ta = clamp(o.tintA ?? 0);
  if ((o.shadow ?? 1) > 0 && !o.cut) s.p.image(SHADOW, 1, x + 3, y + 4, S, { rot: o.rot, sx: o.sx, sy: o.sy, a: 0.4 * (o.shadow ?? 1) * (o.a ?? 1) });
  s.p.image(s.look.at(s.t), FRAMED, x, y, S, { rot: o.rot, sx: o.sx, sy: o.sy, a: o.a, tone: (v, i, j) => {
    if (o.cut && !o.cut((i + 0.5) / FRAMED, (j + 0.5) / FRAMED)) return 0;
    if (v === EDGE) return i === 0 || j === 0 ? lit : edge;
    if (grey) { const l = Math.round((v & 255) * 0.3 + ((v >> 8) & 255) * 0.55 + ((v >> 16) & 255) * 0.15); v = toward(v, (l << 16) | (l << 8) | l, grey); }
    return ta ? toward(v, tint, ta) : v;
  } });
}
const SHADOW = new Uint32Array([0xff000000]);
/** The portrait as loose pixels, two by two. `at` places one, measured from the centre of the portrait; null hides it. */
export function loose(s: Stage, at: (gx: number, gy: number, i: number) => { x: number; y: number; a?: number; color?: string; k?: number } | null) {
  const px = s.look.at(s.t);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const n = j * GRID + i, q = at(i * 2 - HALF, j * 2 - HALF, n); if (!q || (q.a ?? 1) < 0.03) continue; const v = px[(j + RIM) * FRAMED + i + RIM], c = q.color ?? `#${((((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255)) >>> 0).toString(16).padStart(6, '0')}`; s.p.rect(s.x + q.x, s.y + q.y, q.k ?? 2, q.k ?? 2, c, q.a ?? 1); }
}

// ---------- light and particles ----------
/** A pool of light on the floor. */
export const pool = (s: Stage, c: string, a: number, r = 120, y = s.fy) => s.p.glow(s.x, y, r, c, a, 0.2);
export const haze = (s: Stage, c: string, a: number, r = 1, y = s.y) => s.p.glow(s.x, y, Math.max(s.w * 0.5, 200) * r, c, a, 0.66);
/** A shock wave that starts at second `at`. */
export function shock(s: Stage, at: number, c: string, reach = 260, squash = 1, y = s.y, len = 0.8) { const k = seg(s.t, at, at + len); if (k <= 0 || k >= 1) return; const r = 46 + reach * out3(k); s.p.ring(s.x, y, r, Math.ceil(7 * (1 - k)), c, 1 - k, squash, true).ring(s.x, y, r * 0.8, Math.ceil(3 * (1 - k)), '#ffffff', (1 - k) * 0.6, squash, true); }
/** Bits thrown from a point at second `at`. */
export function burst(s: Stage, at: number, n: number, colors: readonly string[], o: { x?: number; y?: number; reach?: number; fall?: number; len?: number; from?: number; spread?: number; salt?: number; big?: number } = {}) {
  const t = s.t - at, len = o.len ?? 1.2; if (t <= 0 || t >= len) return;
  // Around the portrait the bits start at its edge, so the face stays clear.
  const r0 = o.x === undefined && o.y === undefined && o.spread === undefined ? HALF - 2 : 0;
  for (let i = 0; i < n; i++) { const salt = o.salt ?? 0, life = len * (0.55 + 0.45 * rnd(i, salt + 1)); if (t > life) continue; const a = (o.from ?? 0) + (rnd(i, salt + 2) - 0.5) * (o.spread ?? TAU), v = (o.reach ?? 190) * (0.25 + 0.75 * rnd(i, salt + 3)), q = (u: number): Pt => { const k = out3(clamp(u / len)); return [(o.x ?? s.x) + Math.cos(a) * (r0 + v * k), (o.y ?? s.y) + Math.sin(a) * (r0 + v * k) + (o.fall ?? 70) * (u / len) ** 2]; }, [x, y] = q(t), [x0, y0] = q(Math.max(0, t - 0.06)), f = 1 - t / life, c = colors[i % colors.length], z = i % 5 === 0 ? (o.big ?? 3) : f > 0.5 ? 2 : 1; s.p.line(x0, y0, x, y, c, 1, f * 0.7).rect(x, y, z, z, f > 0.6 ? blend(c, '#ffffff', 0.4) : c, Math.min(1, f * 2)); }
}
/** Specks drifting for as long as the scene shows. `up` above 0 rises, below 0 falls. */
export function motes(s: Stage, n: number, c: string | readonly string[], up = 0.05, a = 0.7, salt = 0, from = 0, sway = 5) {
  const on = seg(s.t, from, from + 0.7); if (!on) return;
  for (let i = 0; i < n; i++) { const v = 0.5 + rnd(i, salt + 4), k = (((rnd(i, salt + 5) + s.t * up * v) % 1) + 1) % 1, b = on * a * (0.35 + 0.65 * Math.abs(Math.sin(s.t * v + i * 2))) * Math.min(1, k * 6, (1 - k) * 6), z = i % 6 === 0 ? 2 : 1; s.p.rect(rnd(i, salt + 6) * s.w + Math.sin(s.t * v + i) * sway, (1 - k) * s.h, z, z, typeof c === 'string' ? c : c[i % c.length], b, true); }
}
/** Paper bits that tumble down from second `at`. */
export function confetti(s: Stage, at: number, n: number, colors: readonly string[], salt = 0) {
  const t = s.t - at; if (t < 0) return;
  for (let i = 0; i < n; i++) { const v = 46 + rnd(i, salt + 11) * 50, y = -10 - rnd(i, salt + 12) * s.h * 0.9 + t * v, yy = y > s.h ? ((y + 10) % (s.h + 20)) - 10 : y, f = Math.floor(s.t * 9 + i * 1.7) % 4; if (yy < -4) continue; s.p.rect(rnd(i, salt + 13) * s.w + Math.sin(s.t * 2 + i) * 9, yy, [4, 3, 1, 3][f], [2, 3, 4, 2][f], f === 2 ? blend(colors[i % colors.length], '#000000', 0.3) : colors[i % colors.length]); }
}
/** A tongue of flame standing on (x, y): `r` half as wide as it is at its foot. */
export function flame(s: Stage, x: number, y: number, r: number, height: number, i = 0, tones: readonly string[] = ['#c23a16', '#ff7a26', '#ffc04a', '#fff4b8']) {
  const tick = Math.floor(s.t * 14); for (let l = 0; l < tones.length; l++) { const k = 1 - l * 0.24, hh = height * k * (0.82 + 0.3 * rnd(tick + i * 7, 31 + l)); for (let j = 0; j < hh; j++) { const q = j / hh, ww = r * k * (q < 0.25 ? 0.7 + q * 1.2 : (1 - q) * 1.33), o = Math.sin(j * 0.16 - s.t * 9 + i * 2) * q * r * 0.5; s.p.rect(x - ww + o, y - j, ww * 2, 1, tones[l]); } }
}
const HEAT = ['#5a1408', '#a3280e', '#e0501a', '#ff8a2a', '#ffc04a', '#fff4b8', '#ffffff'].map(ink);
/** A stream of fire from a mouth at (x, y): `spread` is how much it opens over its length. `skip` keeps a part clear. */
export function blaze(s: Stage, x: number, y: number, a: number, len: number, spread: number, skip?: (px: number, py: number) => boolean) {
  if (len < 4) return; const c = Math.cos(a), n = Math.sin(a), { p, t, w, h } = s, R = len * (1 + spread);
  for (let j = Math.max(0, Math.floor(y - R)); j < Math.min(h, y + R); j++) for (let i = Math.max(0, Math.floor(x - R)); i < Math.min(w, x + R); i++) {
    const dx = i - x, dy = j - y, u = (dx * c + dy * n) / len; if (u <= 0 || u >= 1) continue; const v = (dy * c - dx * n) / (4 + spread * len * u); if (v <= -1.2 || v >= 1.2 || skip?.(i, j)) continue;
    const q = u * len, f = Math.sin(q * 0.11 - t * 17 + Math.sin(v * 3 + q * 0.05 - t * 6) * 1.8) * 0.5 + Math.sin(q * 0.05 + v * 4.6 - t * 11) * 0.5, l = (1.12 - v * v * 1.05 - u ** 2.2 * 1.15 + f * (0.16 + u * 0.4)) * 5.6 + (((i + j) & 1) - 0.5) * 0.5;
    if (l > 0.5) p.d[j * w + i] = HEAT[Math.min(6, Math.floor(l))];
  }
}
/** Round smoke, dark to light. */
export const puff = (s: Stage, x: number, y: number, r: number, tones: readonly string[], a = 1) => { if (r >= 1 && a > 0.05) { if (a >= 0.95) s.p.ball(x, y, r, tones, r * 0.85); else s.p.ell(x, y, r, r * 0.85, tones[1] ?? tones[0], a * 0.7).ell(x - r * 0.25, y - r * 0.25, r * 0.6, r * 0.5, tones[tones.length - 1], a * 0.5); } };
/** A cut gem turning, frame by frame. No coins, reels or other casino pictures in these scenes (docs/ANIMATION_SPEC.md). */
export function gem(p: Px, x: number, y: number, r: number, f: number) { const q = ((Math.floor(f) % 4) + 4) % 4, k = r * [0.85, 0.7, 0.45, 0.7][q], top = y - r * 0.45; p.poly([[x - k * 0.6 - 1, y - r - 1], [x + k * 0.6 + 1, y - r - 1], [x + k + 1.5, top], [x, y + r + 1.5], [x - k - 1.5, top]], '#0c3a1c').poly([[x - k * 0.6, y - r], [x + k * 0.6, y - r], [x + k, top], [x, y + r], [x - k, top]], '#54c05a').poly([[x - k * 0.6, y - r], [x + k * 0.6, y - r], [x + k, top], [x - k, top]], '#a8f088').poly([[x - k * 0.3 + q - 1, top], [x + k * 0.35 + q - 1, top], [x, y + r]], '#8fe37a'); if (q === 0) p.dot(x - k * 0.4, y - r * 0.8, '#ffffff').dot(x - k * 0.4 + 1, y - r * 0.8, '#ffffff'); }
export const idle = (s: Stage, from: number) => Math.round(Math.sin((s.t - from) * 2) * 2 * seg(s.t, from, from + 0.8));

// ---------- places ----------
type Tone = readonly [string, string, string];
/** A full arena: rigs with lamps, stands full of people, and a floor in perspective. */
export function arena(s: Stage, tone: Tone, trim: string, seats: readonly string[] = ['#18221d', '#1f2b25', '#28362e', '#33443a']) {
  s.keep('arena', (k) => {
    const { w, h, x, fy } = s, top = fy - 78; k.grad(0, 0, w, h, [[0, tone[0]], [0.42, tone[1]], [0.56, tone[2]], [1, tone[0]]], 16);
    for (let j = 0; j < 9; j++) { const y = top + j * 8; for (let i = -1; i < w / 7 + 1; i++) { const n = j * 211 + i, px = i * 7 + (j % 2) * 3.5 + (rnd(n, 41) - 0.5) * 2, c = seats[Math.min(seats.length - 1, Math.floor(rnd(n, 42) * 2.4 + j * 0.2))], up = rnd(n, 43) > 0.72 ? 1 : 0; k.rect(px - 3, y + 3 - up, 7, 8, c).rect(px - 3, y + 3 - up, 7, 1, blend(c, trim, 0.22)).disc(px + 0.5, y - up, 2.6, blend(c, '#e0b090', 0.22)).rect(px - 1, y - 2 - up, 3, 1, blend(c, '#ffffff', 0.12)); if (up && rnd(n, 44) > 0.4) k.rect(px - 4, y - 5, 1, 6, c).rect(px + 4, y - 5, 1, 6, c); } }
    k.rect(0, fy - 8, w, 8, '#0a0f0c').rect(0, fy - 8, w, 1, trim).rect(0, fy - 6, w, 1, blend(trim, '#000000', 0.6)); for (let i = 0; i < w / 40; i++) nullMark(k, i * 40 + 20, fy - 3, 2, blend(trim, '#000000', 0.35));
    boards(k, s, fy, blend(tone[1], '#000000', 0.25), blend(tone[2], '#000000', 0.12), blend(trim, tone[1], 0.72)); void x;
    for (const y of [9, 15]) k.rect(0, y, w, 1, '#3a463f'); for (let i = 0; i < w / 9; i++) k.line(i * 9, 9, i * 9 + 5, 15, '#2a342e').line(i * 9 + 5, 15, i * 9 + 9, 9, '#2a342e'); for (let i = 0; i < w / 34 + 1; i++) k.rect(i * 34 + 6, 16, 9, 6, '#121815').rect(i * 34 + 6, 16, 9, 1, '#5a6a61').rect(i * 34 + 7, 22, 7, 2, blend(trim, '#ffffff', 0.4)).glow(i * 34 + 10, 24, 14, trim, 0.4);
  });
  // Phones go up in the stands.
  for (let i = 0; i < 26; i++) { const n = Math.floor(s.t * 1.4 + rnd(i, 45)), on = (s.t * 1.4 + rnd(i, 45)) % 1; if (on < 0.3) s.p.rect(rnd(n * 31 + i, 46) * s.w, s.fy - 74 + rnd(n * 31 + i, 47) * 60, 2, 2, '#ffffff', 0.9); }
}
/** Floor tiles that run to a point behind the player. */
export function boards(k: Px, s: Stage, y0: number, a: string, b: string, line: string) {
  const H = s.h - y0 + 1; for (let y = Math.round(y0); y < s.h; y++) { const d = (y - y0 + 4) / H, z = 1 / (d + 0.04), row = Math.floor(z * 1.6), near = y > y0 && Math.floor((1 / ((y - 1 - y0 + 4) / H + 0.04)) * 1.6) !== row; for (let x = 0; x < s.w; x++) { const u = ((x - s.x) * z) / 90, col = Math.floor(u + 1000.5); k.dot(x, y, near ? line : (col + row) % 2 ? a : b); } }
  k.rect(0, y0, s.w, 1, line);
}
/** Night or evening over a horizon: colours from the top down to `y`. */
export const heavens = (k: Px, w: number, y: number, ...stops: Array<[number, string]>) => k.grad(0, 0, w, y, stops, 18);
export function specks(k: Px, w: number, maxY: number, n: number, salt: number, c = '#e8f3ff') { for (let i = 0; i < n; i++) { const y = rnd(i, salt) * maxY, z = rnd(i, salt + 1); k.rect(rnd(i, salt + 2) * w, y, z > 0.94 ? 2 : 1, z > 0.94 ? 2 : 1, c, (0.25 + z * 0.65) * (1 - (y / maxY) * 0.6)); } }
export function skies(s: Stage, n: number, salt: number, maxY: number, c = '#dfeaff') { for (let i = 0; i < n; i++) { const a = Math.max(0, Math.sin(s.t * (0.7 + rnd(i, salt)) + i * 2.1)) ** 3; if (a > 0.15) s.p.star(Math.floor(rnd(i, salt + 1) * s.w), Math.floor(rnd(i, salt + 2) * maxY), a > 0.7 ? 3 : 1, c, a); } }
/** Hills across the whole stage. */
export function hills(k: Px, s: { w: number; h: number }, y: number, amp: number, salt: number, tones: readonly string[], edge?: string) { for (let x = 0; x < s.w; x++) { const top = Math.round(y + Math.sin(x * 0.021 + salt * 2.3) * amp + Math.sin(x * 0.053 + salt * 5.1) * amp * 0.5 + Math.sin(x * 0.17 + salt) * amp * 0.12); for (let v = Math.max(0, top); v < s.h; v++) k.dot(x, v, tones[Math.min(tones.length - 1, Math.floor((v - top) / 12 + ((x * 7 + v * 13) % 5) / 5))]); if (edge) k.dot(x, top, edge); } }
export function wall(k: Px, s: { w: number }, y0: number, y1: number, bw: number, bh: number, tones: readonly string[], salt: number, light?: (x: number, y: number) => number) { const joint = blend(tones[0], '#000000', 0.55); k.rect(0, y0, s.w, y1 - y0, joint); for (let j = 0, y = y0; y < y1; j++, y += bh) for (let i = -1; i * bw < s.w + bw; i++) { const x = i * bw - (j % 2) * (bw >> 1), n = j * 97 + i, l = clamp((light ? light(x + bw / 2, y + bh / 2) : 0.5) + (rnd(n, salt) - 0.5) * 0.3, 0, 0.99), c = tones[Math.floor(l * tones.length)], hh = Math.min(bh - 1, y1 - y); k.rect(x, y, bw - 1, hh, c).rect(x, y, bw - 1, 1, blend(c, '#ffffff', 0.14)).rect(x, y + hh - 1, bw - 1, 1, blend(c, '#000000', 0.3)); if (rnd(n, salt + 1) > 0.75) k.rect(x + 3 + rnd(n, salt + 2) * (bw - 9), y + 2 + rnd(n, salt + 3) * (bh - 6), 3, 1, blend(c, '#000000', 0.35)); } }
/** A zigzag of lightning, the same for one `salt`. */
export function bolt(s: Stage, x0: number, y0: number, x1: number, y1: number, salt: number, a: number, c = '#cdb4ff') { if (a <= 0.03) return; const n = 11, pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, o = (rnd(i, salt) - 0.5) * 34 * Math.sin(k * Math.PI); return [x0 + (x1 - x0) * k + o, y0 + (y1 - y0) * k + (rnd(i, salt + 1) - 0.5) * 6]; }); s.p.path(pts, c, 7, a * 0.3, true).path(pts, c, 3, a).path(pts, '#ffffff', 1, a); for (const i of [3, 6, 8]) { const [bx, by] = pts[i], d = rnd(i, salt + 2) > 0.5 ? 1 : -1; s.p.path([[bx, by], [bx + d * (9 + rnd(i, salt + 3) * 12), by + 11], [bx + d * (14 + rnd(i, salt + 4) * 20), by + 26]], c, 1, a * 0.8); } }
export const at = (x: number, y: number, a: number) => { const c = Math.cos(a), n = Math.sin(a); return (r: number, o: number): Pt => [x + c * r - n * o, y + n * r + c * o]; };
export { inOut };
export type { Px, Pt };

import type { Rarity } from '../../core/loot/loot';
import { Builder, grain, HOLE, LIGHT, ramp, Tex, type Model, type Ramp, type V3 } from './chest3d';

/**
 * The five chests (0.3.65): an old oak trunk, a riveted steel strongbox, a violet casket grown over with crystal, a black iron forge
 * chest with horns, and a gold reliquary. Each has its own shape, so they can be told apart without their colour. All original to NULL.
 */
export const HALF = 0.5, DEPTH = 0.33, BODY = 0.44;
/** Cells of carving for each unit of size. */
const D = 144, WIDE = D, TALL = Math.round(BODY * D), DEEP = Math.round(DEPTH * 2 * D);
const HINGE: V3 = [0, BODY, DEPTH], F = -DEPTH;
/** Material numbers: walls, a second wall, metal, a darker metal, stone, plate, inside. */
const A = 0, B = 1, M = 2, K = 3, G = 4, L = 5, I = 6;

const OAK = ramp('#17100c', '#291a12', '#3f281a', '#583923', '#71492c', '#8a5c38', '#a57448', '#bf9160'), OAK2 = ramp('#140e0b', '#231711', '#362318', '#4b3120', '#624029', '#7a5233', '#926842', '#ac8358');
const IRON = ramp('#0f1213', '#1c2224', '#2c3437', '#40494c', '#586366', '#768285', '#9dabac', '#ced9d8'), DARKIRON = ramp('#0a0c0e', '#14181b', '#20262a', '#2f373b', '#434c50', '#5d686b', '#808c8e', '#aab6b6');
const STEEL = ramp('#091019', '#101f33', '#18314f', '#22476d', '#2f618f', '#437fb0', '#66a5d2', '#a5d6f3'), STEEL2 = ramp('#070c13', '#0d1826', '#14263b', '#1c3653', '#27496d', '#366089', '#4f80a9', '#7faccd');
const SILVER = ramp('#161b26', '#2a3242', '#434e61', '#637085', '#8794a8', '#aebaca', '#d3dce6', '#ffffff');
const VIOLET = ramp('#0f0719', '#1d0d30', '#2e154b', '#432069', '#5b2f89', '#7845aa', '#9c68cb', '#c79eec'), VIOLET2 = ramp('#0a0512', '#150a23', '#211037', '#30184e', '#422567', '#583683', '#7450a1', '#9a77c2');
const AMETHYST = ramp('#2a1050', '#46208a', '#6a35bf', '#8d52e6', '#ae78ff', '#cda4ff', '#e8d1ff', '#ffffff');
const COAL = ramp('#0a0808', '#141010', '#201919', '#2e2524', '#403432', '#574743', '#75615b', '#9c867d'), COAL2 = ramp('#070606', '#0e0b0b', '#171212', '#221b1a', '#302725', '#423633', '#594a46', '#786560');
const COPPER = ramp('#1f0c07', '#3d180c', '#642a13', '#8f411d', '#ba5f2c', '#dc8645', '#f5b374', '#ffe3bd'), HORN = ramp('#1a1310', '#30231b', '#4c3829', '#6d533b', '#907152', '#b3946f', '#d3b993', '#f0e0c2');
const EMBER = ramp('#4a1204', '#8a2707', '#cf4a0d', '#f57a1e', '#ffa63f', '#ffcb70', '#ffe9b0', '#ffffff');
export const GOLD = ramp('#241304', '#4b2a08', '#7c4b0f', '#ad731b', '#d79b2c', '#f3c34d', '#ffe48a', '#fffbe0');
export const GOLD2 = ramp('#1a0e04', '#371f07', '#5d390c', '#875715', '#ae7922', '#cf9c38', '#e9bf5f', '#fbe3a0');
export const LACQUER = ramp('#060706', '#0c0f0d', '#141916', '#1d2520', '#29342d', '#3a4a40', '#5a7163', '#a3bcae');
export const EMERALD = ramp('#0b3a12', '#17641d', '#2c942c', '#55c43f', '#86ea5c', '#baff86', '#dcffbf', '#ffffff');
export const PLATE = ramp('#070a08', '#0c120f', '#131b16', '#1b2620', '#26342c', '#34473c', '#4a6353', '#6f8f7b');

type P2 = [number, number];
/** A lid outline: an upright lip and then a curve over the top. `n` steps make it round, few make it cut. */
const over = (lip: number, high: number, n: number, round = 2, extra = 0.022): P2[] => { const z = DEPTH + extra, p: P2[] = [[-z, 0], [-z, lip]]; for (let i = 1; i < n; i++) { const a = Math.PI - (i / n) * Math.PI, c = Math.cos(a), s = Math.sin(a); p.push([Math.sign(c) * Math.abs(c) ** (2 / round) * z, lip + Math.abs(s) ** (2 / round) * (high - lip)]); } p.push([z, lip], [z, 0]); return p; };
const up = (l: P2[]): P2[] => l.map(([z, y]) => [z, y + BODY]);
const longest = (l: P2[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** Cells from the front edge of a sheet's surface up to a height on its front. */
const rows = (l: P2[]) => Math.round(longest(l) * D);

export const wear = (t: Tex, amount: number, s: number, sx = 3, sy = 3) => t.each((x, y, i) => { t.o[i] += (grain(x, y, sx, sy, s) - 0.5) * amount; });
export const rivet = (t: Tex, x: number, y: number, mat: number, z: number, r = 1.9) => { t.each((X, Y, i) => { const d = Math.hypot(X + 0.5 - x, Y + 0.5 - y); if (d < r + 1 && d >= r) t.o[i] -= 0.16; }, x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3); t.dome(x, y, r, r, mat, z, 2); };
/** Boards with grain, knots and gaps between them. */
function boards(w: number, h: number, each: number, s: number) {
  const t = new Tex(w, h, A);
  t.each((x, y, i) => {
    const n = Math.floor(y / each), k = y - n * each, joint = Math.floor(grain(n * 31, 7, 1, 1, s) * w * 0.6 + w * 0.2), wave = grain(x, y * 2 + n * 40, 26, 5, s) * 5, line = Math.sin((y * 1.5 + wave) * 1.7 + n * 3);
    t.mat[i] = (n + (x > joint ? 1 : 0)) % 2 ? A : B; t.z[i] = k === 0 ? -2.4 : 0; t.o[i] = (grain(x, y, 11, 1.2, s + n) - 0.5) * 0.24 + (line > 0.72 ? -0.1 : 0) - (k === 0 ? 0.2 : 0);
    if (x === joint && k) { t.z[i] = -1.8; t.o[i] -= 0.16; }
  });
  for (let j = 0; j < 4; j++) { const kx = 12 + grain(j * 9, 3, 1, 1, s) * (w - 24), ky = each * (Math.floor(grain(j * 5, 8, 1, 1, s) * (h / each)) + 0.5); t.each((x, y, i) => { const d = Math.hypot((x - kx) / 1.7, y - ky); if (d < 2.8 && t.z[i] === 0) t.o[i] -= d < 1.2 ? 0.26 : 0.13; }, kx - 6, ky - 4, 12, 8); }
  return t;
}
/** Beaten or brushed plate. */
export const plate = (w: number, h: number, mat: number, s: number, beaten = 0) => { const t = new Tex(w, h, mat); wear(t, 0.1, s, 14, 1.4); if (beaten) t.each((x, y, i) => { t.z[i] = grain(x, y, 5, 5, s + 1) * beaten; }); return t; };
/** A raised edge round a surface. */
export const border = (t: Tex, w: number, mat: number, z: number, top = w, foot = w) => { t.rect(0, 0, t.w, top, mat, z); t.rect(0, t.h - foot, t.w, foot, mat, z); t.rect(0, 0, w, t.h, mat, z); t.rect(t.w - w, 0, w, t.h, mat, z); return t; };
/** The shade the lid's lip throws on the top of a wall. */
const shaded = (t: Tex, deep = 9) => t.each((_x, y, i) => { if (y < deep) t.o[i] -= 0.26 * (1 - y / deep); }, 0, 0, t.w, deep);
/** The two strokes of the NULL mark, lit. */
export const mark = (t: Tex, cx: number, cy: number, h: number, w = 2.6) => { for (const d of [-w * 1.05, w * 1.05]) for (let y = 0; y < h; y++) { const x = cx + d + (0.5 - y / h) * h * 0.42; t.each((_x, _y, i) => { t.e[i] = 1; t.z[i] -= 0.4; }, Math.round(x - w / 2), Math.round(cy - h / 2) + y, Math.max(2, Math.round(w)), 1); } };

/** Walls, floor of light, rim and underside, the same for every chest. */
function shell(b: Builder, front: Tex, side: Tex, line: P2[], cover: Tex, cap: Tex, rimMat: number, smooth = true) {
  b.lid = false; const w = HALF, back = side, t = 0.05, y = BODY;
  b.quad([-w, y, F], [w, y, F], [w, 0, F], [-w, 0, F], front); b.quad([w, y, F], [w, y, DEPTH], [w, 0, DEPTH], [w, 0, F], side); b.quad([-w, y, DEPTH], [-w, y, F], [-w, 0, F], [-w, 0, DEPTH], side); b.quad([w, y, DEPTH], [-w, y, DEPTH], [-w, 0, DEPTH], [w, 0, DEPTH], back);
  // The rim, the inner walls and the light on them.
  const rim = new Tex(WIDE, DEEP, rimMat); rim.rect(8, 8, WIDE - 16, DEEP - 16, HOLE, 0); wear(rim, 0.12, 5); b.quad([-w, y, DEPTH], [w, y, DEPTH], [w, y, F], [-w, y, F], rim.done());
  const wall = new Tex(8, 24, LIGHT); wall.each((_x, r, i) => { wall.e[i] = 0.25 + (r / 24) * 0.4; }); const d = y - 0.16, x = w - t, z = DEPTH - t;
  b.quad([-x, y, z], [x, y, z], [x, d, z], [-x, d, z], wall); b.quad([-x, y, -z], [-x, y, z], [-x, d, z], [-x, d, -z], wall); b.quad([x, y, z], [x, y, -z], [x, d, -z], [x, d, z], wall);
  const pool = new Tex(64, 42, LIGHT); pool.each((X, Y, i) => { pool.e[i] = Math.max(0.5, 1.05 - Math.hypot((X - 31.5) / 32, (Y - 20.5) / 21) * 0.55 + (grain(X, Y, 5, 4, 3) - 0.5) * 0.16); }); b.quad([-x, d, z], [x, d, z], [x, d, -z], [-x, d, -z], pool);
  // The lid, its ends and what is under it.
  b.lid = true; const l = up(line), W = HALF + 0.022; b.sheet(-W, W, l, cover, smooth); b.end(W, 1, l, BODY, cap); b.end(-W, -1, l, BODY, cap);
  const under = new Tex(WIDE, DEEP, rimMat); wear(under, 0.12, 9); under.rect(9, 9, WIDE - 18, DEEP - 18, I, -4); 
  const lit = under.done(); for (const s of [-8, 8]) for (let Y = 0; Y < 34; Y++) lit.each((_x, _y, i) => { lit.mat[i] = LIGHT; lit.e[i] = 0.62; }, Math.round(WIDE / 2 + s - (0.5 - Y / 34) * 15 - 4), DEEP / 2 - 17 + Y, 8, 1);
  lit.each((X, Y, i) => { if (lit.mat[i] !== I) return; lit.mat[i] = LIGHT;
    // Quilted lining with a stud where the seams meet.
    const p = (X + Y) % 18, q = (X - Y + 180) % 18, stud = (p < 3 || p > 15) && (q < 3 || q > 15), seam = p < 1 || q < 1, puff = (Math.min(p, 18 - p) + Math.min(q, 18 - q)) / 18;
    lit.e[i] = Math.max(0, 0.36 - Math.hypot((X - WIDE / 2) / WIDE, (DEEP - Y) / DEEP - 0.05) * 0.42 + (stud ? 0.2 : seam ? -0.16 : puff * 0.14 - 0.05) + (grain(X, Y, 1, 1, 77) - 0.5) * 0.1); });
  // Seen from below, so its far edge is the front of the lid.
  b.quad([-W, BODY, F - 0.022], [W, BODY, F - 0.022], [W, BODY, DEPTH + 0.022], [-W, BODY, DEPTH + 0.022], lit);
}
/** The lock with the mark in it, standing off the front, and its hasp on the lid. */
function lock(b: Builder, metal: number, w: number, h: number, shape: (x: number, y: number) => number, y0 = 0.1, dz = 0.05) {
  const tw = Math.round(w * D), th = Math.round(h * D), t = new Tex(tw, th, metal);
  t.each((x, y, i) => { const d = shape(((x + 0.5) / tw) * 2 - 1, ((y + 0.5) / th) * 2 - 1); if (d > 1) t.mat[i] = HOLE; else if (d > 0.72) t.z[i] = 2 + Math.min(1, (1 - d) * 12); else if (d > 0.62) { t.z[i] = 0; t.o[i] = -0.3; } else { t.mat[i] = L; t.z[i] = 0; } });
  t.done(); mark(t, tw / 2, th / 2, Math.round(th * 0.36), Math.max(2, tw * 0.085));
  b.lid = false; const x = w / 2, z = F - dz;
  // A few copies behind each other give it a thick edge.
  const back = new Tex(tw, th, metal); back.each((_x, _y, i) => { if (t.mat[i] === HOLE) back.mat[i] = HOLE; back.o[i] = -0.34; });
  for (let k = 5; k > 0; k--) b.quad([-x, y0 + h, z + (dz * k) / 5], [x, y0 + h, z + (dz * k) / 5], [x, y0, z + (dz * k) / 5], [-x, y0, z + (dz * k) / 5], back);
  b.quad([-x, y0 + h, z], [x, y0 + h, z], [x, y0, z], [-x, y0, z], t); b.light(0, y0 + h / 2, z - 0.01, 0.16, 0.42);
}
const oct = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y), (Math.abs(x) + Math.abs(y)) * 0.74), disc = (x: number, y: number) => Math.hypot(x, y), shield = (x: number, y: number) => Math.max(Math.abs(x) * (y > 0.1 ? 1 + (y - 0.1) * 0.9 : 1), Math.abs(y)), kite = (x: number, y: number) => Math.abs(x) * 0.86 + Math.abs(y) * 0.72 + Math.max(0, Math.abs(x) - 0.75);
const mats = (...r: Array<[Ramp, number]>) => [...r].map(([ramp, shine]) => ({ ramp, shine }));

/** Handles hanging on both ends. */
function handles(b: Builder, mat: number, r = 0.017) { b.lid = false; for (const s of [-1, 1]) { const x = s * HALF, c: V3[] = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; c.push([x + s * (0.03 + Math.sin(a) * 0.035), 0.29 - Math.sin(a) * 0.1, -Math.cos(a) * 0.13]); } b.tube(c, c.map(() => r), 6, b.plain(mat)); for (const z of [-0.13, 0.13]) b.box(Math.min(x, x + s * 0.045), 0.26, z - 0.03, Math.max(x, x + s * 0.045), 0.33, z + 0.03, b.plain(mat, 0, -0.04)); } }

function common(): Model {
  const b = new Builder(mats([OAK, 0], [OAK2, 0], [IRON, 0.7], [DARKIRON, 0.5], [IRON, 0.6], [PLATE, 0.3], [OAK2, 0]), HINGE), line = over(0.065, 0.27, 14, 2.3), n = rows(line);
  const front = boards(WIDE, TALL, 16, 3), side = boards(DEEP, TALL, 16, 8), cover = boards(Math.round(1.044 * D), n, 13, 15), cap = boards(DEEP + 6, Math.round(0.27 * D), 13, 21);
  for (const t of [front, side]) { t.rect(0, TALL - 8, t.w, 8, M, 2.4); wear(t, 0.05, 31); for (let x = 8; x < t.w; x += 16) rivet(t, x, TALL - 4, M, 2.4, 1.6); shaded(t); }
  cover.rect(0, n - 9, cover.w, 9, M, 2.4); cover.rect(0, 0, cover.w, 9, M, 2.4); for (let x = 9; x < cover.w; x += 16) rivet(cover, x, n - 4.5, M, 2.4, 1.6);
  cap.each((x, y, i) => { const u = (x / cap.w) * 2 - 1, d = Math.abs(u) ** 2.3 + (1 - y / cap.h) ** 2.3; if (d > 0.72 || y > cap.h - 8) cap.set(i, M, 2.4); }); rivet(cap, cap.w * 0.5, cap.h - 4, M, 2.4, 1.6);
  [front, side, cover, cap].forEach((t) => t.done()); shell(b, front, side, line, cover, cap, B);
  // Iron straps over the lid and down the front, studded, and shoes on the corners.
  for (const x of [-0.3, 0.3]) {
    const s = plate(13, n, M, 41, 0.8); s.rect(0, 0, 1, n, K, -0.6); s.rect(12, 0, 1, n, K, -0.6); for (let y = 6; y < n; y += 15) rivet(s, 6.5, y, M, 1.4, 2.3); s.mat[0] = M; s.done(); b.lid = true; b.sheet(x - 0.045, x + 0.045, up(line), s, true, 0.017);
    const f = plate(13, TALL, M, 43, 0.8); f.rect(0, 0, 1, TALL, K, -0.6); f.rect(12, 0, 1, TALL, K, -0.6); for (const y of [9, 24, 39, 54]) rivet(f, 6.5, y, M, 1.4, 2.3); shaded(f, 8); b.lid = false; b.box(x - 0.045, 0, F - 0.017, x + 0.045, BODY, F, b.plain(M, 0, -0.08), f.done());
  }
  for (const s of [-1, 1]) for (const z of [F, DEPTH]) { const x = s * HALF, c = plate(13, 20, M, 47, 1); rivet(c, 6.5, 7, M, 1.2, 2); b.box(x - 0.045 + s * 0.02, -0.025, z - 0.045 + Math.sign(z) * 0.02, x + 0.045 + s * 0.02, 0.12, z + 0.045 + Math.sign(z) * 0.02, b.plain(M, 0, -0.06), c.done()); }
  handles(b, K, 0.018); lock(b, M, 0.2, 0.25, shield, 0.11);
  b.lid = true; const h = plate(12, 20, M, 51); rivet(h, 6, 6, M, 1, 2); b.box(-0.05, BODY - 0.09, F - 0.075, 0.05, BODY + 0.07, F - 0.02, b.plain(M, 0, -0.05), h.done());
  return b.m;
}

function uncommon(): Model {
  const b = new Builder(mats([STEEL, 0.55], [STEEL2, 0.45], [SILVER, 0.75], [IRON, 0.6], [STEEL, 0.6], [PLATE, 0.3], [STEEL2, 0.3]), HINGE), z = DEPTH + 0.022, line: P2[] = [[-z, 0], [-z, 0.1], [-z + 0.13, 0.225], [z - 0.13, 0.225], [z, 0.1], [z, 0]], n = rows(line);
  const panel = (t: Tex, x: number, y: number, w: number, h: number) => { t.rect(x, y, w, h, B, -2.2); wear(t, 0.04, 61, 9, 1.5); t.each((X, Y, i) => { if ((X - x + Y - y) % 9 === 0) { t.z[i] -= 0.9; } }, x + 2, y + 2, w - 4, h - 4); };
  const front = plate(WIDE, TALL, A, 5); border(front, 9, M, 2.6, 7, 9); panel(front, 14, 13, 36, 36); panel(front, 94, 13, 36, 36);
  for (const x of [32, 112]) { front.rect(x - 13, 27, 26, 9, K, 1); front.rect(x - 10, 29, 20, 5, L, -0.6); }
  for (const [x, y] of [[4.5, 4], [4.5, 30], [4.5, 58], [139.5, 4], [139.5, 30], [139.5, 58], [36, 58.5], [54, 58.5], [72, 58.5], [90, 58.5], [108, 58.5]]) rivet(front, x, y, M, 2.6, 2);
  const side = plate(DEEP, TALL, A, 7); border(side, 9, M, 2.6, 7, 9); panel(side, 14, 13, DEEP - 28, 36); for (const x of [4.5, DEEP - 4.5]) for (const y of [4, 30, 58]) rivet(side, x, y, M, 2.6, 2);
  const cover = plate(Math.round(1.044 * D), n, A, 9), cw = cover.w; border(cover, 9, M, 2.6, 8, 14); const fold = Math.round(0.28 * D), fr = n - fold; // the front slope ends here
  cover.rect(0, fr - 4, cw, 7, M, 2.6); cover.rect(0, fold - 3, cw, 7, M, 2.6); panel(cover, 15, fold + 8, 48, n - fold * 2 - 16); panel(cover, cw - 63, fold + 8, 48, n - fold * 2 - 16);
  cover.rect(cw / 2 - 5, 0, 10, n, M, 2.6); for (let x = 5; x < cw; x += 14) { rivet(cover, x, n - 7, M, 2.6, 2); rivet(cover, x, fr - 0.5, M, 2.6, 1.6); }
  for (const x of [28, cw - 28]) { cover.rect(x - 15, fr + 9, 30, 8, K, 1); cover.rect(x - 12, fr + 11, 24, 4, L, -0.6); }
  const cap = plate(DEEP + 6, Math.round(0.225 * D), A, 11); cap.each((x, y, i) => { const u = Math.min(x, cap.w - x) / D, v = 1 - y / cap.h, e = Math.min(u, (0.225 - v * 0.225 + 0) * 1, (u * 0.96 + 0.1 - v * 0.225) * 0.7); if (e < 0.05 || y > cap.h - 8) cap.set(i, M, 2.6); });
  [front, side, cover, cap].forEach((t) => t.done());
  for (const x of [32, 112]) front.each((_x, _y, i) => { front.e[i] = 0.95; }, x - 9, 30, 18, 3); for (const x of [28, cw - 28]) cover.each((_x, _y, i) => { cover.e[i] = 0.95; }, x - 11, fr + 12, 22, 2);
  shell(b, front, side, line, cover, cap, M, false); for (const x of [32, 112]) b.light(x / D - 0.5, BODY - 31 / D, F - 0.01, 0.13, 0.4);
  // Corner posts with a cap and a foot, and a carrying bar across the lid.
  b.lid = false; for (const s of [-1, 1]) for (const q of [F, DEPTH]) { const x = s * (HALF + 0.004), Z = q + Math.sign(q) * 0.004, p = plate(12, TALL, M, 13); for (const y of [16, 44]) p.rect(0, y, 12, 2, K, -1.5); b.box(x - 0.042, 0, Z - 0.042, x + 0.042, BODY - 0.012, Z + 0.042, p.done()); b.box(x - 0.062, -0.035, Z - 0.062, x + 0.062, 0.045, Z + 0.062, b.plain(K, 0, 0.05)); }
  b.lid = true; const y = BODY + 0.225; for (const s of [-1, 1]) b.box(s * 0.16 - 0.03, y, -0.05, s * 0.16 + 0.03, y + 0.035, 0.05, b.plain(M)); b.tube([[-0.16, y + 0.03, 0], [-0.12, y + 0.075, 0], [0.12, y + 0.075, 0], [0.16, y + 0.03, 0]], [0.018, 0.022, 0.022, 0.018], 7, b.plain(K, 0, 0.08));
  handles(b, M); lock(b, M, 0.24, 0.27, oct, 0.1, 0.055);
  b.lid = true; const h = plate(18, 22, M, 51); h.rect(4, 4, 10, 9, K, -1); b.box(-0.062, BODY - 0.07, F - 0.08, 0.062, BODY + 0.08, F - 0.02, b.plain(M, 0, -0.05), h.done());
  return b.m;
}

/** A shard of crystal from `p`, leaning along `d`. */
function shard(b: Builder, p: V3, d: V3, len: number, r: number) { const l = Math.hypot(...d), u: V3 = [d[0] / l, d[1] / l, d[2] / l], at = (k: number): V3 => [p[0] + u[0] * len * k, p[1] + u[1] * len * k, p[2] + u[2] * len * k], t = new Tex(12, 20, G); t.each((x, y, i) => { t.o[i] = 0.16 - y * 0.018 + (x % 4 === 0 ? 0.12 : 0); if (y > 13) t.e[i] = 0.4 + (y - 13) * 0.03; }); b.tube([at(0), at(0.68), at(1)], [r * 0.85, r, 0.001], 6, t, true); }

function rare(): Model {
  const b = new Builder(mats([VIOLET, 0.5], [VIOLET2, 0.4], [SILVER, 0.75], [SILVER, 0.5], [AMETHYST, 0.7], [PLATE, 0.3], [VIOLET2, 0.3]), HINGE), line = over(0.07, 0.3, 14, 2), n = rows(line);
  const lacquer = (w: number, h: number, s: number) => { const t = new Tex(w, h, A); t.each((x, y, i) => { t.o[i] = (grain(x, y, 18, 9, s) - 0.5) * 0.16; if (grain(x, y, 1, 1, s + 2) > 0.988) t.o[i] += 0.32; }); return t; };
  const swirl = (t: Tex, x: number, y: number, s: number, f: number) => { t.curl(x, y - f * 7, 8, s > 0 ? Math.PI : 0, s * f * 5.2, M, 1.8); t.curl(x + s * 15, y + f * 2, 6.5, s > 0 ? Math.PI : 0, -s * f * 5, M, 1.8, 0.7); t.line([[x - s * 8, y - f * 7], [x - s * 9, y + f * 7]], 0.8, M, 1.8); t.dome(x + s * 24, y, 1.7, 1.7, M, 1.4, 1.6); };
  const front = lacquer(WIDE, TALL, 3); border(front, 6, M, 2.6, 5, 7); front.rect(8, 7, WIDE - 16, 1, M, 1); front.rect(8, TALL - 10, WIDE - 16, 1, M, 1);
  for (const s of [-1, 1]) { const x = 72 + s * 42; front.gem(x, 32, 10, 15, M, 1, 0); front.gem(x, 32, 7.6, 12, G, 1.6); for (const f of [-1, 1]) { swirl(front, 72 + s * 25, 32 + f * 13, s, f); } }
  const side = lacquer(DEEP, TALL, 5); border(side, 6, M, 2.6, 5, 7); side.gem(DEEP / 2, 34, 9, 14, M, 1, 0); for (const s of [-1, 1]) for (const f of [-1, 1]) swirl(side, DEEP / 2 + s * 16, 32 + f * 12, s, f);
  const cw = Math.round(1.044 * D), cover = lacquer(cw, n, 9); cover.rect(0, n - 10, cw, 10, M, 2.4); cover.rect(0, 0, cw, 10, M, 2.4); cover.rect(0, 0, 8, n, M, 2.4); cover.rect(cw - 8, 0, 8, n, M, 2.4); for (let x = 12; x < cw - 6; x += 9) cover.dome(x, n - 5, 2.4, 2, M, 2.4, 1.8);
  for (const s of [-1, 1]) { swirl(cover, cw / 2 + s * 28, n - 26, s, 1); swirl(cover, cw / 2 + s * 28, n - 50, s, -1); } cover.gem(cw / 2, n - 38, 9, 11, M, 1, 0); cover.gem(cw / 2, n - 38, 6.6, 8.4, G, 1.6);
  const cap = lacquer(DEEP + 6, Math.round(0.3 * D), 12); cap.each((x, y, i) => { const u = (x / cap.w) * 2 - 1, d = u * u + (1 - y / cap.h) ** 2; if (d > 0.74 || y > cap.h - 8) cap.set(i, M, 2.4); }); cap.curl(cap.w / 2, cap.h - 19, 8, Math.PI, 5.4, M, 1.8);
  [front, side, cover, cap].forEach((t) => t.done()); shell(b, front, side, line, cover, cap, M); for (const s of [-1, 1]) b.light(s * 0.29, BODY - 32 / D, F - 0.01, 0.12, 0.34);
  // Clawed feet, and crystal breaking out of two corners.
  b.lid = false; for (const s of [-1, 1]) for (const q of [F, DEPTH]) { const x = s * HALF, Z = Math.sign(q); b.tube([[x, 0.12, q], [x + s * 0.045, 0.06, q + Z * 0.045], [x + s * 0.01, -0.01, q + Z * 0.01], [x + s * 0.045, -0.045, q + Z * 0.045]], [0.05, 0.05, 0.028, 0.036], 7, b.plain(M)); }
  shard(b, [0.47, 0.02, F + 0.02], [0.75, 0.75, -0.55], 0.2, 0.036); shard(b, [0.42, 0, F], [0.25, 0.9, -0.7], 0.15, 0.03); shard(b, [0.5, 0.02, F + 0.12], [1, 0.45, -0.1], 0.15, 0.028); shard(b, [-0.46, 0, F + 0.02], [-0.8, 0.6, -0.5], 0.14, 0.028);
  b.lid = true; const Y = BODY + 0.25; shard(b, [-0.36, Y, -0.08], [-0.25, 1, -0.2], 0.27, 0.05); shard(b, [-0.43, Y - 0.03, -0.13], [-0.7, 0.8, -0.35], 0.21, 0.04); shard(b, [-0.29, Y + 0.01, -0.12], [0.3, 1, -0.4], 0.17, 0.034); shard(b, [-0.4, Y, 0.05], [-0.5, 1, 0.4], 0.19, 0.036); shard(b, [-0.22, Y + 0.02, -0.05], [0.6, 0.8, -0.1], 0.12, 0.026); b.light(-0.36, Y + 0.1, -0.12, 0.17, 0.3);
  shard(b, [0.41, Y, 0.04], [0.45, 1, 0.1], 0.18, 0.038); shard(b, [0.44, Y - 0.03, -0.05], [0.8, 0.7, -0.3], 0.14, 0.03);
  handles(b, M, 0.014); lock(b, M, 0.24, 0.32, kite, 0.07, 0.055);
  return b.m;
}

function epic(): Model {
  const b = new Builder(mats([COAL, 0.35], [COAL2, 0.25], [COPPER, 0.65], [DARKIRON, 0.5], [EMBER, 0.4], [PLATE, 0.3], [HORN, 0.25]), HINGE), line = over(0.075, 0.27, 12, 2.8), n = rows(line);
  /** Black plates split by glowing cracks. */
  const crust = (w: number, h: number, s: number, hot: number) => { const t = new Tex(w, h, A), cell = 15; t.each((x, y, i) => {
    let a = 99, c = 99, id = 0; const cx = Math.floor(x / cell), cy = Math.floor(y / cell); for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const X = (cx + j + 0.15 + grain(cx + j, cy + k, 1, 1, s) * 0.7) * cell, Y = (cy + k + 0.15 + grain(cx + j, cy + k, 1, 1, s + 4) * 0.7) * cell, d = Math.hypot(x - X, (y - Y) * 1.15); if (d < a) { c = a; a = d; id = (cx + j) * 7 + (cy + k) * 13; } else if (d < c) c = d; }
    const gap = c - a, warm = hot * grain(x, y, 34, 22, s + 8); t.mat[i] = id % 2 ? A : B; t.z[i] = Math.min(3, gap * 0.8); t.o[i] = (grain(x, y, 2.5, 2.5, s + 1) - 0.5) * 0.14; if (gap < 1.7) { t.o[i] -= 0.2; if (warm > 0.4) t.e[i] = Math.min(1, 0.45 + warm * 0.6 - gap * 0.12); } else if (gap < 3 && warm > 0.52) t.o[i] += 0.1; }); return t; };
  const band = (t: Tex, x: number, y: number, w: number, h: number) => { t.rect(x, y, w, h, M, 4.4); t.each((_x, _y, i) => { t.o[i] -= 0.2; }, x, y, w, h); if (w > h) { t.rect(x, y + 1, w, h - 2, M, 5); } else t.rect(x + 1, y, w - 2, h, M, 5); };
  const front = crust(WIDE, TALL, 4, 1); band(front, 0, TALL - 9, WIDE, 9); band(front, 0, 0, WIDE, 6); for (const x of [0, 134]) band(front, x, 0, 10, TALL); for (const x of [5, 139]) for (const y of [14, 32, 50]) rivet(front, x, y, M, 5, 2.2); for (let x = 20; x < 130; x += 15) rivet(front, x, TALL - 4.5, M, 5, 2); shaded(front);
  const side = crust(DEEP, TALL, 9, 1); band(side, 0, TALL - 9, DEEP, 9); band(side, 0, 0, DEEP, 6); band(side, 0, 0, 9, TALL); band(side, DEEP - 9, 0, 9, TALL); shaded(side);
  const cw = Math.round(1.044 * D), cover = crust(cw, n, 13, 1.15); band(cover, 0, n - 11, cw, 11); band(cover, 0, 0, cw, 11); for (let x = 8; x < cw; x += 15) rivet(cover, x, n - 5.5, M, 5, 2.2);
  const cap = crust(DEEP + 6, Math.round(0.27 * D), 17, 1); cap.each((x, y, i) => { const u = (x / cap.w) * 2 - 1, d = Math.abs(u) ** 2.8 + (1 - y / cap.h) ** 2.8; if (d > 0.68 || y > cap.h - 8) { cap.set(i, M, 4); } });
  [front, side, cover, cap].forEach((t) => t.done()); shell(b, front, side, line, cover, cap, M); b.light(-0.27, 0.22, F, 0.2, 0.26); b.light(0.27, 0.22, F, 0.2, 0.26);
  // A spine of plates over the lid, horns at its ends, iron paws below.
  b.lid = true; for (const x of [-0.27, 0.27]) { const s = plate(16, n, M, 41, 1); for (let y = 8; y < n; y += 16) { s.gem(8, y, 6, 6, K, 1.4, 0); } s.mat[0] = M; b.sheet(x - 0.055, x + 0.055, up(line), s.done(), true, 0.022); for (const z of [-0.2, -0.04, 0.12]) { const y = BODY + 0.075 + (0.195 * (1 - Math.abs(z / 0.352) ** 2.8) ** (1 / 2.8)); b.tube([[x, y, z], [x, y + 0.05, z - 0.012], [x, y + 0.1, z + 0.012]], [0.034, 0.02, 0.001], 6, b.plain(K, 0, 0.06)); } }
  const horn = new Tex(8, 40, I); horn.each((_x, y, i) => { horn.z[i] = y % 5 === 0 ? -1.4 : 0; horn.o[i] = 0.14 - y * 0.012; }); horn.done();
  for (const s of [-1, 1]) { const x = s * 0.5, y = BODY + 0.15; b.tube([[x - s * 0.02, y, -0.12], [x + s * 0.09, y + 0.02, -0.15], [x + s * 0.165, y + 0.1, -0.19], [x + s * 0.165, y + 0.21, -0.23], [x + s * 0.105, y + 0.3, -0.25]], [0.075, 0.066, 0.052, 0.033, 0.002], 9, horn); b.tube([[x, y, -0.12], [x + s * 0.045, y + 0.003, -0.13]], [0.09, 0.084], 9, b.plain(M)); }
  b.lid = false; for (const s of [-1, 1]) for (const q of [F, DEPTH]) { const x = s * 0.47, Z = Math.sign(q); b.box(x - 0.065, -0.03, q - 0.065, x + 0.065, 0.1, q + 0.065, b.plain(K, 0, 0.02)); for (const d of [-0.04, 0, 0.04]) b.tube([[x + d, 0.03, q + Z * 0.06], [x + d, 0, q + Z * 0.105], [x + d, -0.04, q + Z * 0.12]], [0.022, 0.018, 0.003], 5, b.plain(I, 0, 0.06)); }
  handles(b, K, 0.02); lock(b, M, 0.26, 0.31, (x, y) => Math.max(disc(x, y) * 0.98, 0), 0.085, 0.06);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8, c = Math.cos(a), s = Math.sin(a), y = 0.24; b.tube([[c * 0.115, y + s * 0.14, F - 0.03], [c * 0.165, y + s * 0.195, F - 0.045]], [0.026, 0.002], 5, b.plain(K, 0, 0.08)); }
  return b.m;
}

function legendary(): Model {
  const b = new Builder(mats([LACQUER, 0.55], [LACQUER, 0.4], [GOLD, 0.7], [GOLD2, 0.55], [EMERALD, 0.6], [PLATE, 0.3], [GOLD2, 0.4]), HINGE), line = over(0.085, 0.35, 16, 2.1), n = rows(line);
  const lacquer = (w: number, h: number, s: number) => { const t = new Tex(w, h, A); t.each((x, y, i) => { t.o[i] = (grain(x, y, 16, 8, s) - 0.5) * 0.14; }); return t; };
  const beads = (t: Tex, y: number, x0: number, x1: number, step = 6) => { for (let x = x0; x <= x1; x += step) t.dome(x, y, 2.2, 2.2, M, 2.8, 2); };
  /** A leaf scroll growing outwards from x, y. */
  const leaf = (t: Tex, x: number, y: number, s: number, f: number) => { t.curl(x, y, 9.5, s > 0 ? Math.PI : 0, s * f * 5.4, M, 2, 1.1); t.curl(x + s * 16, y + f * 7, 7, s > 0 ? Math.PI : 0, -s * f * 5.2, M, 2, 0.95); t.curl(x + s * 27, y - f * 2, 5, s > 0 ? Math.PI : 0, s * f * 5, M, 2, 0.8); for (const [a, c] of [[6, 9], [20, -4], [31, 5]]) t.dome(x + s * a, y + f * c, 2.6, 1.6, M, 1.8, 1.6); };
  const front = lacquer(WIDE, TALL, 3); border(front, 5, M, 3, 10, 12); front.rect(0, 9, WIDE, 1, K, 1); beads(front, 5, 4, 141); front.rect(0, TALL - 12, WIDE, 2, K, 1.4); for (let x = 5; x < WIDE; x += 11) front.gem(x, TALL - 5, 4.4, 3.4, K, 3, 0);
  for (const s of [-1, 1]) { front.dome(72 + s * 43, 31, 12.5, 14.5, M, 1.4, 1.4); front.gem(72 + s * 43, 31, 9.5, 12, G, 2, 0); for (const f of [-1, 1]) front.curl(72 + s * 24, 31 + f * 11, 7, s > 0 ? Math.PI : 0, s * f * 5.2, M, 2, 0.95).curl(72 + s * 60, 31 + f * 11, 6, s > 0 ? 0 : Math.PI, -s * f * 5.2, M, 2, 0.9); }
  const side = lacquer(DEEP, TALL, 5); border(side, 5, M, 3, 10, 12); beads(side, 5, 5, DEEP - 4); side.rect(0, TALL - 12, DEEP, 2, K, 1.4); for (let x = 5; x < DEEP; x += 11) side.gem(x, TALL - 5, 4.4, 3.4, K, 3, 0); for (const s of [-1, 1]) for (const f of [-1, 1]) leaf(side, DEEP / 2 + s * 10, 30 + f * 10, s, f);
  const cw = Math.round(1.044 * D), cover = lacquer(cw, n, 9); cover.rect(0, n - 13, cw, 13, M, 3); cover.rect(0, 0, cw, 13, M, 3); beads(cover, n - 6, 5, cw - 4); cover.rect(0, n - 14, cw, 1, K, 1.2);
  for (const s of [-1, 1]) { leaf(cover, cw / 2 + s * 21, n - 31, s, 1); leaf(cover, cw / 2 + s * 21, n - 60, s, -1); }
  for (const x of [cw * 0.5]) { cover.rect(x - 9, 0, 18, n, M, 2.6); for (let y = n - 20; y > 8; y -= 12) cover.gem(x, y, 4.6, 5, G, 3, 0); }
  const cap = lacquer(DEEP + 6, Math.round(0.35 * D), 12); cap.each((x, y, i) => { const u = (x / cap.w) * 2 - 1, d = Math.abs(u) ** 2.1 + (1 - y / cap.h) ** 2.1; if (d > 0.72 || y > cap.h - 11) cap.set(i, M, 3); }); beads(cap, cap.h - 5, 6, cap.w - 4); cap.dome(cap.w / 2, cap.h - 24, 8, 8, M, 1.2, 1.4); cap.gem(cap.w / 2, cap.h - 24, 6, 6, G, 2, 0);
  [front, side, cover, cap].forEach((t) => t.done()); shell(b, front, side, line, cover, cap, M); for (const s of [-1, 1]) b.light(s * 0.3, BODY - 31 / D, F - 0.01, 0.14, 0.32);
  // Gold ribs at the ends of the lid, pillars at the corners, lion-like feet.
  b.lid = true; for (const x of [-0.475, 0.475]) { const s = plate(13, n, M, 41); for (let y = 6; y < n; y += 8) s.gem(6.5, y, 5, 3.4, K, 1.2, 0); s.mat[0] = M; b.sheet(x - 0.047, x + 0.047, up(line), s.done(), true, 0.026); }
  b.lid = false; const drum = new Tex(16, 40, M); drum.each((x, y, i) => { drum.z[i] = x % 4 < 2 ? 1.6 : 0; if (y < 5 || y > 34) drum.z[i] = 2; if (y === 5 || y === 34) drum.o[i] = -0.3; }); drum.done();
  for (const s of [-1, 1]) for (const q of [F, DEPTH]) { const x = s * (HALF + 0.005), Z = q + Math.sign(q) * 0.005; b.tube([[x, 0.03, Z], [x, 0.06, Z], [x, 0.38, Z], [x, 0.43, Z]], [0.066, 0.046, 0.046, 0.064], 10, drum); b.tube([[x, 0.04, Z], [x + s * 0.02, 0, Z + Math.sign(q) * 0.02], [x + s * 0.02, -0.05, Z + Math.sign(q) * 0.02]], [0.05, 0.068, 0.045], 9, b.plain(M)); }
  // A crown on the ridge with a stone in it.
  b.lid = true; const y = BODY + 0.345, ring: V3[] = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * 0.12, y + 0.02, Math.sin(a) * 0.075 - 0.02]; }); b.tube(ring, ring.map(() => 0.02), 6, b.plain(M));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.075 - 0.02, h = i === 0 ? 0.15 : i % 2 ? 0.075 : 0.11; b.tube([[x, y + 0.02, z], [x * 1.18, y + h, z * 1.18]], [0.032, 0.005], 5, b.plain(M, 0, 0.04)); b.tube([[x * 1.19, y + h - 0.01, z * 1.19], [x * 1.2, y + h + 0.012, z * 1.2], [x * 1.2, y + h + 0.03, z * 1.2]], [0.008, 0.016, 0.003], 6, b.plain(i === 0 ? G : M, 0, 0.1)); }
  b.light(0, y + 0.12, -0.11, 0.09, 0.4);
  handles(b, M, 0.018); lock(b, M, 0.25, 0.32, shield, 0.075, 0.06);
  // Wings either side of the lock.
  b.lid = false; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const Y = 0.32 - i * 0.055, l = 0.16 - i * 0.04; b.tube([[s * 0.11, Y - 0.04, F - 0.03], [s * (0.11 + l * 0.55), Y - 0.005, F - 0.045], [s * (0.11 + l), Y + 0.045, F - 0.03]], [0.026, 0.021, 0.002], 6, b.plain(M, 0, 0.03 - i * 0.05)); }
  return b.m;
}

const BUILD: Record<Rarity, () => Model> = { common, uncommon, rare, epic, legendary };
const made = new Map<Rarity, Model>();
/** The model of a chest, carved the first time it is needed. */
export const chestModel = (r: Rarity): Model => { let m = made.get(r); if (!m) made.set(r, (m = BUILD[r]())); return m; };

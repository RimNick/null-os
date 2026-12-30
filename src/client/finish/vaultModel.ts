import { Builder, grain, HOLE, LIGHT, ramp, Tex, type Model, type V3 } from '../loot/chest3d';
import { border, EMERALD, GOLD, GOLD2, mark, plate, PLATE, rivet, wear } from '../loot/chestModels';

/**
 * The Seasonal Bank's safe and the cash that goes into it, carved and lit by the chests' pixel renderer, so they belong to the same
 * world as the chests and the avatars. Original to NULL.
 */
const D = 144;
/** Material numbers. */
const A = 0, B = 1, M = 2, K = 3, G = 4, L = 5, N = 6, P = 7, W = 8;
const STEEL = ramp('#0a110e', '#131e19', '#1d2f27', '#2a4438', '#3b5c4c', '#547a66', '#7fa58d', '#cfe6d6'), STEEL2 = ramp('#070c0a', '#0e1713', '#16231d', '#20332a', '#2c453a', '#3f5d4e', '#5f8370', '#9cbdaa');
const NOTE = ramp('#0f2a14', '#1a4420', '#2a6330', '#3f8541', '#5ea956', '#86ca70', '#b4e893', '#e9ffd2'), NOTE2 = ramp('#0a1f0f', '#123317', '#1c4a22', '#2b6430', '#3f8140', '#5a9f53', '#82c06f', '#b9e39c');
const PAPER = ramp('#3a2a12', '#6b4c1c', '#a0762c', '#cfa045', '#ecc56c', '#f8dd97', '#fff0c4', '#ffffff');
const MATS = [[STEEL, 0.5], [STEEL2, 0.4], [GOLD, 0.7], [GOLD2, 0.55], [EMERALD, 0.6], [PLATE, 0.3], [NOTE, 0.1], [NOTE2, 0.05], [PAPER, 0.2]].map(([r, shine]) => ({ ramp: r as Model['mats'][0]['ramp'], shine: shine as number }));

/** Parts that move or come and go. Piles are `PILE`, `PILE + 1` and so on, in the order they fill up. */
export const DOOR = 1, WHEEL = 2, PILE = 10, PILES = 18;
/** Middle of the round door, its radius, and the line its hinge turns on. */
const CY = 0.49, R = 0.355, FRONT = -0.36, HX = 0.415, HZ = FRONT - 0.02;
/** The middle of the opening, for whatever flies into it. */
export const MOUTH: V3 = [0, CY - 0.04, FRONT + 0.06];
export const FOOT: V3 = [0, -0.05, 0];

/** A wad of notes: `w` wide, `h` high, `d` deep, its band across the middle. */
function wad(b: Builder, x: number, y: number, z: number, w: number, h: number, d: number, s: number) {
  const tw = Math.round(w * D), th = Math.max(4, Math.round(h * D)), td = Math.round(d * D), band = Math.max(2, Math.round(tw * 0.11));
  // The long edge shows the sheets, a little uneven.
  const edge = (n: number) => { const t = new Tex(n, th, N); t.each((X, Y, i) => { const line = Y % 2 === 0; t.mat[i] = line ? N : P; t.z[i] = line ? 0.5 : -0.2; t.o[i] = (grain(X, Y, 9, 1, s) - 0.5) * 0.34 + 0.06; }); return t; };
  const front = edge(tw); front.rect(tw / 2 - band, 0, band * 2, th, W, 1.5, -0.04); front.done();
  const top = new Tex(tw, td, N); top.rect(0, 0, tw, td, P, 0, 0.12).rect(1, 1, tw - 2, td - 2, N, 0, 0.1).rect(3, 3, tw - 6, td - 6, P, -0.5, 0.04);
  for (const q of [0.2, 0.8]) top.dome(tw * q, td / 2, 2.6, 2.6, N, 0, 0.8); top.rect(tw / 2 - band, 0, band * 2, td, W, 1.4, 0.02); top.done();
  b.box(x - w / 2, y, z, x + w / 2, y + h, z + d, edge(td).done(), front, top);
}

/** One loose note, slightly bent, or a wad, around the middle. Turned by `Pose.move`. */
export function cash(kind: 'note' | 'wad'): Model {
  const b = new Builder(MATS, [0, 0, 0]); b.part = DOOR;
  if (kind === 'wad') { wad(b, 0, -0.035, -0.06, 0.25, 0.07, 0.12, 5); return b.m; }
  const tw = 40, th = 19, face = (s: number) => { const t = new Tex(tw, th, P); t.rect(0, 0, tw, th, N, 0, 0.16).rect(2, 2, tw - 4, th - 4, P, -0.6, 0.06).rect(3, 3, tw - 6, th - 6, N, -0.3, -0.02); t.dome(tw / 2, th / 2, 5.4, 5.4, P, 0.4, 1); t.line([[tw / 2 - 2.4, th / 2 + 3], [tw / 2 - 0.4, th / 2 - 3]], 0.7, W, 1.6, 0, 0.3).line([[tw / 2 + 0.6, th / 2 + 3], [tw / 2 + 2.6, th / 2 - 3]], 0.7, W, 1.6, 0, 0.3); for (const q of [7, tw - 7]) t.rect(q - 2, 5, 4, 2, P, 0.4, -0.1).rect(q - 2, th - 7, 4, 2, P, 0.4, -0.1); void s; return t.done(); };
  const f = face(1), n = 6, w = 0.27, h = 0.125, z = (k: number) => Math.sin((k / n) * Math.PI) * 0.035 + (k / n) * 0.02;
  for (let i = 0; i < n; i++) {
    const x0 = (i / n - 0.5) * w, x1 = ((i + 1) / n - 0.5) * w, a: V3 = [x0, h / 2, z(i)], c: V3 = [x1, h / 2, z(i + 1)], d: V3 = [x1, -h / 2, z(i + 1)], e: V3 = [x0, -h / 2, z(i)];
    b.quad(a, c, d, e, f, [i / n, 0, (i + 1) / n, 1]); b.quad(c, a, e, d, f, [1 - (i + 1) / n, 0, 1 - i / n, 1]);
  }
  return b.m;
}

const round = (cx: number, cy: number, r: number, z: number, n = 32): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]; });

export function safe(): Model {
  const b = new Builder(MATS, [0, 0, 0]), X = 0.5, TOP = 0.98, BACK = 0.34, wide = D, tall = Math.round(TOP * D), deep = Math.round((BACK - FRONT) * D);
  // ---- the walls: riveted steel with a gold edge
  const front = plate(wide, tall, A, 5), mid = [wide / 2, tall - CY * D] as const; border(front, 5, M, 3); front.rect(5, 5, wide - 10, 1, K, 0.6, -0.2);
  front.each((x, y, i) => { const d = Math.hypot(x + 0.5 - mid[0], y + 0.5 - mid[1]) / D; if (d < R + 0.012) front.mat[i] = HOLE; else if (d < R + 0.05) front.set(i, B, -1.4, -0.1); });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = wide / 2 + sx * (wide / 2 - 15), y = tall / 2 + sy * (tall / 2 - 15);
    front.dome(x, y, 7.5, 7.5, M, 1, 1.6); front.gem(x, y, 5.4, 5.4, G, 1.8, 0.1);
    front.curl(x - sx * 15, y - sy * 3, 6, sx > 0 ? 0 : Math.PI, sx * sy * 5, M, 1.8, 0.9).curl(x - sx * 3, y - sy * 15, 6, sy > 0 ? Math.PI / 2 : -Math.PI / 2, -sx * sy * 5, M, 1.8, 0.9);
  }
  const panel = (w: number, h: number, s: number) => { const t = plate(w, h, A, s); border(t, 5, M, 3); t.rect(13, 13, w - 26, h - 26, K, 1.2).rect(15, 15, w - 30, h - 30, B, -1.8); wear(t, 0.06, s + 3, 9, 1.5); for (let x = 9; x < w; x += (w - 18) / 5) for (const y of [9.5, h - 9.5]) rivet(t, x, y, M, 0.6, 1.8); for (let y = 9.5 + (h - 19) / 6; y < h - 12; y += (h - 19) / 6) for (const x of [9, w - 9]) rivet(t, x, y, M, 0.6, 1.8); return t; };
  const side = panel(deep, tall, 7), top = panel(wide, deep, 11);
  // A stone in a gold setting on the side, with scrolls above and below it.
  side.dome(deep / 2, tall / 2, 17, 20, M, 1, 2); side.gem(deep / 2, tall / 2, 12.5, 16, G, 2.4, 0.1); for (const f of [-1, 1]) for (const s of [-1, 1]) side.curl(deep / 2 + s * 11, tall / 2 + f * 33, 9, s > 0 ? Math.PI : 0, s * f * 5.3, M, 1.8, 1.2);
  for (const t of [front, side, top]) t.done();
  b.quad([-X, TOP, FRONT], [X, TOP, FRONT], [X, 0, FRONT], [-X, 0, FRONT], front); b.quad([X, TOP, FRONT], [X, TOP, BACK], [X, 0, BACK], [X, 0, FRONT], side); b.quad([-X, TOP, BACK], [-X, TOP, FRONT], [-X, 0, FRONT], [-X, 0, BACK], side); b.quad([-X, TOP, BACK], [X, TOP, BACK], [X, TOP, FRONT], [-X, TOP, FRONT], top);
  // Corner caps and feet.
  for (const sx of [-1, 1]) for (const z of [FRONT, BACK]) for (const y of [0.0, TOP]) { const x = sx * X, c = plate(14, 14, M, 47, 1); rivet(c, 7, 7, K, 1.2, 2.4); c.done(); b.box(x - 0.04, y - 0.04, z - 0.04, x + 0.04, y + 0.04, z + 0.04, c, c, c); }
  for (const sx of [-1, 1]) for (const z of [FRONT + 0.03, BACK - 0.03]) b.tube([[sx * 0.44, -0.02, z], [sx * 0.44, -0.075, z]], [0.06, 0.075], 10, b.plain(K));
  // ---- the round mouth, and the lit room behind it
  b.tube(round(0, CY, R + 0.03, FRONT - 0.012), Array(33).fill(0.03), 7, b.plain(M));
  const wall = new Tex(8, 24, B); wall.each((x, y, i) => { wall.o[i] = 0.1 - (y / 24) * 0.12; void x; }); b.tube([[0, CY, FRONT - 0.01], [0, CY, FRONT + 0.1]], [R + 0.012, R + 0.012], 32, b.plain(B, 0, -0.05));
  const glow = (w: number, h: number, f: (u: number, v: number) => number) => { const t = new Tex(w, h, LIGHT); t.each((x, y, i) => { t.e[i] = Math.max(0.02, f((x + 0.5) / w, (y + 0.5) / h) + (grain(x, y, 2, 2, 9) - 0.5) * 0.05); }); return t; };
  const x = 0.42, y0 = 0.1, y1 = 0.9, z0 = FRONT + 0.1, z1 = 0.28;
  const back = glow(110, 104, (u, v) => { const px = Math.abs((u * 6) % 1 - 0.5) > 0.46 || Math.abs((v * 5) % 1 - 0.5) > 0.46; return 0.66 - Math.hypot(u - 0.5, (v - 0.3) * 0.8) * 0.95 - (px ? 0.12 : 0); });
  b.quad([-x, y1, z1], [x, y1, z1], [x, y0, z1], [-x, y0, z1], back); b.quad([-x, y0, z1], [x, y0, z1], [x, y0, z0], [-x, y0, z0], glow(80, 50, (u, v) => 0.4 - Math.abs(u - 0.5) * 0.5 - v * 0.12));
  const w = glow(50, 80, (u) => 0.12 + u * 0.18); b.quad([-x, y1, z0], [-x, y1, z1], [-x, y0, z1], [-x, y0, z0], w); b.quad([x, y1, z1], [x, y1, z0], [x, y0, z0], [x, y0, z1], glow(50, 80, (u) => 0.3 - u * 0.18)); b.quad([-x, y1, z0], [x, y1, z0], [x, y1, z1], [-x, y1, z1], glow(80, 50, () => 0.1));
  // ---- cash: from the floor up, the row at the back a step ahead of the row in front
  let part = PILE; const pw = 0.215, ph = 0.082;
  const pile = (col: number, row: number, z: number) => { b.part = part; wad(b, (col - 1) * (pw + 0.012) + (grain(part, 3, 1, 1, 2) - 0.5) * 0.02, y0 + 0.02 + row * ph, z + (grain(part, 7, 1, 1, 4) - 0.5) * 0.02, pw, ph - 0.004, 0.15, part); part++; };
  for (let row = 0; row < 6; row++) { for (const c of [1, 0, 2]) if (part < PILE + PILES) pile(c, row, row < 5 ? 0.0 : 0.02); }
  // ---- the door, shut; Pose.move swings it
  b.part = DOOR;
  const n = Math.round(R * 2 * D), c0 = n / 2, face = plate(n, n, A, 13), T = FRONT - 0.075, ring = (t: Tex, r0: number, r1: number, mat: number, z: number, o = 0) => t.each((X2, Y2, i) => { const d = Math.hypot(X2 + 0.5 - c0, Y2 + 0.5 - c0) / c0; if (d >= r0 && d < r1) t.set(i, mat, z, o); });
  // Turned steel: fine circles that catch the lamp.
  face.each((X2, Y2, i) => { const d = Math.hypot(X2 + 0.5 - c0, Y2 + 0.5 - c0); face.o[i] = (Math.floor(d) % 3 === 0 ? -0.07 : 0.02) + (grain(X2, Y2, 7, 7, 3) - 0.5) * 0.08; });
  ring(face, 0.87, 1.01, M, 3); ring(face, 0.84, 0.87, B, -1.6, -0.12); ring(face, 0.5, 0.54, K, 1.6); ring(face, 0, 0.5, B, -1.6, -0.02);
  for (let i = 0; i < 16; i++) { const q = ((i + 0.5) / 16) * Math.PI * 2; rivet(face, c0 + Math.cos(q) * c0 * 0.935, c0 + Math.sin(q) * c0 * 0.935, K, 3, 2.1); }
  for (let i = 0; i < 8; i++) { const q = (i / 8) * Math.PI * 2, at = (r: number): [number, number] => [c0 + Math.cos(q) * c0 * r, c0 + Math.sin(q) * c0 * r]; face.line([at(0.57), at(0.8)], 4.2, B, -1.2, 0, -0.16).line([at(0.58), at(0.79)], 2.7, M, 2.2); }
  const cut = (t: Tex) => t.each((X2, Y2, i) => { if (Math.hypot(X2 + 0.5 - c0, Y2 + 0.5 - c0) > c0) t.mat[i] = HOLE; });
  face.done(); cut(face); b.quad([-R, CY + R, T], [R, CY + R, T], [R, CY - R, T], [-R, CY - R, T], face);
  const inner = plate(n, n, B, 17), Z = FRONT + 0.05; ring(inner, 0.86, 1.01, A, 2); ring(inner, 0.8, 0.86, B, -1.4, -0.12); ring(inner, 0, 0.8, L, -1.4, 0.14);
  for (let i = 0; i < 8; i++) { const q = (i / 8) * Math.PI * 2, at = (r: number): [number, number] => [c0 + Math.cos(q) * c0 * r, c0 + Math.sin(q) * c0 * r]; inner.line([at(0.2), at(0.93)], 2.8, M, 2.4); inner.line([at(0.52), at(0.6)], 4.6, A, 3.2); }
  inner.dome(c0, c0, 15, 15, K, 1, 3); inner.dome(c0, c0, 6, 6, M, 4, 2); inner.done(); cut(inner); b.quad([R, CY + R, Z], [-R, CY + R, Z], [-R, CY - R, Z], [R, CY - R, Z], inner);
  const rim = new Tex(4, 18, A); rim.rect(0, 0, 4, 3, M, 1).rect(0, 10, 4, 2, B, -1.4, -0.14).rect(0, 15, 4, 3, K, 0.6); b.tube([[0, CY, Z], [0, CY, T]], [R, R], 36, rim.done());
  // Bolts that stand out of the edge, and the arms that hold the door.
  for (let i = 0; i < 8; i++) { const q = ((i + 0.5) / 8) * Math.PI * 2, a = Math.cos(q), s = Math.sin(q); b.tube([[a * (R - 0.02), CY + s * (R - 0.02), FRONT + 0.015], [a * (R + 0.008), CY + s * (R + 0.008), FRONT + 0.015]], [0.021, 0.021], 7, b.plain(M)); }
  for (const s of [-1, 1]) b.box(0.24, CY + s * 0.17 - 0.032, T - 0.03, HX + 0.02, CY + s * 0.17 + 0.032, T + 0.005, b.plain(M));
  b.part = 0; for (const s of [-1, 1]) b.tube([[HX, CY + s * 0.17 - 0.06, HZ - 0.06], [HX, CY + s * 0.17 + 0.06, HZ - 0.06]], [0.032, 0.032], 9, b.plain(K));
  // The wheel, on a post, with the lit mark in its hub.
  b.part = WHEEL; const F2 = T - 0.075, wr = 0.148;
  b.tube([[0, CY, T + 0.01], [0, CY, F2]], [0.035, 0.035], 10, b.plain(K)); b.tube(round(0, CY, wr, F2, 24), Array(25).fill(0.018), 7, b.plain(M));
  for (let i = 0; i < 5; i++) { const q = (i / 5) * Math.PI * 2 + 0.31, a = Math.cos(q), s = Math.sin(q); b.tube([[a * 0.05, CY + s * 0.05, F2], [a * 0.2, CY + s * 0.2, F2]], [0.015, 0.013], 6, b.plain(M)); b.tube([[a * 0.19, CY + s * 0.19, F2], [a * 0.205, CY + s * 0.205, F2], [a * 0.235, CY + s * 0.235, F2]], [0.012, 0.026, 0.008], 8, b.plain(M, 0, 0.06)); }
  b.part = DOOR; const hub = new Tex(22, 22, M); hub.each((X2, Y2, i) => { const d = Math.hypot(X2 + 0.5 - 11, Y2 + 0.5 - 11) / 11; if (d > 1) hub.mat[i] = HOLE; else if (d > 0.78) hub.z[i] = 1.6; else hub.set(i, L, 0); }); hub.done(); mark(hub, 11, 11, 10, 2.4);
  const hr = 0.074; b.quad([-hr, CY + hr, F2 - 0.024], [hr, CY + hr, F2 - 0.024], [hr, CY - hr, F2 - 0.024], [-hr, CY - hr, F2 - 0.024], hub); b.tube([[0, CY, F2 + 0.01], [0, CY, F2 - 0.023]], [hr, hr], 14, b.plain(K));
  return b.m;
}

/** Puts the door at `open` (0 shut, 1 wide) with the wheel turned by `turn`. */
export const swing = (open: number, turn: number) => {
  const a = open * 1.98, c = Math.cos(a), s = Math.sin(a), wc = Math.cos(turn), ws = Math.sin(turn);
  return (p: V3, part: number, turnOnly: boolean): V3 => {
    if (part >= PILE) return p;
    let [x, y, z] = p;
    if (part === WHEEL) { const v = turnOnly ? y : y - CY, u = x; x = u * wc - v * ws; y = u * ws + v * wc + (turnOnly ? 0 : CY); }
    const dx = turnOnly ? x : x - HX, dz = turnOnly ? z : z - HZ; x = dx * c - dz * s; z = dx * s + dz * c;
    return turnOnly ? [x, y, z] : [x + HX, y, z + HZ];
  };
};
/** The middle of the shut door, where its light sits. */
export const HUB: V3 = [0, CY, FRONT - 0.17];

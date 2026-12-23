import type { AchievementDef } from '../../core/cosmetics/items';
import type { BossId } from '../../core/boss/bosses';
import { bossSolids } from '../boss/bosses';

/**
 * Trophies as real solids, drawn on the same coarse grid as the avatars and the bosses, so they can be turned all the way
 * round. A trophy is a list of rounded solids and flat triangles in one metal; `castTrophy` draws it from any side. No DOM.
 */
type V = [number, number, number];
/** Centre, three half axes, and how light the material was before casting. */
type Blob = { c: V; a: V; b: V; d: V; lum: number };
/** Corners with their normals. `tone` shifts the metal lighter or darker, and `stone` leaves it out of the metal. */
type Tri = { p: [V, V, V]; n: [V, V, V]; tone: number; stone: boolean };
export type Trophy = { blobs: Blob[]; tris: Tri[]; ramp: string[]; /** Rounds off the bottom of a bust. */ bust: boolean };

export const WIDE = 96, TALL = 116;
const MID = WIDE / 2, FLOOR = 110;
export type Metal = 'gold' | 'silver' | 'amethyst' | 'emerald' | 'stone';
const RAMP: Record<Metal, string[]> = {
  gold: ['#2e1d05', '#6b4710', '#a87420', '#dcae4e', '#f6dc96', '#fffbe0'], silver: ['#141a18', '#3b4642', '#6c7a74', '#9fada7', '#d3ddd8', '#ffffff'],
  amethyst: ['#1c0d33', '#402069', '#6b3da6', '#9d66db', '#cfa8ff', '#f8efff'], emerald: ['#06251a', '#0f4a33', '#1f7a54', '#46ad7c', '#93e0b6', '#eafff2'],
  stone: ['#0c110e', '#18201c', '#242e29', '#323e38', '#435149', '#566459'],
};

// ---------- shapes: x right, y down, z towards you, turning about x = 0 ----------
const norm = ([x, y, z]: V): V => { const n = Math.hypot(x, y, z) || 1; return [x / n, y / n, z / n]; };
const cross = (a: V, b: V, c: V): V => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); };
class Cast {
  blobs: Blob[] = []; tris: Tri[] = [];
  private tone = 0; private stone = false;
  as(tone: number, stone = false) { this.tone = tone; this.stone = stone; return this; }
  tri(a: V, b: V, c: V, n?: [V, V, V]) { const f = n ?? ((k) => [k, k, k] as [V, V, V])(cross(a, b, c)); this.tris.push({ p: [a, b, c], n: f, tone: this.tone, stone: this.stone }); return this; }
  quad(a: V, b: V, c: V, d: V) { return this.tri(a, b, c).tri(a, c, d); }
  ball(x: number, y: number, z: number, r: number) { this.blobs.push({ c: [x, y, z], a: [r, 0, 0], b: [0, r, 0], d: [0, 0, r], lum: 0.5 + this.tone }); return this; }
  tube(pts: Array<[number, number, number, number]>) { for (let i = 0; i < pts.length - 1; i++) { const [p, q] = [pts[i], pts[i + 1]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 1.2); for (let j = 0; j <= n; j++) { const k = j / n; this.ball(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, p[3] + (q[3] - p[3]) * k); } } return this; }
  /** Turned on a lathe: [radius, y] from top to bottom. */
  lathe(line: Array<[number, number]>, seg = 30) {
    for (let i = 0; i < line.length - 1; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1], ny = r0 - r1, nr = y1 - y0, l = Math.hypot(ny, nr) || 1;
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, b = ((s + 1) / seg) * Math.PI * 2, at = (r: number, y: number, q: number): V => [Math.cos(q) * r, y, Math.sin(q) * r], nn = (q: number): V => [(Math.cos(q) * nr) / l, ny / l, (Math.sin(q) * nr) / l];
        const A = at(r0, y0, a), B = at(r0, y0, b), C = at(r1, y1, b), D = at(r1, y1, a), na = nn(a), nb = nn(b);
        if (r0 > 0) this.tri(A, B, C, [na, nb, nb]); if (r1 > 0) this.tri(A, C, D, [na, nb, na]);
      }
    }
    return this;
  }
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number) { return this.plate([[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]], hz, 0, z); }
  /** A flat shape with thickness and a bevel, both faces the same. Corners go clockwise on the page. */
  plate(shape: Array<[number, number]>, half: number, bevel = 1.6, z = 0) {
    const n = shape.length, cx = shape.reduce((s, p) => s + p[0], 0) / n, cy = shape.reduce((s, p) => s + p[1], 0) / n;
    const inner = shape.map(([x, y]): [number, number] => { const l = Math.hypot(x - cx, y - cy) || 1, k = Math.max(0, 1 - bevel / l); return [cx + (x - cx) * k, cy + (y - cy) * k]; });
    for (const [i, j, k] of ears(inner)) for (const s of [1, -1]) this.tri([...inner[i], z + half * s] as V, [...inner[j], z + half * s] as V, [...inner[k], z + half * s] as V, ((q: V) => [q, q, q])([0, 0, s]) as [V, V, V]);
    const edge = Math.max(0, half - bevel);
    for (let i = 0; i < n; i++) {
      const a = shape[i], b = shape[(i + 1) % n], ia = inner[i], ib = inner[(i + 1) % n], o = norm([b[1] - a[1], -(b[0] - a[0]), 0]);
      const put = (p: V, q: V, r: V, t: V, m: V) => { const nn: [V, V, V] = [m, m, m]; this.tri(p, q, r, nn).tri(p, r, t, nn); };
      put([a[0], a[1], z + edge], [b[0], b[1], z + edge], [b[0], b[1], z - edge], [a[0], a[1], z - edge], o);
      if (bevel) for (const s of [1, -1]) put([a[0], a[1], z + edge * s], [b[0], b[1], z + edge * s], [ib[0], ib[1], z + half * s], [ia[0], ia[1], z + half * s], norm([o[0], o[1], s]));
    }
    return this;
  }
}
/** Cut a simple outline into triangles. */
function ears(p: Array<[number, number]>): Array<[number, number, number]> {
  const left = p.map((_, i) => i), out: Array<[number, number, number]> = [];
  const area = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  const way = Math.sign(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) || 1;
  for (let guard = 0; left.length > 3 && guard < 400; guard++) {
    const i = guard % left.length, a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
    if (area(a, b, c) * way <= 0 || left.some((q) => q !== a && q !== b && q !== c && area(a, b, q) * way >= 0 && area(b, c, q) * way >= 0 && area(c, a, q) * way >= 0)) continue;
    out.push([a, b, c]); left.splice(i, 1);
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  return out;
}

/** The base everything stands on: dark stone, a metal ring and a name plate on the front and the back. */
function plinth(c: Cast) {
  return c.as(0).lathe([[0, 78], [13, 78], [15, 81], [15, 84], [0, 84]]).as(0, true).lathe([[0, 84], [23, 84], [25, 87], [25, 101], [30, 103], [30, FLOOR], [0, FLOOR]])
    .as(0.04).box(0, 94, 0, 13, 3.4, 25.8);
}
const ICON: Record<AchievementDef['icon'], (c: Cast) => void> = {
  trophy: (c) => { c.lathe([[15, 24], [20.5, 23], [21, 25], [20, 38], [16, 49], [9, 56], [4.5, 60], [3.6, 66], [5, 71], [11, 76], [12, 79]]).as(-0.3).lathe([[0, 34], [12, 33], [18.5, 25]]).as(0); for (const s of [1, -1]) c.tube([[s * 19, 28, 0, 2.7], [s * 27, 27, 0, 2.9], [s * 31, 33, 0, 3], [s * 29, 42, 0, 2.9], [s * 22, 48, 0, 2.7], [s * 15, 50, 0, 2.3]]); c.as(0.12).plate(star(0, 38, 8.5, 3.7), 21.5, 0.8); },
  shield: (c) => { c.as(0.1).plate([[0, 12], [23, 20], [23, 44], [17, 60], [0, 74], [-17, 60], [-23, 44], [-23, 20]], 5, 3).as(-0.12).plate([[0, 19], [17, 25], [17, 43], [12.5, 56], [0, 67], [-12.5, 56], [-17, 43], [-17, 25]], 5.8, 0.6).as(0.15); for (const x of [-7, 5]) c.plate([[x + 3, 30], [x + 10, 30], [x + 1, 56], [x - 6, 56]], 7.4, 0.6); c.as(0).lathe([[4, 70], [5, 79]]); },
  bolt: (c) => { c.as(0.12).plate([[8, 6], [-19, 46], [-2, 46], [-9, 78], [20, 34], [3, 34], [14, 6]], 6, 2.4); },
  candle: (c) => { for (const [x, y, h, w, t] of [[-19, 58, 13, 6, 28], [0, 47, 18, 6.6, 20], [19, 33, 22, 7, 5]]) c.as(0).box(x, t + 34, 0, 1.4, 34, 1.4).as(0.12).box(x, y, 0, w, h, w); c.as(0).box(0, 76, 0, 28, 2.4, 9); },
  crown: (c) => {
    c.lathe([[21, 56], [22.5, 58], [22.5, 70], [24, 72], [24, 77], [20, 78]]).as(-0.25).lathe([[0, 60], [20.5, 56]]).as(0);
    for (let i = 0; i < 6; i++) { const at = (q: number, r: number, y: number): V => { const a = ((i + q) / 6) * Math.PI * 2 + Math.PI / 6; return [Math.sin(a) * r, y, Math.cos(a) * r]; }; const n = (q: number): V => { const v = at(q, 1, 0); return [v[0], -0.12, v[2]]; };
      const L = at(-0.5, 22, 60), T = at(0, 25.5, 26), R = at(0.5, 22, 60), nl = n(-0.5), nt = n(0), nr = n(0.5); c.tri(L, T, R, [nl, nt, nr]); c.as(0.14); const tip = at(0, 25.5, 24); c.ball(tip[0], tip[1], tip[2], 3.6); const gem = at(0, 23.5, 65); c.as(0.3).ball(gem[0], gem[1], gem[2], 2.8).as(0); }
  },
  eye: (c) => { c.as(0.08).plate([[-29, 42], [-18, 28], [-6, 22], [6, 22], [18, 28], [29, 42], [18, 56], [6, 62], [-6, 62], [-18, 56]], 4.4, 2.6).as(0.1).ball(0, 42, 0, 14.5).as(-0.38).plate(ring(0, 42, 7.5), 13.6, 0).as(0.4).plate(ring(-2, 40, 2.6), 14.6, 0).as(0).lathe([[4, 60], [4, 72], [9, 79]]); },
};
const ring = (x: number, y: number, r: number): Array<[number, number]> => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
const star = (x: number, y: number, R: number, r: number): Array<[number, number]> => Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r : R; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });

const lumOf = (hex: string) => (parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11) / 255;
export function badgeTrophy(icon: AchievementDef['icon'], metal: Metal): Trophy { const c = plinth(new Cast()); c.as(0); ICON[icon](c); return { blobs: c.blobs, tris: c.tris, ramp: RAMP[metal], bust: false }; }
/** The boss's bust from its own sculpture, at a little over half size, standing on the base. */
export function bossTrophy(id: BossId, metal: Metal = 'gold'): Trophy {
  const c = plinth(new Cast()), K = 0.6, all = bossSolids(id), light = all.map((s) => lumOf(s[7].ramp[Math.floor(s[7].ramp.length / 2)])), lo = Math.min(...light), hi = Math.max(...light);
  all.forEach(([x, y, z, rx, ry, rz, rot, m], i) => {
    if (y - ry > 126) return;
    const a = (rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    c.blobs.push({ c: [(x - 64) * K, 2 + y * K, (z - 4) * K], a: [cs * rx * K, sn * rx * K, 0], b: [-sn * ry * K, cs * ry * K, 0], d: [0, 0, rz * K], lum: m.glow ? 1.15 : 0.32 + 0.4 * ((light[i] - lo) / (hi - lo || 1)) });
  });
  return { blobs: c.blobs, tris: c.tris, ramp: RAMP[metal], bust: true };
}

const L = norm([-0.52, -0.62, 0.58]), PITCH = 0.2;
/** Draw it turned by `yaw`. WIDE × TALL colours, row by row; '' is empty. */
export function castTrophy(t: Trophy, yaw: number): string[] {
  const N = WIDE * TALL, zb = new Float32Array(N).fill(-1e9), tone = new Float32Array(N), stone = new Uint8Array(N), out = new Array<string>(N).fill('');
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH), low = 74;
  const turn = ([x, y, z]: V): V => { const a = x * cy + z * sy, b = -x * sy + z * cy; return [a, y * cp + b * sp, b * cp - y * sp]; };
  /** The picture's origin: x = 0 in the middle and the floor near the bottom edge. */
  const drop = FLOOR - FLOOR * cp - 2;
  const lit = (nx: number, ny: number, nz: number) => { const h = nx * -0.3 + ny * -0.42 + nz * 0.86; return 0.1 + 0.68 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]) + (h > 0.93 ? (h - 0.93) * 4.5 : 0); };
  for (const b of t.blobs) {
    const [X, Y, Z] = turn(b.c), a = turn(b.a), q = turn(b.b), d = turn(b.d);
    // The outline of a turned ellipsoid: S = M·Mᵀ gives its width and height, and its inverse the surface.
    const s = (i: number, j: number) => a[i] * a[j] + q[i] * q[j] + d[i] * d[j], A = s(0, 0), B = s(0, 1), C = s(0, 2), D = s(1, 1), E = s(1, 2), F = s(2, 2);
    const i0 = D * F - E * E, i1 = C * E - B * F, i2 = B * E - C * D, det = A * i0 + B * i1 + C * i2; if (det <= 1e-9) continue;
    const a11 = i0 / det, a12 = i1 / det, a13 = i2 / det, a22 = (A * F - C * C) / det, a23 = (B * C - A * E) / det, a33 = (A * D - B * B) / det, rx = Math.sqrt(A), ry = Math.sqrt(D), cx = X + MID, cY = Y + drop;
    for (let py = Math.max(0, Math.floor(cY - ry)); py <= Math.min(TALL - 1, Math.ceil(cY + ry)); py++) for (let px = Math.max(0, Math.floor(cx - rx)); px <= Math.min(WIDE - 1, Math.ceil(cx + rx)); px++) {
      const x = px + 0.5 - cx, y = py + 0.5 - cY, h = a13 * x + a23 * y, k = h * h - a33 * (a11 * x * x + 2 * a12 * x * y + a22 * y * y - 1);
      if (k <= 0) continue;
      const z = (-h + Math.sqrt(k)) / a33, i = py * WIDE + px; if (Z + z <= zb[i]) continue;
      if (t.bust && py > 52) { const l = 30 - (py - 52) * 0.95; if (py > low || Math.abs(px + 0.5 - MID) > l) continue; }
      const nx = a11 * x + a12 * y + a13 * z, ny = a12 * x + a22 * y + a23 * z, nz = a13 * x + a23 * y + a33 * z, n = Math.hypot(nx, ny, nz) || 1;
      zb[i] = Z + z; tone[i] = lit(nx / n, ny / n, nz / n) + (b.lum - 0.5) * 0.5; stone[i] = 0;
    }
  }
  for (const f of t.tris) {
    const p = f.p.map(turn), [A, B, C] = p.map((v): V => [v[0] + MID, v[1] + drop, v[2]]), w = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(w) < 1e-6) continue;
    const m = f.n.map(turn), x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(WIDE - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(TALL - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const x = px + 0.5, y = py + 0.5, v = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / w, u = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / w, k = 1 - v - u;
      if (v < -0.001 || u < -0.001 || k < -0.001) continue;
      const z = A[2] * k + B[2] * v + C[2] * u, i = py * WIDE + px; if (z <= zb[i]) continue;
      let nx = m[0][0] * k + m[1][0] * v + m[2][0] * u, ny = m[0][1] * k + m[1][1] * v + m[2][1] * u, nz = m[0][2] * k + m[1][2] * v + m[2][2] * u; const n = Math.hypot(nx, ny, nz) || 1, side = nz < 0 ? -1 : 1; nx *= side / n; ny *= side / n; nz *= side / n;
      zb[i] = z; tone[i] = lit(nx, ny, nz) + f.tone; stone[i] = f.stone ? 1 : 0;
    }
  }
  for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {
    const i = y * WIDE + x; if (zb[i] < -1e8) continue;
    let v = tone[i], open = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, j = Y * WIDE + X; if (X < 0 || Y < 0 || X >= WIDE || Y >= TALL || zb[j] < -1e8) open = true; else if (zb[j] - zb[i] > 3.5) v -= 0.12; }
    const ramp = stone[i] ? RAMP.stone : t.ramp, top = ramp.length - 1;
    out[i] = open ? ramp[0] : ramp[Math.max(0, Math.min(top, Math.floor(v * (top + 1) + (((x + y) % 2) - 0.5) * 0.16)))];
  }
  return out;
}

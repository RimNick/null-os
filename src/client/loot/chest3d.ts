/**
 * The chests' pixel renderer (0.3.65). Each chest is a small solid model with carved surfaces: every surface has a height map, so planks,
 * rivets and scrollwork catch the same lamp as the shape they sit on. It is drawn cell by cell into a small picture that is shown enlarged,
 * and colours come from short hand-picked ramps, so it reads as pixel art like the avatars and bosses. No canvas in here, so it can be tested.
 */
export type V3 = [number, number, number];
export const PITCH = 0.4, DIST = 4.2;

const hex = (h: string): V3 => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export type Ramp = V3[];
/** Colours from dark to light. */
export const ramp = (...c: string[]): Ramp => c.map(hex);
const noise = (x: number, y: number, s: number) => { let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(s + 13, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise, stretched by `sx` and `sy`. */
export const grain = (x: number, y: number, sx: number, sy: number, s: number) => { const X = x / sx, Y = y / sy, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (noise(i, j, s) * (1 - a) + noise(i + 1, j, s) * a) * (1 - b) + (noise(i, j + 1, s) * (1 - a) + noise(i + 1, j + 1, s) * a) * b; };

/** A carved surface. `z` is height in cells, `o` lighter or darker, `e` light of its own. The top left corner is 0, 0. */
export class Tex {
  mat: Uint8Array; z: Float32Array; o: Float32Array; e: Float32Array; bx: Float32Array; by: Float32Array;
  constructor(public w: number, public h: number, mat = 0) { const n = w * h; this.mat = new Uint8Array(n).fill(mat); this.z = new Float32Array(n); this.o = new Float32Array(n); this.e = new Float32Array(n); this.bx = new Float32Array(n); this.by = new Float32Array(n); }
  /** Change every cell of a box for which `f` has something to say. */
  each(f: (x: number, y: number, i: number) => void, x0 = 0, y0 = 0, w = this.w, h = this.h) { for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y0 + h)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x0 + w)); x++) f(x, y, y * this.w + x); return this; }
  set(i: number, mat: number, z: number, o = 0) { this.mat[i] = mat; this.z[i] = z; this.o[i] = o; this.e[i] = 0; }
  rect(x0: number, y0: number, w: number, h: number, mat: number, z: number, o = 0) { return this.each((_x, _y, i) => this.set(i, mat, z, o), x0, y0, w, h); }
  /** Rounded across: a bar, a cable or a rivet. */
  dome(cx: number, cy: number, rx: number, ry: number, mat: number, z: number, up: number) { return this.each((x, y, i) => { const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2; if (d <= 1) this.set(i, mat, z + Math.sqrt(1 - d) * up); }, cx - rx, cy - ry, rx * 2 + 1, ry * 2 + 1); }
  /** A cut stone: four or more slopes meeting in a flat top. */
  gem(cx: number, cy: number, rx: number, ry: number, mat: number, z: number, e = 0.35) { return this.each((x, y, i) => { const u = Math.abs(x + 0.5 - cx) / rx, v = Math.abs(y + 0.5 - cy) / ry, d = u + v; if (d <= 1) { const up = Math.min(0.55, 1 - d) * 5; this.set(i, mat, z + up, x + 0.5 < cx !== y + 0.5 < cy ? -0.08 : 0.06); this.e[i] = d < 0.45 ? e + 0.25 : e; } }, cx - rx, cy - ry, rx * 2 + 1, ry * 2 + 1); }
  /** A raised or cut line through points. `e` makes it shine. */
  line(p: Array<[number, number]>, r: number, mat: number, z: number, e = 0, o = 0) {
    for (let k = 1; k < p.length; k++) { const [ax, ay] = p[k - 1], [bx, by] = p[k], n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) || 1; for (let j = 0; j <= n; j++) { const cx = ax + ((bx - ax) * j) / n, cy = ay + ((by - ay) * j) / n; this.each((x, y, i) => { if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) { this.set(i, mat, z, o); this.e[i] = e; } }, cx - r - 1, cy - r - 1, r * 2 + 2, r * 2 + 2); } }
    return this;
  }
  /** A curl of metal: starts at the foot and winds in. */
  curl(x: number, y: number, r: number, from: number, turn: number, mat: number, z: number, w = 0.8) { const p: Array<[number, number]> = []; for (let k = 0; k <= 26; k++) { const a = from + (turn * k) / 26, q = r * (1 - (k / 26) * 0.8); p.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } return this.line(p, w, mat, z); }
  /** Work out which way each cell faces, and darken the ones that sit in a corner. */
  done() {
    const { w, h, z } = this, at = (x: number, y: number) => z[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    this.each((x, y, i) => {
      this.bx[i] = Math.max(-1.6, Math.min(1.6, (at(x - 1, y) - at(x + 1, y)) * 0.42)); this.by[i] = Math.max(-1.6, Math.min(1.6, (at(x, y - 1) - at(x, y + 1)) * 0.42));
      let sum = 0; for (const [a, b] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2], [-1, 0], [0, -1], [0, -2], [-1, -1]]) sum += Math.max(0, at(x + a, y + b) - z[i]);
      this.o[i] -= Math.min(0.3, (sum / 12) * 0.13);
    });
    return this;
  }
}

type Quad = { p: [V3, V3, V3, V3]; n: V3[]; uv: number[]; tex: Tex; lid: boolean; solid: boolean; /** Moves on its own, or can be left out (`Pose.move`, `Pose.show`). 0 = the body. */ part: number };
export type Light = { at: V3; lid: boolean; r: number; a: number };
export type Model = { quads: Quad[]; lights: Light[]; mats: Array<{ ramp: Ramp; shine: number }>; hinge: V3 };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Puts a model together out of faces, boxes, turned shapes and bent tubes. */
export class Builder {
  m: Model; lid = false; part = 0; private flats = new Map<string, Tex>();
  constructor(mats: Model['mats'], hinge: V3) { this.m = { quads: [], lights: [], mats, hinge }; }
  plain(mat: number, e = 0, o = 0) { const k = `${mat}:${e}:${o}`; let t = this.flats.get(k); if (!t) { t = new Tex(1, 1, mat); t.e[0] = e; t.o[0] = o; this.flats.set(k, t); } return t; }
  /** Corners as seen from outside: top left, top right, bottom right, bottom left. */
  quad(a: V3, b: V3, c: V3, d: V3, tex: Tex, uv = [0, 0, 1, 1], n?: V3[]) { const f = unit(cross(sub(b, a), sub(d, a))); this.m.quads.push({ p: [a, b, c, d], n: n ?? [f, f, f, f], uv, tex, lid: this.lid, solid: !n, part: this.part }); }
  /** A box; `front` is the carved surface on the side towards the player. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: Tex, front = side, top = side) {
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], front); this.quad([x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], side); this.quad([x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], side);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top); this.quad([x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1], side);
  }
  /** A tube through points with its own width at each: horns, handles, legs. `sharp` keeps the facets, for crystals. */
  tube(c: V3[], r: number[], seg: number, tex: Tex, sharp = false) {
    const rings = c.map((p, i) => { const d = unit(sub(c[Math.min(c.length - 1, i + 1)], c[Math.max(0, i - 1)])), u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])), v = cross(d, u); return Array.from({ length: seg }, (_, k) => { const a = ((k + 0.5) / seg) * Math.PI * 2, n: V3 = [u[0] * Math.cos(a) + v[0] * Math.sin(a), u[1] * Math.cos(a) + v[1] * Math.sin(a), u[2] * Math.cos(a) + v[2] * Math.sin(a)]; return { n, p: [p[0] + n[0] * r[i], p[1] + n[1] * r[i], p[2] + n[2] * r[i]] as V3 }; }); });
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < seg; k++) { const a = rings[i][k], b = rings[i][(k + 1) % seg], d = rings[i - 1][k], e = rings[i - 1][(k + 1) % seg], mid = unit([a.n[0] + b.n[0], a.n[1] + b.n[1], a.n[2] + b.n[2]]); this.quad(a.p, b.p, e.p, d.p, tex, [k / seg, 1 - i / (rings.length - 1), (k + 1) / seg, 1 - (i - 1) / (rings.length - 1)], sharp ? [mid, mid, mid, mid] : [a.n, b.n, e.n, d.n]); }
  }
  /** A bent sheet: `line` is its outline from the front edge over to the back as [z, y]. The surface wraps over it, its bottom row at the front. */
  sheet(x0: number, x1: number, line: Array<[number, number]>, tex: Tex, smooth = true, out = 0) {
    const nrm = line.map((_, i): V3 => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; return unit([0, b[0] - a[0], -(b[1] - a[1])]); }), len = [0];
    for (let i = 1; i < line.length; i++) len.push(len[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const at = (i: number, x: number): V3 => [x, line[i][1] + nrm[i][1] * out, line[i][0] + nrm[i][2] * out], all = len[len.length - 1];
    for (let i = 1; i < line.length; i++) this.quad(at(i, x0), at(i, x1), at(i - 1, x1), at(i - 1, x0), tex, [0, 1 - len[i] / all, 1, 1 - len[i - 1] / all], smooth ? [nrm[i], nrm[i], nrm[i - 1], nrm[i - 1]] : undefined);
    if (out) for (const [x, s] of [[x0, -1], [x1, 1]]) for (let i = 1; i < line.length; i++) { const a = at(i - 1, x), b = at(i, x), c: V3 = [x, line[i][1], line[i][0]], d: V3 = [x, line[i - 1][1], line[i - 1][0]]; if (s > 0) this.quad(a, b, c, d, this.plain(tex.mat[0], 0, -0.1)); else this.quad(b, a, d, c, this.plain(tex.mat[0], 0, -0.1)); }
  }
  /** The flat end under a sheet, on the right (`s` = 1) or the left. */
  end(x: number, s: number, line: Array<[number, number]>, y0: number, tex: Tex) {
    const zs = line.map((p) => p[0]), z0 = Math.min(...zs), zw = Math.max(...zs) - z0, top = Math.max(...line.map((p) => p[1])), uv = (z: number, y: number) => [s > 0 ? (z - z0) / zw : 1 - (z - z0) / zw, 1 - (y - y0) / (top - y0)];
    for (let i = 1; i < line.length; i++) { const [az, ay] = line[i - 1], [bz, by] = line[i]; if (bz - az < 1e-6) continue; const q: Array<[number, number]> = s > 0 ? [[az, ay], [bz, by], [bz, y0], [az, y0]] : [[bz, by], [az, ay], [az, y0], [bz, y0]]; this.quad([x, q[0][1], q[0][0]], [x, q[1][1], q[1][0]], [x, q[2][1], q[2][0]], [x, q[3][1], q[3][0]], tex, q.flatMap(([z, y]) => uv(z, y))); }
  }
  light(x: number, y: number, z: number, r: number, a: number) { this.m.lights.push({ at: [x, y, z], lid: this.lid, r, a }); }
}

export type Pose = { yaw: number; open: number; /** 0 to 1, how bright its own lights are. */ beat: number; light: V3; glow: V3; /** Where a part's point (or, with `turnOnly`, a direction on it) is in this pose. */ move?: (p: V3, part: number, turnOnly: boolean) => V3; show?: (part: number) => boolean };
/** Fixed edges for the picture, in units of size, so several pictures of one model line up. */
export type Frame = { l: number; r: number; t: number; b: number };
/** The still parts of a model, drawn once and kept with their depth, so a moving part can be drawn into them. */
export type Base = { frame: Frame; data: Uint8ClampedArray; depth: Float32Array };
export type Sprite = { w: number; h: number; /** The cell that sits at the given point. */ ox: number; oy: number; data: Uint8ClampedArray };
/** Where a point of the model lands, in units of the chest's size. */
export function place(p: V3, yaw: number): [number, number, number] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH), x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy, y1 = p[1] - 0.3, y2 = y1 * cp + z1 * sp, z2 = -y1 * sp + z1 * cp, d = DIST / (DIST + z2);
  return [x1 * d, -y2 * d, d];
}
const spin = (n: V3, yaw: number): V3 => { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH), x = n[0] * cy + n[2] * sy, z = -n[0] * sy + n[2] * cy; return [x, n[1] * cp + z * sp, -n[1] * sp + z * cp]; };
/** The lid turns about its hinge. */
export const hinged = (p: V3, h: V3, open: number, turnOnly = false): V3 => { const a = open * 1.95, c = Math.cos(a), s = Math.sin(a); if (turnOnly) return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; const y = p[1] - h[1], z = p[2] - h[2]; return [p[0], h[1] + y * c - z * s, h[2] + y * s + z * c]; };

const KEY = unit([-0.38, 0.66, -0.78]), RIM = unit([0.8, 0.35, 0.25]);
/** Draw the model `N` cells wide. With `frame` it makes the base (part 0 only, no outline yet); with `base` it draws only the parts, into a copy of it. */
export function render(m: Model, N: number, pose: Pose, base?: Base, frame = base?.frame): Sprite & { depth: Float32Array } {
  // The picture is as large as the chest in this pose, so no horn or crown is ever cut off.
  const { move, show } = pose, quads = base ? m.quads.filter((q) => q.part && (!show || show(q.part))) : frame ? m.quads.filter((q) => !q.part) : show ? m.quads.filter((q) => !q.part || show(q.part)) : m.quads, pts = quads.map((q) => q.p.map((p) => place(q.part && move ? move(p, q.part, false) : q.lid ? hinged(p, m.hinge, pose.open) : p, pose.yaw))); let l0 = 0, r0 = 0, t0 = 0, b0 = 0;
  for (const q of pts) for (const [x, y] of q) { l0 = Math.min(l0, x); r0 = Math.max(r0, x); t0 = Math.min(t0, y); b0 = Math.max(b0, y); }
  if (frame) { l0 = frame.l; r0 = frame.r; t0 = frame.t; b0 = frame.b; }
  const ox = Math.ceil(-l0 * N) + 3, oy = Math.ceil(-t0 * N) + 3, W = ox + Math.ceil(r0 * N) + 3, H = oy + Math.ceil(b0 * N) + 3, data = base ? base.data.slice() : new Uint8ClampedArray(W * H * 4), depth = base ? base.depth.slice() : new Float32Array(W * H), rgb = shine(pose.light), own = shine(pose.glow);
  for (const [qi, q] of quads.entries()) {
    const P = pts[qi].map(([x, y, d]) => [ox + x * N, oy + y * N, d] as V3);
    if (q.solid && (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]) <= 0 && (P[2][0] - P[0][0]) * (P[3][1] - P[0][1]) - (P[3][0] - P[0][0]) * (P[2][1] - P[0][1]) <= 0) continue;
    const rot = (v: V3) => spin(q.part && move ? move(v, q.part, true) : q.lid ? hinged(v, m.hinge, pose.open, true) : v, pose.yaw), Ns = q.n.map(rot), T = rot(unit(sub(q.p[1], q.p[0]))), B = rot(unit(sub(q.p[3], q.p[0]))), g = q.uv, UV = g.length === 8 ? [[g[0], g[1]], [g[2], g[3]], [g[4], g[5]], [g[6], g[7]]] : [[g[0], g[1]], [g[2], g[1]], [g[2], g[3]], [g[0], g[3]]], t = q.tex;
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
      const [ax, ay, aw] = P[i], [bx, by, bw] = P[j], [cx, cy, cw] = P[k], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-4) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5, b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area, c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area, a = 1 - b - c;
        if (a < -1e-5 || b < -1e-5 || c < -1e-5) continue;
        const w = a * aw + b * bw + c * cw, o = y * W + x; if (w <= depth[o]) continue;
        const u = (a * UV[i][0] * aw + b * UV[j][0] * bw + c * UV[k][0] * cw) / w, v = (a * UV[i][1] * aw + b * UV[j][1] * bw + c * UV[k][1] * cw) / w;
        const s = Math.max(0, Math.min(t.h - 1, Math.floor(v * t.h))) * t.w + Math.max(0, Math.min(t.w - 1, Math.floor(u * t.w)));
        if (t.mat[s] === HOLE) continue;
        depth[o] = w;
        const e = t.e[s];
        if (t.mat[s] === LIGHT) { put(data, o * 4, rgb, e); continue; }
        const hx = t.bx[s], hy = t.by[s]; let nx = Ns[i][0] * a + Ns[j][0] * b + Ns[k][0] * c + T[0] * hx, ny = Ns[i][1] * a + Ns[j][1] * b + Ns[k][1] * c + T[1] * hx, nz = Ns[i][2] * a + Ns[j][2] * b + Ns[k][2] * c + T[2] * hx;
        nx += B[0] * hy; ny += B[1] * hy; nz += B[2] * hy;
        const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
        const mt = m.mats[t.mat[s]], lit = Math.max(0, nx * KEY[0] + ny * KEY[1] + nz * KEY[2]), edge = Math.max(0, nx * RIM[0] + ny * RIM[1] + nz * RIM[2]);
        // A polished surface shows the lamp and a dark floor instead of an even spread of light.
        const ry = 2 * -nz * ny, rx = 2 * -nz * nx, flash = Math.max(0, Math.min(1, (ry * 0.75 - rx * 0.5 - 0.42) * 2.4));
        const level = 0.13 + lit * (0.72 - mt.shine * 0.1) + edge * 0.12 + flash * mt.shine * 0.5 + t.o[s];
        const R = mt.ramp, idx = Math.max(0, Math.min(R.length - 1, Math.round(level * (R.length - 1)))), col = R[idx], O = o * 4;
        if (e > 0) { const k2 = Math.min(1, e * (0.35 + 0.65 * pose.beat)); if (k2 > 0.3) { put(data, O, own, k2 * 0.7 + (idx / R.length) * 0.35); continue; } }
        data[O] = col[0]; data[O + 1] = col[1]; data[O + 2] = col[2]; data[O + 3] = 255;
      }
    }
  }
  if (frame && !base) return { w: W, h: H, ox, oy, data, depth };
  // One dark cell around the whole chest, and a darker cell where one part stands in front of another.
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const o = y * W + x, near = Math.max(depth[o - 1], depth[o + 1], depth[o - W], depth[o + W]), O = o * 4;
    if (!depth[o]) { if (near && !data[O + 3]) { data[O] = 9; data[O + 1] = 10; data[O + 2] = 12; data[O + 3] = 254; } } else if (near - depth[o] > 0.011) for (let k = 0; k < 3; k++) data[O + k] *= 0.6;
  }
  return { w: W, h: H, ox, oy, data, depth };
}
/** Material numbers with a meaning of their own: the light inside, and nothing at all. */
export const LIGHT = 254, HOLE = 255;
const shine = (c: V3): Ramp => [0.16, 0.36, 0.62, 0.86, 1].map((k) => c.map((v) => v * k) as V3).concat([0.35, 0.7, 0.95].map((k) => c.map((v) => v + (255 - v) * k) as V3));
const put = (d: Uint8ClampedArray, o: number, r: Ramp, e: number) => { const c = r[Math.max(0, Math.min(r.length - 1, Math.round(e * (r.length - 1))))]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };

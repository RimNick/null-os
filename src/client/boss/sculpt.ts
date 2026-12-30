/**
 * A tiny sculptor for the bosses: solid shapes, lit from the upper left, drawn on a coarse grid with a few tones per
 * material, so a boss sits beside the pixel avatars. Parts throw shadows on each other, and lit eyes colour what is near them. No DOM: the result is plain pixels. Provisional art.
 */
export type Material = {
  /** Dark to light. */
  ramp: string[];
  tex?: 'fur' | 'scale' | 'groove' | 'cloth' | 'feather';
  /** Hard and polished: horn, metal, porcelain. Gets a bright spot. */
  shiny?: boolean;
  /** Lit from inside: drawn flat, and again on the glow layer. */
  glow?: boolean;
};
export type Pixels = { size: number; body: (string | null)[]; glow: (string | null)[] };
type Point = [x: number, y: number, z: number, r: number];

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, k: number) => { const q = rgb(b); return `#${rgb(a).map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')}`; };
/** A tone halfway between every two, so round shapes turn smoothly without a checkerboard. */
const fine = new Map<string[], string[]>();
const smooth = (ramp: string[]) => { let f = fine.get(ramp); if (!f) fine.set(ramp, f = ramp.flatMap((c, i) => (i ? [mix(ramp[i - 1], c, 0.5), c] : [c]))); return f; };
const wrap = (v: number, n: number) => ((v % n) + n) % n;

const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const L = (() => { const v = [-0.52, -0.66, 0.54], n = Math.hypot(...v); return v.map((a) => a / n); })();

export class Sculpt {
  private z: Float32Array; private nx: Float32Array; private ny: Float32Array; private mat: (Material | null)[];
  private flip = false;
  private over: Array<[number, number, string, boolean]> = [];
  constructor(readonly size = 128, private rim = '#ffffff') {
    this.z = new Float32Array(size * size).fill(-1e9); this.nx = new Float32Array(size * size); this.ny = new Float32Array(size * size); this.mat = new Array(size * size).fill(null);
  }
  /** Draw the same thing on both sides. */
  both(draw: (s: Sculpt) => void) { draw(this); this.flip = true; draw(this); this.flip = false; return this; }
  /** A rounded solid. `rot` turns it on the page, in degrees. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, m: Material, rot = 0) {
    const N = this.size; if (this.flip) { x = N - x; rot = -rot; }
    const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180), R = Math.max(rx, ry) + 1;
    for (let py = Math.max(0, Math.floor(y - R)); py <= Math.min(N - 1, Math.ceil(y + R)); py++) for (let px = Math.max(0, Math.floor(x - R)); px <= Math.min(N - 1, Math.ceil(x + R)); px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry, q = 1 - u * u - v * v;
      if (q <= 0) continue;
      const w = Math.sqrt(q), d = z + w * rz, i = py * N + px;
      if (d <= this.z[i]) continue;
      const a = u / rx, b = v / ry, e = w / rz, n = Math.hypot(a, b, e);
      this.z[i] = d; this.nx[i] = (a * c - b * s) / n; this.ny[i] = (a * s + b * c) / n; this.mat[i] = m;
    }
    return this;
  }
  /** A tapering tube through the points. */
  tube(pts: Point[], m: Material, flat = 1) {
    for (let k = 0; k < pts.length - 1; k++) {
      const p = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]];
      const steps = Math.max(4, Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1], p[2][2] - p[1][2]) * 1.2));
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, at = (q: number) => 0.5 * (2 * p[1][q] + (p[2][q] - p[0][q]) * t + (2 * p[0][q] - 5 * p[1][q] + 4 * p[2][q] - p[3][q]) * t * t + (3 * p[1][q] - p[0][q] - 3 * p[2][q] + p[3][q]) * t ** 3);
        const r = Math.max(0.6, at(3)); this.ball(at(0), at(1), at(2), r, r, r * flat, m);
      }
    }
    return this;
  }
  /** Flat pixels on top, from rows of letters. */
  px(x: number, y: number, rows: string, key: Record<string, string>, glow = false) {
    rows.split('/').forEach((row, j) => [...row].forEach((ch, i) => { if (key[ch]) this.over.push([this.flip ? this.size - 1 - x - i : x + i, y + j, key[ch], glow]); }));
    return this;
  }
  /** How much of the lamp a cell sees: 1 in the open, down to 0 behind another part. */
  private lamp(x: number, y: number) {
    const N = this.size, z0 = this.z[y * N + x]; let block = 0;
    for (let d = 2; d < 46; d += d < 12 ? 1 : 2) {
      const X = Math.round(x + L[0] * d), Y = Math.round(y + L[1] * d); if (X < 0 || Y < 0 || X >= N || Y >= N) break;
      const over = this.z[Y * N + X] - (z0 + L[2] * d + 1.5);
      if (over > 0) block = Math.max(block, Math.min(1, over / 3));
    }
    return 1 - block;
  }
  /** How deep a cell lies in a fold between parts, 0 to 1. */
  private fold(x: number, y: number) {
    const N = this.size, z0 = this.z[y * N + x]; let sum = 0;
    for (const r of [2, 5]) for (let k = 0; k < 8; k++) {
      const X = Math.round(x + Math.cos(k * 0.785) * r), Y = Math.round(y + Math.sin(k * 0.785) * r);
      if (X >= 0 && Y >= 0 && X < N && Y < N) sum += Math.max(0, Math.min(1, (this.z[Y * N + X] - z0 - r * 0.4) / 8));
    }
    return Math.min(1, sum / 7);
  }
  /** The surface of a material, as a change of light. */
  private texture(m: Material, x: number, y: number, nx: number, ny: number) {
    switch (m.tex) {
      case 'fur': { // single hairs that fall outwards from the middle, over broader locks
        const lean = x < this.size / 2 ? 0.3 : -0.3, col = Math.floor(x + y * lean), long = 5 + Math.floor(hash(col, 3) * 5), v = y + hash(col, 7) * long;
        const lock = Math.floor((x + y * lean) / 5), w = wrap(y + hash(lock, 5) * 13 + Math.abs(wrap(x + y * lean, 5) - 2) * 1.5, 13);
        return (hash(col, Math.floor(v / long)) - 0.5) * 0.2 + (w > 11 ? -0.1 : w < 3 ? 0.06 : 0);
      }
      case 'scale': {
        const row = Math.floor(y / 4), u = wrap(x + (row % 2) * 3, 6) - 2.5, v = wrap(y, 4) + Math.abs(u) * 0.7;
        return v > 3.6 ? -0.12 : v < 1.2 ? 0.07 : 0;
      }
      case 'groove': { const v = Math.floor(wrap(x + y * 0.35, 5)); return v === 0 ? -0.2 : v === 1 ? 0.05 : 0; }
      case 'cloth': return Math.sin(x * 0.42 + Math.sin(y * 0.045) * 1.6) * 0.06;
      case 'feather': { const p = Math.hypot(nx, ny); return p < 0.3 ? 0.16 : wrap(Math.floor(y + p * 6), 5) === 0 ? -0.1 : 0.03; }
      default: return 0;
    }
  }
  render(): Pixels {
    const N = this.size, body: Pixels['body'] = new Array(N * N).fill(null), glow: Pixels['glow'] = new Array(N * N).fill(null);
    const lights: Array<[number, number, string]> = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, m = this.mat[i]; if (!m) continue;
      const nx = this.nx[i], ny = this.ny[i], nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      if (m.glow) { body[i] = glow[i] = m.ramp[Math.round(nz * (m.ramp.length - 1))]; lights.push([x, y, m.ramp[1]]); continue; }
      const ramp = smooth(m.ramp), top = ramp.length - 1, face = nx * L[0] + ny * L[1] + nz * L[2], seen = this.lamp(x, y);
      let t = 0.19 + 0.86 * Math.max(0, face) * (0.42 + 0.58 * seen) - this.fold(x, y) * 0.2;
      t += this.texture(m, x, y, nx, ny) * (0.55 + 0.45 * seen);
      if (m.shiny && seen > 0.6 && face > 0.93) t += 0.3;
      // Where one shape stands in front of another, the one behind gets a dark line.
      let edge = false, open = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const j = Y * N + X; if (!this.mat[j]) open = true; else if (this.z[j] - this.z[i] > 4) edge = true; }
      if (edge) t -= 0.26;
      t -= Math.max(0, (y / N - 0.72)) * 0.9;
      const k = Math.max(0, Math.min(top, Math.floor(t * (top + 1))));
      body[i] = ramp[k];
      // A thin light from behind, on the right: bright at the edge, and a trace of it one cell further in.
      const last = (n: number) => x + n >= N || !this.mat[i + n];
      if (nx > 0.55 && !edge && y < N * 0.86 && x < N - 2 && last(1)) body[i] = mix(ramp[k], this.rim, 0.72);
      else if (nx > 0.55 && !edge && y < N * 0.86 && x < N - 2 && last(2)) body[i] = mix(ramp[k], this.rim, 0.26);
      else if (open) body[i] = ramp[0];
    }
    // Glowing eyes throw a little of their colour on the skin around them.
    const spill = new Map<number, [number, string]>();
    for (const [x, y, c] of lights) for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
      const X = x + dx, Y = y + dy, j = Y * N + X, d = Math.hypot(dx, dy); if (X < 0 || Y < 0 || X >= N || Y >= N || d > 7 || !body[j] || glow[j]) continue;
      const k = d < 2 ? 0.34 : d < 4 ? 0.2 : 0.09; if (k > (spill.get(j)?.[0] ?? 0)) spill.set(j, [k, c]);
    }
    for (const [j, [k, c]] of spill) body[j] = mix(body[j]!, c, k);
    for (const [x, y, c, g] of this.over) if (x >= 0 && y >= 0 && x < N && y < N) { body[y * N + x] = c; if (g) glow[y * N + x] = c; }
    return { size: N, body, glow };
  }
}

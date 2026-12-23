/**
 * A tiny sculptor for the bosses: solid shapes, lit from the upper left, drawn on a coarse grid with a few tones per
 * material, so a boss sits beside the pixel avatars. No DOM: the result is plain pixels. Provisional art.
 */
export type Material = {
  /** Dark to light. */
  ramp: string[];
  tex?: 'fur' | 'scale' | 'groove' | 'cloth' | 'metal';
  /** Lit from inside: drawn flat, and again on the glow layer. */
  glow?: boolean;
};
export type Pixels = { size: number; body: (string | null)[]; glow: (string | null)[] };
export type Solid = [x: number, y: number, z: number, rx: number, ry: number, rz: number, rot: number, m: Material];
type Point = [x: number, y: number, z: number, r: number];

const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const L = (() => { const v = [-0.52, -0.66, 0.54], n = Math.hypot(...v); return v.map((a) => a / n); })();

export class Sculpt {
  private z: Float32Array; private nx: Float32Array; private ny: Float32Array; private mat: (Material | null)[];
  private flip = false;
  private over: Array<[number, number, string, boolean]> = [];
  /** Every rounded solid as it was placed, so the same figure can be cast as a trophy and seen from any side. */
  readonly solids: Solid[] = [];
  constructor(readonly size = 128, private rim = '#ffffff') {
    this.z = new Float32Array(size * size).fill(-1e9); this.nx = new Float32Array(size * size); this.ny = new Float32Array(size * size); this.mat = new Array(size * size).fill(null);
  }
  /** Draw the same thing on both sides. */
  both(draw: (s: Sculpt) => void) { draw(this); this.flip = true; draw(this); this.flip = false; return this; }
  /** A rounded solid. `rot` turns it on the page, in degrees. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, m: Material, rot = 0) {
    const N = this.size; if (this.flip) { x = N - x; rot = -rot; }
    this.solids.push([x, y, z, rx, ry, rz, rot, m]);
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
  /** A flat armour plate with bevelled edges. `tilt` leans its face (right, down), so neighbouring plates catch different light. */
  slab(x: number, y: number, z: number, hw: number, hh: number, m: Material, rot = 0, tilt: [number, number] = [0, 0], bevel = 2.5) {
    const N = this.size; if (this.flip) { x = N - x; rot = -rot; tilt = [-tilt[0], tilt[1]]; }
    const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), R = Math.hypot(hw, hh) + 1;
    for (let py = Math.max(0, Math.floor(y - R)); py <= Math.min(N - 1, Math.ceil(y + R)); py++) for (let px = Math.max(0, Math.floor(x - R)); px <= Math.min(N - 1, Math.ceil(x + R)); px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, u = dx * c + dy * s, v = -dx * s + dy * c;
      const qx = Math.max(0, Math.abs(u) - hw + bevel) / bevel, qy = Math.max(0, Math.abs(v) - hh + bevel) / bevel, q = 1 - qx * qx - qy * qy;
      if (q <= 0) continue;
      const d = z + Math.sqrt(q) * bevel - (dx * tilt[0] + dy * tilt[1]) * 0.6, i = py * N + px;
      if (d <= this.z[i]) continue;
      const nu = Math.sign(u) * qx, nv = Math.sign(v) * qy, X = nu * c - nv * s + tilt[0], Y = nu * s + nv * c + tilt[1], n = Math.hypot(X, Y, Math.sqrt(q));
      this.z[i] = d; this.nx[i] = X / n; this.ny[i] = Y / n; this.mat[i] = m;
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
  render(): Pixels {
    const N = this.size, body: Pixels['body'] = new Array(N * N).fill(null), glow: Pixels['glow'] = new Array(N * N).fill(null);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, m = this.mat[i]; if (!m) continue;
      const nx = this.nx[i], ny = this.ny[i], nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), top = m.ramp.length - 1;
      if (m.glow) { body[i] = glow[i] = m.ramp[Math.round(nz * top)]; continue; }
      let t = 0.16 + 0.78 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      if (m.tex === 'fur') t += (hash(Math.floor(x + ny * 3), Math.floor(y / 3 + nx * 4)) - 0.5) * 0.24;
      if (m.tex === 'scale') t += ((x + (Math.floor(y / 3) % 2) * 2) % 4 === 0 || y % 3 === 0 ? -0.1 : 0.05);
      if (m.tex === 'groove') t += Math.floor(x + y * 0.35) % 5 === 0 ? -0.24 : 0;
      if (m.tex === 'metal') { const h = nx * -0.3 + ny * -0.42 + nz * 0.86; t = t * 0.8 + (h > 0.94 ? (h - 0.94) * 4 : 0) + ((x + y) % 41 < 3 ? 0.07 : 0) - (y / N) * 0.08; }
      if (m.tex === 'cloth') t += Math.sin(x * 0.55 + Math.sin(y * 0.09) * 2) * 0.09;
      // Where one shape stands in front of another, the one behind falls into shadow.
      let edge = false, open = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const j = Y * N + X; if (!this.mat[j]) open = true; else if (this.z[j] - this.z[i] > 4) edge = true; }
      if (edge) t -= 0.34;
      t -= Math.max(0, (y / N - 0.72)) * 0.9;
      const k = Math.max(0, Math.min(top, Math.floor(t * (top + 1) + (((x + y) % 2) - 0.5) * 0.18)));
      body[i] = m.ramp[k];
      // A thin light from behind, on the right.
      if (nx > 0.62 && nz < 0.72 && !edge && y < N * 0.86 && (x + 1 >= N || !this.mat[i + 1] || !this.mat[Math.min(N * N - 1, i + 2)])) body[i] = this.rim;
      else if (open) body[i] = m.ramp[0];
    }
    for (const [x, y, c, g] of this.over) if (x >= 0 && y >= 0 && x < N && y < N) { body[y * N + x] = c; if (g) glow[y * N + x] = c; }
    return { size: N, body, glow };
  }
}

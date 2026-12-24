/**
 * Bends a 40 × 40 avatar so it looks alive without redrawing it: the head turns towards something, the chest breathes and
 * a poke squashes it. Each output pixel asks which avatar pixel it shows, so the edges stay hard at every angle and any
 * mix of face, hat, mask and hair works. Pure numbers, no DOM.
 */
export type Bend = {
  /** Where the head is turned, in avatar pixels: right and down are positive. About ±2 at most. */
  turnX: number; turnY: number;
  /** How far the chest is raised, 0 to 1. */
  breath: number;
  /** Height of the figure: 1 is normal, 0.9 is squashed. The width makes up for it. */
  tall: number;
  /** Lean of the head, in radians. */
  tilt: number;
  /** Raised off the ground, in avatar pixels. */
  hop: number;
};
export const REST: Bend = { turnX: 0, turnY: 0, breath: 0, tall: 1, tilt: 0, hop: 0 };

export const GRID = 40;
/** Room around the avatar for a jump or a stretch, in avatar pixels: `PAD` each side and `TOP` above. */
export const PAD = 4, TOP = 8;
export const OUT = GRID + PAD * 2;
const MID = 19.5, NECK = 31;

/** Fill `out` (OUT × scale wide, GRID + TOP high) with the bent avatar. `src` holds 40 × 40 packed colours, or `fine` times as many each way. */
export function warp(src: Uint32Array, out: Uint32Array, scale: number, b: Bend, fine = 1) {
  const across = GRID * fine, w = OUT * scale, h = (GRID + TOP) * scale, wide = 1 + (b.tall - 1) * 0.6;
  out.fill(0);
  for (let j = 0; j < h; j++) {
    // The feet stay put while the body squashes, and the chest rises a little with each breath.
    let y = GRID - (GRID - ((j + 0.5) / scale - TOP + b.hop)) / b.tall;
    if (y >= GRID || y < -TOP) continue;
    y += b.breath * 0.7 * Math.min(1, (GRID - y) / (GRID - NECK));
    // The head moves as one piece above the collar and the neck takes up the difference.
    const head = Math.min(1, Math.max(0, (34 - y) / 4)), c = Math.cos(b.tilt * head), s = Math.sin(b.tilt * head), dy = y - NECK, tx = head * b.turnX, ty = head * b.turnY;
    for (let i = 0, k = j * w; i < w; i++, k++) {
      const dx = ((i + 0.5) / scale - PAD - 0.5 - MID) * wide;
      let sx = MID + dx, sy = y;
      if (head > 0) {
        sx = MID + dx * c + dy * s; sy = NECK - dx * s + dy * c;
        // Eyes and nose stand closer to you than the ears, so they travel further. That is what reads as turning.
        const u = (sx - MID) / 14, v = (sy - 21) / 15, near = u * u < 1 && v * v < 1 ? (1 - u * u) * (1 - v * v) : 0;
        sx -= tx * (0.45 + 0.75 * near); sy -= ty * (0.35 + 0.65 * near);
      }
      sx += 0.5;
      if (sx >= 0 && sy >= 0 && sx < GRID && sy < GRID) out[k] = src[((sy * fine) | 0) * across + ((sx * fine) | 0)];
    }
  }
}

/** One step of a damped spring. */
export function spring(s: { v: number; x: number }, to: number, dt: number, stiff = 180, damp = 13) {
  s.v += (stiff * (to - s.x) - damp * s.v) * dt; s.x += s.v * dt; return s.x;
}

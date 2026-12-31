/**
 * The badges that stand for assets in lists, as pixel art: a struck piece in the asset's own colour with its initial.
 * The shape says what it is: coins are round, stocks square, currencies six-sided, metals a cut ingot.
 */
export type TokenShape = 'coin' | 'stock' | 'forex' | 'metal';
export const TOKEN_CELLS = 18;

/** Letters five wide and seven high, one number to a row. */
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 4, 4, 4], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
};
/** Three wide and five high, for the two letters of a currency. */
const TINY: Record<string, number[]> = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5],
  N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
};

type RGB = [number, number, number];
/** Reads `#rrggbb` and `hsl(h s% l%)`, the two ways a coin's colour is written. */
export function readColour(c: string): RGB {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as RGB;
  const [h, s, l] = (c.match(/[\d.]+/g) ?? ['0', '0', '60']).map(Number), a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }) as RGB;
}
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;
const DARK: RGB = [7, 11, 9], LIGHT: RGB = [255, 255, 255];

export function tokenPixels(shape: TokenShape, colour: string, label: string): Uint8ClampedArray {
  const N = TOKEN_CELLS, out = new Uint8ClampedArray(N * N * 4), base = readColour(colour);
  /** How far inside the edge a pixel is; below 0 is outside. */
  const depth = (x: number, y: number) => {
    const dx = Math.abs(x + 0.5 - N / 2), dy = Math.abs(y + 0.5 - N / 2);
    if (shape === 'stock') return Math.min(8.6 - dx, 8.6 - dy, 15.4 - dx - dy);
    if (shape === 'forex') return Math.min(8.4 - dx, (13.2 - dy - dx * 0.55) * 0.9 - 3.4);
    if (shape === 'metal') return Math.min(8.8 - dy, y < 5 ? 6 + y * 0.6 - dx : 8.8 - dx);
    return 9 - Math.hypot(dx, dy);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = depth(x, y); if (d < 0) continue;
    const lit = N - 1 - x - y; // up and left is lit
    const c = d < 1 ? mix(base, DARK, 0.78) : d < 2.4 ? (lit > 5 ? mix(base, LIGHT, 0.5) : lit < -5 ? mix(base, DARK, 0.45) : base) : mix(base, DARK, lit > 3 ? 0.56 : lit < -5 ? 0.76 : 0.66);
    out.set([...c, 255], (y * N + x) * 4);
  }
  const small = label.length > 1, font = small ? TINY : FONT, w = small ? 3 : 5, h = small ? 5 : 7, wide = label.length * (w + 1) - 1, ink = mix(base, LIGHT, 0.82), left = Math.floor((N - wide) / 2), top = Math.round((N - h) / 2);
  // The shadow first, one pixel down, then the letter over it.
  for (const [drop, c] of [[1, DARK], [0, ink]] as const) [...label.toUpperCase()].forEach((ch, n) => (font[ch] ?? []).forEach((row, j) => {
    for (let i = 0; i < w; i++) if (row & (1 << (w - 1 - i))) out.set([...c, 255], ((top + j + drop) * N + left + n * (w + 1) + i) * 4);
  }));
  return out;
}

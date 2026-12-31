import { hue, INK, LEVEL_BORDERS, metal, wrap } from '../../core/avatar/borders';
import { odd } from '../../core/avatar/live';
import { mix } from '../../core/avatar/pen';
/**
 * The crest behind a player level, worked out cell by cell like the medals: an eight-sided metal plate, lit from the top
 * left, with a dark face for the number (drawn as text on top, so it stays sharp at any size). Around it goes the border
 * of the last milestone, in the same colours and with the same idea as the avatar frame of that level (avatar/borders.ts).
 */
export const CREST_CELLS = 56;
const N = CREST_CELLS, C = (N - 1) / 2, TAU = Math.PI * 2;
/** How far a cell is inside the plate (below 0: outside it). */
const inside = (x: number, y: number) => { const a = Math.abs(x - C), b = Math.abs(y - C); return Math.min(17.5 - a, 17.5 - b, (24.8 - a - b) / Math.SQRT2); };
/** `e` is how far a cell lies outside the plate, `a` its angle in turns (0 is up, clockwise), `r` its distance to the middle. */
type Out = { x: number; y: number; e: number; a: number; r: number };
type Fringe = (o: Out) => string;

class Sheet {
  px: string[] = new Array(N * N).fill('');
  put(x: number, y: number, c: string) { x = Math.round(x); y = Math.round(y); if (c && x >= 0 && y >= 0 && x < N && y < N) this.px[y * N + x] = c; }
  two(x: number, y: number, c: string) { this.put(x, y, c); this.put(N - 1 - x, y, c); }
  has(x: number, y: number) { return x >= 0 && y >= 0 && x < N && y < N && !!this.px[y * N + x]; }
  /** A dark line round everything drawn so far. */
  outline() { const at: number[][] = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!this.has(x, y) && (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1))) at.push([x, y]); at.forEach(([x, y]) => this.put(x, y, INK)); return this; }
  fringe(f: Fringe, line = true) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const e = -inside(x, y); if (e > -2) { const c = f({ x, y, e, a: wrap(Math.atan2(x - C, C - y) / TAU, 1), r: Math.hypot(x - C, y - C) }); if (c) this.put(x, y, c); } } return line ? this.outline() : this; }
  ball(cx: number, cy: number, r: number, G: string[]) { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const q = Math.hypot(x, y); if (q <= r + 0.9) this.put(cx + x, cy + y, q > r + 0.2 ? INK : x + y < -r * 0.7 ? G[6] : x + y > r * 0.6 ? G[2] : G[4]); } return this; }
  stone(cx: number, cy: number, r: number, G: string[]) { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const k = Math.abs(x) + Math.abs(y); if (k <= r + 1) this.put(cx + x, cy + y, k === r + 1 ? INK : x + y < -r * 0.4 ? G[6] : x + y > r * 0.5 ? G[2] : x > y ? G[4] : G[5]); } return this; }
  /** Stones on the sides (`+`), on the corners (`x`), or both. */
  stones(where: '+' | 'x' | '*', r: number, G: string[], far = 16) { if (where !== 'x') { this.stone(28, C - far, r, G).stone(28, C + far + 1, r, G).stone(C - far, 28, r, G).stone(C + far + 1, 28, r, G); } if (where !== '+') for (const x of [C - far * 0.73, C + far * 0.73]) for (const y of [C - far * 0.73, C + far * 0.73]) this.stone(Math.round(x), Math.round(y), r, G); return this; }
  /** Half a picture ending at the middle line, mirrored. Digits are steps of `M`, letters come from `more`. */
  half(y0: number, rows: string[], M: string[], more: Record<string, string> = {}) { const s = new Sheet(), w = rows[0].length; rows.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') s.two(28 - w + i, y0 + j, more[c] ?? M[Number(c)]); })); return this.over(s.outline()); }
  over(s: Sheet) { s.px.forEach((c, i) => { if (c) this.px[i] = c; }); return this; }
  /** Wings of `n` feathers, the longest `long` cells, raised by `lift`. `C` colours a feather: along it, then across it. */
  wings(n: number, long: number, lift: number, thick: number, col: (k: number, w: number, i: number) => string, top = 13) {
    const s = new Sheet();
    for (let i = n - 1; i >= 0; i--) { const one = new Sheet(), len = long * (1 - (i / n) * 0.62); for (let k = 0; k <= len; k += 0.5) for (let w = 0; w < thick * (k > len - 2 ? 0.5 : 1); w++) one.two(14 - k, top + i * (thick + 0.6) - k * lift + k * i * 0.05 + w, col(k / len, w, i)); s.over(one.outline()); }
    return this.over(s);
  }
  crown(M: string[], G: string[], big = false) {
    return this.half(0, big ? ['6........6', '66...r..66', '556..6.655', '5556.56555', '5555655555', '4444444r44', '4rr44r4rr4', '6666666666', '3333333333', '2222222222'] : ['6......6', '66....66', '556..665', '55565555', '4444444r', '4rr44rr4', '6666666', '3333333'].map((r) => r.padEnd(8, r.at(-1))), M, { r: G[4] });
  }
}
/** `n` points round the plate, `h` high. `sharp` below 1 makes them fat, above 1 thin. */
const points = (n: number, h: (i: number) => number, col: (q: number, side: number, i: number) => string, sharp = 1, turn = 0): Fringe => ({ e, a }) => {
  const k = a * n + 0.5 + turn / n, i = Math.floor(wrap(k, n)), side = (wrap(k, 1) - 0.5) * 2, top = h(i) * (1 - Math.abs(side) ** (1 / sharp));
  return e <= top ? col(Math.max(0, e) / Math.max(1, h(i)), side, i) : '';
};
const facet = (M: string[]) => (_q: number, side: number) => (side < -0.12 ? M[5] : side < 0.3 ? M[4] : M[2]);
/** Heat by height: the first colour at the foot. */
const heat = (...c: string[]) => (q: number) => c[Math.min(c.length - 1, Math.floor(q * c.length))];
const wave = (a: number, n: number, off = 0) => Math.sin(a * TAU * n + off);
const bars = (s: Sheet, M: string[], long: number, reach = 3) => { for (let y = -long; y < long; y++) for (let k = 0; k < reach; k++) s.two(9 - k, 28 + y, M[k === reach - 1 ? 5 : k === 1 ? 4 : 2]); return s.outline(); };

/** What stands behind the plate (`back`), the plate's own pattern (`ring`, by depth 0 to 4 and turn) and what lies on top (`front`). */
type Look = { back?: (s: Sheet, M: string[], G: string[]) => void; ring?: (d: number, a: number, lit: number, x: number, y: number) => string; front?: (s: Sheet, M: string[], G: string[]) => void; metal?: string; face?: string };
const rivets = (s: Sheet, M: string[]) => { for (const [x, y] of [[13, 21], [13, 34], [21, 12], [21, 43]]) { s.two(x, y, M[6]); s.two(x + 1, y + 1, M[1]); } };
const seg = (a: number, n: number) => wrap(a * n, 1);
const at = (i: number) => { const b = LEVEL_BORDERS[i]; return { M: metal(b.main), G: metal(b.gem) }; };

const LOOKS: Look[] = [
  // 25 to 100: metals
  { front: rivets },
  { back: (s, M) => bars(s, M, 7), front: rivets },
  { back: (s, M) => { bars(s, M, 9, 4); s.fringe(points(4, () => 5, facet(M), 0.5, 2)); }, front: (s, M, G) => { rivets(s, M); s.stones('+', 1, G); } },
  { back: (s, M) => s.fringe(points(8, (i) => (i % 2 ? 5 : 7), facet(M), 0.6)), front: (s, M, G) => { rivets(s, M); s.stones('+', 2, G); } },
  // 125 to 200: stones
  { metal: '#d9b04a', ring: (d, a) => (d > 0 && d < 4 ? at(4).M[seg(a, 16) < 0.12 ? 1 : d === 1 ? 6 : 4] : ''), back: (s, M) => { bars(s, metal('#d9b04a'), 8, 5); s.fringe(points(4, () => 7, facet(M), 0.35, 2)); }, front: (s, M) => s.stones('+', 2, M) },
  { metal: '#aebbd0', back: (s, M) => s.fringe(points(16, (i) => (i % 2 ? 5 : 8), facet(M), 0.8)), front: (s, M) => s.stones('*', 2, M) },
  { back: (s, M) => s.fringe(points(20, (i) => 5 + odd(i, 2) * 6, facet(M), 0.8)).fringe(points(12, (i) => 3 + odd(i, 5) * 3, (_q, side) => (side < 0 ? M[6] : M[4]), 0.8)), front: (s, _M, G) => s.stones('+', 2, G) },
  { metal: '#e2ab3f', back: (s) => s.fringe(points(8, (i) => (i % 2 ? 10 : 7), facet(metal('#e2ab3f')), 1)).fringe(points(16, () => 3, facet(metal('#e2ab3f')), 0.6)), front: (s, M) => s.stones('*', 3, M, 17) },
  // 225 to 300: weather
  { back: (s, M, G) => s.fringe(points(24, (i) => 4 + odd(i, 8) * 7, (q, side) => (q > 0.7 ? '#ffffff' : side < -0.1 ? G[4] : side < 0.4 ? M[5] : M[3]), 1.1)), ring: (d, a) => (d < 2 && Math.sin(a * TAU * 11) > -0.2 ? '#ffffff' : ''), front: (s, _M, G) => s.stones('+', 2, G) },
  { back: (s, M, G) => s.fringe(({ e, a }) => { const h = 5.5 + wave(a, 8) * 2.6 + wave(a, 5, 1) * 1.6; const k = h - e; return k < 0 ? '' : k < 1.2 ? '#ffffff' : k < 2.6 ? G[4] : k < 4.2 ? M[5] : M[4]; }), ring: (d, a) => (d > 0 && d < 4 ? at(9)[wave(a, 12, d) > 0.3 ? 'G' : 'M'][wave(a, 12, d) > 0.3 ? 4 : 3] : '') },
  { metal: '#6b4438', back: (s, M, G) => s.fringe(({ x, y, e, a }) => { const up = 1 - y / N, h = 2 + up * 9 + (wave(a, 17) + wave(a, 27, 2) * 0.7) * (1 + up * 1.4); return e > h || (x + y) % 9 === 0 && e > h - 2 ? '' : heat(G[6], G[4], '#ffb040', M[4], '#c2331d')(Math.max(0, e) / h); }), ring: (d, a) => (d === 2 && odd(Math.floor(a * 60), 3) > 0.5 ? '#ffb040' : '') },
  { back: (s, M, G) => { s.fringe(({ e, a, x, y }) => { const h = 4.5 + Math.abs(wave(a, 5)) * 3.6, k = h - e; return k < 0 ? '' : k < 1.6 ? M[5] : Math.sin(x * 0.6 + y * 0.4) > 0.3 ? M[4] : M[3]; }); const b = new Sheet(); for (const [x, y] of [[8, 10], [13, 46], [2, 26]]) for (const [i, j, w] of [[3, -7, 2], [2, -6, 2], [2, -5, 2], [1, -4, 2], [0, -3, 5], [2, -2, 3], [2, -1, 2], [1, 0, 2], [1, 1, 1], [0, 2, 1]]) for (let k = 0; k < w; k++) b.two(x + i + k, y + j, k ? G[4] : '#ffffff'); s.over(b.outline()); } },
  // 325 to 400: the trading floor
  { metal: '#77857f', back: (s, M, G) => s.fringe(({ e, a }) => { const n = 24, i = Math.floor(a * n + 0.5) % n, side = (wrap(a * n + 0.5, 1) - 0.5) * 2, h = 4 + odd(i, 3) * 4, T = odd(i, 1) > 0.42 ? M : G; return Math.abs(side) < 0.6 && e < h ? T[side < -0.15 ? 6 : side < 0.3 ? 4 : 2] : Math.abs(side) < 0.2 && e < h + 2.5 ? T[4] : ''; }) },
  { metal: '#2c6a60', back: (s, M, G) => s.fringe(({ e, a }) => { const n = 20, i = Math.floor(a * n + 0.5) % n, side = (wrap(a * n + 0.5, 1) - 0.5) * 2, h = i % 2 ? 5 : 8; return e > h - 2 && e < h + 1 && Math.abs(side) < 0.55 ? (e > h - 1 && e < h && Math.abs(side) < 0.2 ? '#ffffff' : G[4]) : e < h && Math.abs(side) < 0.24 ? M[4] : ''; }), ring: (d, a) => (d === 2 ? (seg(a, 10) < 0.7 ? at(13).M[4] : '') : d === 1 && seg(a, 10) > 0.7 ? at(13).G[4] : '') },
  { back: (s, M) => s.fringe(points(10, () => 7, (q, side) => (Math.abs(side) > 0.62 ? '' : q > 0.7 ? M[6] : side < 0 ? M[4] : M[3]), 0.12)).fringe(({ e }) => (e < 2.2 ? M[e > 1 ? 5 : 2] : '')), ring: (d, a) => (d === 2 ? metal('#8c9aa8')[seg(a, 24) < 0.5 ? 1 : 5] : ''), front: (s, _M, G) => { for (const x of [16, 39]) for (const y of [16, 39]) s.ball(x, y, 2, G); s.stones('+', 2, G); } },
  { back: (s, M) => { const h = new Sheet(); for (let i = 0; i <= 60; i++) { const q = i / 60, x = 16 - Math.sin(q * 2.2) * 14, y = 13 - q * 12 + Math.sin(q * 3) * 3, w = 3.2 * (1 - q) + 0.6; for (let k = -w; k <= w; k++) h.two(x, y + k, q > 0.8 ? M[2] : k < -w * 0.2 ? '#fff6dc' : k < w * 0.5 ? '#e4d0a0' : '#b09262'); } s.fringe(points(8, (i) => (i % 4 === 0 ? 0 : 6), facet(M), 0.6)).over(h.outline()); }, front: (s, M) => { s.half(4, ['.555555', '4555555', '344r445', '3444444', '.344444', '..bnkbb', '...bbbb'], M, { r: '#ff4b38', b: '#d3a268', n: '#e8c79a', k: INK }); s.stones('+', 0, M); } },
  // 425 to 500: royalty
  { back: (s, M, G) => { const w = new Sheet(); for (let i = 0; i < 8; i++) for (const side of [1, 0]) { const q = 0.45 - i * 0.05, x = C - Math.sin(q * TAU) * 19, y = C - Math.cos(q * TAU) * 19, L = i % 3 === 1 ? G : M, t = q * TAU + (side ? 0.75 : -0.35), dx = -Math.sin(t), dy = -Math.cos(t), l = new Sheet(); for (let k = 0; k <= 9; k += 0.4) { const h = 2.1 * Math.sin((k / 9) * Math.PI) + 0.2; for (let v = -h; v <= h; v += 0.4) l.two(x + dx * k - dy * v, y + dy * k + dx * v, v < -0.5 ? L[6] : v < 0.7 ? L[4] : L[2]); } w.over(l.outline()); } s.over(w); }, front: (s) => s.stone(28, 45, 3, metal('#e8465a')) },
  { metal: '#6d6580', back: (s, _M, G) => { const g = ['#d8455e', G[4], '#45b98a', '#4a86e0', '#a77ff0']; s.fringe(({ e, a }) => { const n = 12, i = Math.floor(a * n + 0.5) % n, side = Math.abs(wrap(a * n + 0.5, 1) - 0.5) * 2, h = 9 * Math.sqrt(Math.max(0, 1 - side ** 2.6)); return e > h ? '' : side > 0.82 || h - e < 1.1 ? '#aaa2c4' : e < 3 ? mix(g[(i + 2) % 5], '#ffffff', 0.25) : e < 4 ? INK : side < 0.14 ? '#ffffff' : g[i % 5]; }); }, ring: (d, a) => (d > 0 && d < 4 ? (seg(a, 20) < 0.16 ? INK : mix(['#d8455e', '#ffb84d', '#45b98a', '#4a86e0', '#a77ff0'][Math.floor(a * 20) % 5], '#ffffff', d === 1 ? 0.4 : 0)) : '') },
  { back: (s, M) => s.fringe(points(8, (i) => (i ? 8 : 0), facet(M), 0.7)).fringe(points(24, (i) => (i % 3 ? 3 : 1), facet(M), 0.5)), ring: (d, a) => (d === 2 ? at(18).G[seg(a, 28) < 0.5 ? 5 : 2] : ''), front: (s, M, G) => { s.stones('*', 2, G); s.crown(M, G); } },
  { back: (s, M, G) => { s.wings(5, 12, 0.55, 4, (k, w) => (k > 0.85 ? M[5] : w === 0 ? G[5] : w < 3 ? G[4] : G[2]), 15); s.fringe(points(12, (i) => (i && i !== 1 && i !== 11 ? 6 : 0), facet(M), 0.6)); }, ring: (d, a) => (d === 2 ? at(19).G[seg(a, 28) < 0.5 ? 5 : 3] : ''), front: (s, M, G) => { s.stones('x', 2, G); s.stone(28, 45, 4, G); s.crown(M, G, true); } },
  // 525 to 600: beasts
  { ring: (d, a) => at(20).M[wrap(a * 40 + (d % 2) * 0.5, 1) < 0.3 ? 1 : d < 2 ? 5 : 3], back: (s, M, G) => s.fringe(({ e, a }) => { const m = 4.6 + wave(a, 8) * 2.2, k = Math.abs(e - m); return k > 3 ? '' : k > 2.3 ? M[1] : wrap(a * 60 + e * 0.25, 1) < 0.28 ? M[1] : e > m + 1 ? M[6] : e < m - 1 ? G[4] : M[4]; }), front: (s, M, G) => { s.half(36, ['.44444', '445555', '4e5555', '4e5554', '444444', '.44443', '..4433', '...333'], M, { e: G[4] }); s.put(27, 45, '#e8304f'); s.put(28, 45, '#e8304f'); s.put(27, 46, '#e8304f'); s.put(28, 46, '#e8304f'); s.put(26, 47, '#e8304f'); s.put(29, 47, '#e8304f'); } },
  { back: (s, M, G) => { s.wings(7, 14, 0.62, 3, (k, w) => (k > 0.72 && w === 0 ? G[4] : w === 0 ? M[5] : w === 1 ? M[4] : M[2]), 14); }, front: (s, M, G) => s.stones('+', 2, G).half(6, ['.33333', '344444', '34e444', '.34444', '...yyy', '....yy', '.....y'], M, { e: G[6], y: '#e2c987' }) },
  { back: (s, M, G) => { s.fringe(points(18, (i) => (i > 5 && i < 13 ? 5 + odd(i) * 4 : 0), heat(G[4], '#ffb13d', M[4], '#c62d1c'), 0.9)); s.wings(7, 15, 0.85, 3, (k, w) => (k > 0.86 ? '#c62d1c' : k > 0.6 ? M[4] : w === 0 ? G[6] : k < 0.35 ? G[4] : '#ffb13d'), 16); }, ring: (d, a) => (d === 2 ? (seg(a, 20) < 0.5 ? '#fff2a8' : '#ff9a3a') : ''), front: (s, M, G) => s.half(2, ['.y..y4', '..y.44', '...445', '..4455', '.4e555', '..4444', '....yy', '....yy'], M, { y: G[4], e: '#ffffff' }) },
  { back: (s, M) => { s.wings(5, 14, 0.75, 4, (k, w) => (w === 0 ? '#e9d3a8' : k > 0.85 ? '#fff4d8' : w === 1 ? M[4] : M[2]), 17); s.fringe(points(14, (i) => (i > 3 && i < 11 ? 8 : 0), (q, side) => (q > 0.45 ? (side < 0 ? '#fff4d8' : '#cdb98c') : M[3]), 0.8)); }, ring: (d, a) => at(23).M[wrap(a * 32 + (d % 2) * 0.5, 1) < 0.3 ? 1 : d < 2 ? 5 : 3], front: (s, M, G) => s.half(0, ['w.........', 'ww........', '.ww..44444', '.www.44555', '..ww444555', '...w4ee455', '....44e455', '....344444', '.....34444', '.....3k444', '......w44w'], M, { w: '#fff4d8', e: G[4], k: INK }).stones('x', 2, G) },
  // 625 to 700: sky
  { back: (s, M, G) => s.fringe(points(16, (i) => (i % 2 ? 6 : 10), (q, side) => mix(side < 0 ? G[4] : M[4], '#d8486a', Math.max(0, q - 0.25) * 0.9), 0.75), false).fringe(({ e }) => (e < 2.4 ? G[6] : ''), false).outline(), ring: (d, _a, _l, _x, y) => (d > 0 && d < 4 ? mix('#fff4c4', '#d8486a', y / N) : '') },
  { metal: '#1d1a2c', back: (s, _M, G) => s.fringe(({ e, a }) => { const h = 6 + wave(a, 7) * 2 + wave(a, 13, 1) * 1.4; return e > h ? '' : heat('#ffffff', '#ffffff', G[4], '#ff9a50', '#d5533a', '#7a2a4a')(Math.max(0, e) / h); }, false), ring: (d) => (d === 0 ? '#ffffff' : ''), front: (s) => { for (let i = -5; i <= 5; i++) { s.put(41 + i, 15, '#ffffff'); s.put(41, 15 + i, '#ffffff'); } s.ball(41, 15, 2, metal('#fff0d0')); } },
  { back: (s, M, G) => s.fringe(({ x, y, e }) => { const v = Math.sin(x * 0.55) * 2 + Math.sin(x * 1.3 + 1) * 1.4, h = y < 34 ? 7.5 + v : 7.5 - (y - 34) * 0.6; if (e > h) return ''; const q = Math.max(0, e) / Math.max(1, h); return x % 5 === 0 && q < 0.8 ? '#eafff6' : mix(M[5], q > 0.75 ? '#ff7fd0' : G[4], Math.min(1, q * 1.3)); }, false), ring: (d, a) => (d > 0 && d < 4 ? mix('#45dba6', '#a77bff', (wave(a, 3) + 1) / 2) : '') },
  { metal: '#33538a', back: (s, M) => s.fringe(({ e, a }) => { const n = 5, k = 1 - wrap(a * n, 1), m = 1.5 + (1 - k) * 0 + k * 6, w = 3.4 * (1 - k) + 0.2, q = Math.abs(e - (8 - m)); return q > w ? '' : k < 0.13 ? '#ffffff' : q < w * 0.4 ? '#e4f3ff' : q < w * 0.75 ? M[5] : M[4]; }), ring: (d, a) => (d === 2 && seg(a, 20) < 0.3 ? '#ffffff' : '') },
  // 725 to 800: space
  { back: (s, M, G) => { for (let i = 0; i < 700; i++) { const q = (i / 700) * TAU, x = Math.cos(q) * 26.5, y = Math.sin(q) * 15; for (const t of [0.6, -0.6]) { const X = C + x * Math.cos(t) - y * Math.sin(t), Y = C + x * Math.sin(t) + y * Math.cos(t); s.put(X, Y, t > 0 ? M[6] : G[4]); s.put(X, Y + 1, t > 0 ? M[3] : G[2]); } } s.outline(); }, ring: (d, a) => (d === 2 && seg(a, 16) < 0.22 ? '#ffffff' : ''), front: (s, M, G) => s.ball(9, 12, 5, G).ball(46, 11, 4, metal('#ef6a7a')).ball(10, 45, 4, metal('#5fd0b0')).ball(46, 44, 5, M) },
  { back: (s, M, G) => s.fringe(({ x, y, e }) => { const n = Math.sin(x * 0.33) + Math.sin(y * 0.29 + 1) + Math.sin((x + y) * 0.21) + Math.sin((x - y) * 0.4) * 0.6, h = 7.5 + n * 1.8; return e > h || (e > h - 1.4 && (x + y) % 2) ? '' : odd(x, y) > 0.965 ? '#ffffff' : n > 1.4 ? '#ffe4ff' : n > 0.4 ? M[5] : n > -0.6 ? M[4] : n > -1.6 ? mix(M[3], G[4], 0.45) : G[4]; }, false), ring: (d, a) => (d > 0 && d < 4 ? mix('#c056d6', '#5fe0f0', (wave(a, 2, 1) + 1) / 2) : ''), front: (s) => { for (const [x, y] of [[8, 9], [47, 41], [12, 46], [44, 7]]) { for (let k = -2; k <= 2; k++) { s.put(x + k, y, '#ffffff'); s.put(x, y + k, '#ffffff'); } } } },
  { back: (s, M, G) => s.fringe(points(8, () => 11, heat('#ffffff', M[5], M[4], G[4], '#8a3490'), 1.3), false).fringe(points(24, (i) => (i % 3 ? 7 : 3), heat('#ffffff', M[4], G[4], '#7a2f86'), 1), false).outline(), ring: (d, a) => (d < 4 ? mix('#ffffff', at(30).M[4], (d + (seg(a, 24) < 0.5 ? 0.6 : 0)) / 4) : '') },
  { metal: '#140d14', back: (s, M, G) => { s.fringe(({ e, a, r }) => { const v = Math.sin(a * TAU * 3 + r * 0.5) + Math.sin(a * TAU * 5 - r * 0.7) * 0.6, h = 7.5 + v * 1.5; return e > h ? '' : e < 1.6 ? '#ffffff' : e < 3 ? G[4] : e > h - 1.4 ? '#7a2618' : v > 0.6 ? '#ffd08a' : v > -0.4 ? M[4] : '#c9501f'; }, false); }, ring: (d) => (d === 0 ? '#ffffff' : d === 1 ? '#ffb060' : ''), front: (s, _M, G) => { for (let x = 0; x < N; x++) { const e = Math.abs(x - C); if (e < 13) continue; const w = 2.2 * (1 - e / 30) + 0.4; for (let k = -w; k <= w; k++) s.put(x, 30 + (x - C) * 0.13 + k, Math.abs(k) < 0.8 ? '#ffffff' : G[4]); } } },
  // 825 to 900: beyond
  { back: (s) => s.fringe(points(24, (i) => (i % 2 ? 6 : 10), (_q, side, i) => (side < -0.35 ? '#ffffff' : side < 0.2 ? mix(hue(i / 4), '#ffffff', 0.35) : hue(i / 4 + 0.3)), 0.8)), ring: (d, a) => (d > 0 && d < 4 ? mix(hue(a * 6), '#ffffff', d === 1 ? 0.6 : 0.1) : '') },
  { back: (s, M, G) => s.fringe(({ x, y, e }) => { const by = Math.floor(y / 3), bx = Math.floor((x + (odd(by, 4) > 0.6 ? 3 : 0)) / 5), h = 3 + odd(bx + by * 13, 2) * 8, v = odd(bx + by * 7, 9); return e > h || y % 3 === 2 && e > 2 ? '' : v > 0.92 ? '#ffffff' : v > 0.5 ? M[4] : v > 0.12 ? G[4] : '#ffe94a'; }, false), ring: (_d, _a, _l, x, y) => (y % 9 < 2 ? '#ff3d81' : y % 9 < 4 ? '#35f0ff' : x % 13 === 0 ? '#ffffff' : '') },
  { back: (s, M, G) => { const cog = (cx: number, cy: number, r: number, n: number, T: string[], hub: string) => { const g = new Sheet(); for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) { const q = Math.hypot(x, y); if (q < r || (q < r + 2 && Math.cos(Math.atan2(y, x) * n) > 0.1)) g.put(cx + x, cy + y, q < 1.6 ? hub : q < 2.6 ? T[1] : q > r - 1.4 ? T[x + y < 0 ? 6 : 3] : T[x + y < 0 ? 5 : 4]); } s.over(g.outline()); }; const S = metal('#b0b9c4'); for (const [x, y] of [[28, 5], [28, 51], [5, 28], [51, 28]]) cog(x, y, 4, 6, S, G[4]); for (const [x, y] of [[11, 11], [44, 11], [11, 44], [44, 44]]) cog(x, y, 8, 9, M, G[5]); }, ring: (d, a) => (d === 2 ? metal('#d9a23e')[seg(a, 12) < 0.2 ? 6 : 1] : ''), front: (s, _M, G) => s.stones('+', 1, G) },
  { back: (s, M, G) => { const strand = (off: number, T: string[], half: number): Fringe => ({ e, a }) => { const m = 5.4 + wave(a, 8, off) * 4, k = Math.abs(e - m); return (half && Math.cos(a * TAU * 8 + off) * half < 0) || k > 2.4 ? '' : k > 1.6 ? INK : e > m ? T[6] : T[4]; }; s.fringe(strand(0, M, 0), false).fringe(strand(Math.PI, G, 0), false).fringe(strand(0, M, 1), false); }, ring: (d, a) => (d > 0 && d < 4 ? mix('#6fe3ff', '#d18bff', (wave(a, 4, d) + 1) / 2) : '') },
  // 925 to 1000: the top
  { back: (s, M, G) => { s.fringe(points(24, (i) => (i > 7 && i < 17 ? (i % 2 ? 5 : 8) : 0), facet(M), 0.8)); s.wings(8, 15, 0.95, 3, (k, w) => (w === 0 ? '#ffffff' : k > 0.6 ? G[4] : w === 1 ? M[4] : mix(M[3], '#a8c8e8', 0.5)), 16); const h = new Sheet(); for (let i = 0; i < 300; i++) { const q = (i / 300) * TAU; h.put(C + Math.cos(q) * 11, 4 + Math.sin(q) * 2.6, q < Math.PI ? '#e0a83a' : '#fff6cf'); h.put(C + Math.cos(q) * 11, 5 + Math.sin(q) * 2.6, q < Math.PI ? '#ffffff' : '#ffd45e'); } s.over(h.outline()); }, ring: (d, a) => (d === 2 ? (seg(a, 32) < 0.5 ? '#ffffff' : '#ffd45e') : ''), front: (s, _M, G) => s.stones('+', 2, G) },
  { metal: '#ffd45e', back: (s, M, G) => { s.fringe(points(16, (i) => (i % 2 ? 6 : 10), (_q, side) => (side < 0 ? G[6] : side < 0.5 ? G[4] : G[2]), 1)); s.fringe(({ e, a }) => (e > 3.4 && e < 6 ? (seg(a, 24) < 0.2 ? '#ffffff' : '#1b2350') : e < 7 && e > 2.4 ? G[4] : ''), false); for (const [x, y] of [[9, 9], [46, 9], [9, 46], [46, 46]]) { s.ball(x, y, 6, G); for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { if (Math.hypot(i, j) < 5) s.put(x + i, y + j, '#1b2350'); } for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) if (Math.sqrt(Math.abs(i)) + Math.sqrt(Math.abs(j)) < 2.45) s.put(x + i, y + j, Math.abs(i) + Math.abs(j) < 3 ? '#ffffff' : M[5]); } }, ring: (d, a) => (d > 0 && d < 4 ? (odd(Math.floor(a * 90), d) > 0.86 ? '#ffffff' : '#1b2350') : ''), front: (s, _M, G) => { const m = new Sheet(); for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.hypot(x, y) < 6 && Math.hypot(x, y + 3) > 4.6) m.put(C + x, 5 + y, x + y < 0 ? G[6] : G[4]); s.over(m.outline()).stones('+', 2, G); } },
  { back: (s) => { const c = (i: number) => hue(i * 0.75); s.wings(6, 14, 0.9, 4, (k, w, i) => (w === 0 ? '#ffffff' : w === 3 ? mix(c(i), '#203060', 0.35) : mix(c(i + k), '#ffffff', 0.25)), 15); s.fringe(points(16, (i) => (i % 2 ? 6 : 11), (_q, side, i) => (side < -0.1 ? '#ffffff' : c(i / 2)), 1)); }, ring: (d, a) => (d > 0 && d < 4 ? mix(hue(a * 12), '#ffffff', seg(a, 24) < 0.5 ? 0.6 : 0.1) : ''), front: (s, M, G) => { s.stones('*', 3, G, 17); s.stone(28, 7, 6, M.map((c, i) => (i > 1 && i < 6 ? mix(c, hue(i), 0.5) : c))); } },
  { metal: '#ffd45e', face: '#04100a', back: (s, M, G) => { s.wings(7, 16, 0.95, 4, (k, w) => (w === 0 ? '#ffffff' : k > 0.8 ? G[5] : w === 1 ? M[5] : w === 2 ? M[4] : M[2]), 15); s.fringe(points(16, (i) => (i > 3 && i < 13 ? (i % 2 ? 7 : 12) : 0), (_q, side) => (side < -0.15 ? G[6] : side < 0.3 ? M[4] : M[2]), 1)); }, ring: (d, a) => (d === 1 ? at(39).M[seg(a, 40) < 0.5 ? 6 : 4] : d > 0 && d < 4 ? at(39).M[seg(a, 40) < 0.5 ? 4 : 2] : ''), front: (s, M) => { s.stones('+', 3, M, 17).stones('x', 3, M, 17); s.crown(metal('#ffd45e'), M, true); } },
];

/** The crest's cells as pixels. `index` counts the borders from 0; -1 is the plain stone everyone starts with. */
export function crestPixels(index: number): Uint8ClampedArray {
  const L: Look = LOOKS[index] ?? {}, b = LEVEL_BORDERS[index], main = b?.main ?? '#8b9b91', own = metal(main), G = metal(b?.gem ?? '#dbe5de'), M = metal(L.metal ?? main), s = new Sheet();
  L.back?.(s, own, G);
  const dark = L.face ?? mix(main, '#070b0c', 0.9);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = inside(x, y); if (d < 0) continue;
    const gx = inside(x + 1, y) - inside(x - 1, y), gy = inside(x, y + 1) - inside(x, y - 1), lit = (gx * 0.5 + gy * 0.8) / 2, k = Math.floor(d - 1), a = wrap(Math.atan2(x - C, C - y) / TAU, 1);
    s.put(x, y, d < 1 ? INK : k < 5 ? L.ring?.(k, a, lit, x, y) || M[Math.max(1, Math.min(6, Math.round(3.6 + lit * 2.2 + [1, 0.2, 0, -0.6, -1.2][k])))] : k < 6 ? INK : mix(dark, main, y < 22 ? 0.13 : y < 32 ? 0.07 : 0.02));
  }
  L.front?.(s, own, G);
  const out = new Uint8ClampedArray(N * N * 4);
  s.px.forEach((c, i) => { if (c) out.set([1, 3, 5].map((j) => parseInt(c.slice(j, j + 2), 16)).concat(255), i * 4); });
  return out;
}

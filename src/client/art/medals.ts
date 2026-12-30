/**
 * Season badges as pixel art, worked out cell by cell like the chests: a bevelled metal shield with an enamel face,
 * lit from the top left. Each step up the track adds to it: wings at 20, a crown and stones at 30, a wreath for finishing.
 */
export type MedalId = 'lvl10' | 'lvl20' | 'lvl30' | 'finish';
type Ramp = string[];
export const MEDAL_CELLS = 76;

const SILVER: Ramp = ['#12171a', '#28313a', '#46525d', '#6b7985', '#96a4ae', '#c3ced5', '#eef4f7'];
const GOLD: Ramp = ['#1f1104', '#4b2a08', '#7c4b0f', '#ad731b', '#d99e2f', '#f6cb58', '#fff0ae'];
const STEEL: Ramp = ['#0b0f0d', '#1a231e', '#2d3b33', '#48594f', '#6d8275', '#9db3a4', '#d8e8dc'];
const LEAF: Ramp = ['#0a1f0c', '#14401a', '#226529', '#3c9238', '#68c14d', '#9be86c', '#dcffbf'];
type Look = { metal: Ramp; enamel: Ramp; mark: Ramp; text: string; wings: boolean; crown: boolean; wreath: boolean };
const LOOKS: Record<MedalId, Look> = {
  lvl10: { metal: SILVER, enamel: ['#0b1116', '#131d26', '#1c2b38', '#27404f', '#36596c'], mark: SILVER, text: '10', wings: false, crown: false, wreath: false },
  lvl20: { metal: GOLD, enamel: ['#1d0509', '#34090f', '#521019', '#751925', '#9c2633'], mark: GOLD, text: '20', wings: true, crown: false, wreath: false },
  lvl30: { metal: GOLD, enamel: ['#160a28', '#26123f', '#3b1d61', '#552b8a', '#7441b8'], mark: GOLD, text: '30', wings: true, crown: true, wreath: false },
  finish: { metal: STEEL, enamel: ['#07140a', '#0d2412', '#14391b', '#1d5227', '#2b7236'], mark: LEAF, text: '*', wings: false, crown: false, wreath: true },
};

/** Numbers and the star, one letter for each lit cell. */
const GLYPHS: Record<string, string[]> = {
  '0': ['.######.', '########', '###..###', '###..###', '###..###', '###..###', '###..###', '###..###', '###..###', '###..###', '###..###', '########', '.######.'],
  '1': ['..####..', '.#####..', '######..', '..####..', '..####..', '..####..', '..####..', '..####..', '..####..', '..####..', '..####..', '########', '########'],
  '2': ['.######.', '########', '###..###', '.....###', '.....###', '....####', '...####.', '..####..', '.####...', '####....', '###.....', '########', '########'],
  '3': ['.######.', '########', '###..###', '.....###', '.....###', '..#####.', '..#####.', '.....###', '.....###', '.....###', '###..###', '########', '.######.'],
  '*': ['.........#.........', '.........#.........', '........###........', '........###........', '.......#####.......', '.......#####.......', '###################', '.#################.', '...#############...', '....###########....', '.....#########.....', '.....#########.....', '....###########....', '....#####.#####....', '...#####...#####...', '...###.......###...', '..##...........##..'],
};

const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const pick = (r: Ramp, v: number) => r[Math.max(0, Math.min(r.length - 1, Math.round(v * (r.length - 1))))];

export function medalPixels(id: MedalId): Uint8ClampedArray {
  const N = MEDAL_CELLS, L = LOOKS[id], out = new Uint8ClampedArray(N * N * 4), CX = (N - 1) / 2, TOP = L.crown ? 21 : 13;
  const put = (x: number, y: number, c: string) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= N || y >= N) return; const [r, g, b] = rgb(c); out.set([r, g, b, 255], (y * N + x) * 4); };
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && out[(y * N + x) * 4 + 3] > 0;
  /** A dark line round what has been drawn so far, so the next part stands clear of it. */
  const outline = (c: string) => { const at: Array<[number, number]> = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1))) at.push([x, y]); at.forEach(([x, y]) => put(x, y, c)); };

  /** A long leaf or feather from a to b, lit along its upper side. */
  const blade = (ax: number, ay: number, bx: number, by: number, w: number, ramp: Ramp) => {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    const up = dx === 0 ? 1 : Math.sign(dx);
    for (let y = Math.floor(Math.min(ay, by) - w); y <= Math.max(ay, by) + w; y++) for (let x = Math.floor(Math.min(ax, bx) - w); x <= Math.max(ax, bx) + w; x++) {
      const t = ((x - ax) * dx + (y - ay) * dy) / (len * len); if (t < 0 || t > 1) continue;
      const s = (((y - ay) * dx - (x - ax) * dy) / len) * up, half = w * Math.min(1, 1.1 - t * 0.35) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.6) / 0.4) ** 2));
      if (Math.abs(s) > half) continue;
      put(x, y, Math.abs(s) >= half - 0.9 ? pick(ramp, s < 0 ? 0.86 : 0.12) : Math.abs(s) < 0.5 ? pick(ramp, 0.36) : pick(ramp, (s < 0 ? 0.68 : 0.46) + t * 0.12));
    }
  };
  if (L.wings) for (const s of [-1, 1]) for (let i = 3; i >= 0; i--) { blade(CX + s * 13, TOP + 26 - i * -4, CX + s * (36.5 - i * 4.2), TOP + 3 + i * 9, 3.9 - i * 0.25, L.metal); outline(L.metal[0]); }
  if (L.wreath) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const a = 0.32 + i * 0.36, x = CX + s * Math.sin(a) * 27, y = TOP + 26 + Math.cos(a) * 27;
    for (const o of [0.55, -0.62]) { const d = a + 1.57 + o; blade(x, y, x + s * Math.sin(d) * 10, y + Math.cos(d) * 10, 2.7, LEAF); }
    outline(LEAF[0]);
  }

  // The shield: how far each cell is from the edge decides whether it is rim, groove or enamel.
  const H = 50, half = (y: number) => { const t = (y - TOP) / H; if (t < 0 || t > 1) return -1; const cut = Math.max(0, 5 - (y - TOP)); return t < 0.46 ? 21.5 - cut * 1.7 : 21.5 * Math.sqrt(Math.max(0, 1 - ((t - 0.46) / 0.54) ** 1.9)); };
  const inside = (x: number, y: number) => { const w = half(y); return w >= 0 && Math.abs(x - CX) <= w && y - TOP >= Math.max(0, 3 - Math.abs(x - CX) * 0.42); };
  const dist = (x: number, y: number) => { let d = 9; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) if (!inside(x + i, y + j)) d = Math.min(d, Math.hypot(i, j)); return d; };
  for (let y = TOP; y <= TOP + H; y++) for (let x = 0; x < N; x++) {
    if (!inside(x, y)) continue;
    const d = dist(x, y);
    if (d < 6.2) {
      const gx = dist(x + 1, y) - dist(x - 1, y), gy = dist(x, y + 1) - dist(x, y - 1), g = Math.hypot(gx, gy) || 1;
      const face = d < 2.9 ? 1 : d < 4 ? 0 : -1, lit = ((gx / g) * 0.55 + (gy / g) * 0.83) * face;
      put(x, y, d < 1.1 ? pick(L.metal, 0.02) : d > 5.2 ? L.metal[0] : pick(L.metal, 0.56 + lit * 0.4 + ((x * 7 + y * 13) % 11 === 0 ? 0.08 : 0)));
    } else {
      const v = (y - TOP) / H, sheen = Math.abs(x - CX + (y - TOP) * 0.55 - 6) < 4.5 || Math.abs(x - CX + (y - TOP) * 0.55 - 14) < 1.2;
      put(x, y, pick(L.enamel, 0.72 - v * 0.75 + (x < CX ? 0.1 : -0.08) + (sheen ? 0.24 : 0)));
    }
  }
  outline(L.metal[0]);
  for (const [x, y] of [[-17, 10], [17, 10], [0, 46.5]] as const) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) put(CX + x + i, TOP + y + j - 1, pick(L.metal, 0.6 - (i + j) * 0.2)); else put(CX + x, TOP + y - 1, L.metal[6]);

  // The mark, with a lit upper edge and a shadow under it.
  const g = [...L.text].map((c) => GLYPHS[c]), wide = g.reduce((a, r) => a + r[0].length, 0) + (g.length - 1) * 2, tall = g[0].length;
  let gx = Math.round(CX - wide / 2 + 0.5); const gy = TOP + Math.round((H - tall) / 2) - 3;
  for (const r of g) {
    const on = (x: number, y: number) => r[y]?.[x] === '#';
    r.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') { put(gx + x + 1, gy + y + 2, L.enamel[0]); put(gx + x, gy + y + 1, L.enamel[0]); put(gx + x + 1, gy + y + 1, L.enamel[0]); } }));
    r.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') put(gx + x, gy + y, pick(L.mark, !on(x, y - 1) ? 1 : !on(x, y + 1) ? 0.45 : 0.86 - (y / tall) * 0.26)); }));
    gx += r[0].length + 2;
  }

  if (L.crown) {
    const base = TOP - 1;
    for (let x = -14; x <= 14; x++) for (let y = 0; y < 17; y++) {
      const tooth = Math.max(...[-13, 0, 13].map((c) => 16 - Math.abs(x - c) * 1.75 - (c ? 2 : 0)), 6);
      if (y > tooth) continue;
      put(CX + x, base - y, y === 0 || y > tooth - 1.2 ? pick(L.metal, y === 0 ? 0.15 : 1) : y === 5 ? pick(L.metal, 0.25) : pick(L.metal, 0.62 - x * 0.014 + (y < 5 ? 0.1 : 0)));
    }
    const stone = (x: number, y: number, c: string[]) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) <= 2) put(CX + x + i, y + j, i + j < -1 ? c[2] : i + j > 1 ? c[0] : c[1]); };
    const violet = ['#4a2280', '#9b63e6', '#f0dcff'], green = ['#17641d', '#6fd64f', '#e6ffd0'];
    stone(0, base - 3, violet); stone(-9, base - 3, green); stone(9, base - 3, green); stone(0, base - 17, violet); stone(-13, base - 15, green); stone(13, base - 15, green);
    outline(L.metal[0]);
  }
  return out;
}

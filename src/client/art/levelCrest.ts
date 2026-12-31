import type { CrestId } from '../../core/cosmetics/level';
/**
 * The crest behind a player level, worked out cell by cell like the medals: an eight-sided metal plate, lit from the top
 * left, with a dark face for the number (drawn as text on top, so it stays sharp at any size). Each metal adds something:
 * rivets, side bars, a chevron, wings, a crown, light.
 */
export const CREST_CELLS = 40;
type Ramp = string[];
type Look = { metal: Ramp; face: Ramp; rivets?: true; bars?: true; chevron?: true; wings?: true; crown?: true; glow?: true };
const STONE: Ramp = ['#0d1210', '#28322d', '#445049', '#66756c', '#8b9b91', '#b1bfb6', '#dbe5de'];
const BRONZE: Ramp = ['#1c0d05', '#472410', '#743f1e', '#a3622f', '#cc8a4e', '#eab37c', '#ffe0ba'];
const SILVER: Ramp = ['#12171a', '#2f3942', '#4f5c66', '#78868f', '#a3b0b8', '#ccd6dc', '#f4f9fb'];
const GOLD: Ramp = ['#1f1104', '#4b2a08', '#7c4b0f', '#ad731b', '#d99e2f', '#f6cb58', '#fff0ae'];
const EMERALD: Ramp = ['#03150c', '#0b3a22', '#14603a', '#239058', '#45bd7c', '#80e3a9', '#d8ffe6'];
const AMETHYST: Ramp = ['#140726', '#321759', '#532b8a', '#7a48ba', '#a274e0', '#c9a5f7', '#f2e4ff'];
const CRIMSON: Ramp = ['#1d0509', '#4d0f19', '#7d1d2b', '#ad3342', '#d85a68', '#f28f99', '#ffdade'];
const NULLS: Ramp = ['#0a1f0c', '#1b4a1d', '#347a2c', '#55a53d', '#83d158', '#baff86', '#f0ffe4'];
const DARK: Ramp = ['#0a0f0c', '#111a15', '#19251e'];
const LOOKS: Record<CrestId, Look> = {
  stone: { metal: STONE, face: DARK }, bronze: { metal: BRONZE, face: ['#120a05', '#1e120a', '#2b1b10'], rivets: true }, silver: { metal: SILVER, face: ['#0a0f13', '#121b22', '#1c2932'], rivets: true, bars: true },
  gold: { metal: GOLD, face: ['#150c03', '#241605', '#352209'], rivets: true, bars: true, chevron: true }, emerald: { metal: EMERALD, face: ['#03110a', '#071e12', '#0c2c1b'], rivets: true, bars: true, chevron: true },
  amethyst: { metal: AMETHYST, face: ['#0d0619', '#170b2a', '#22123d'], rivets: true, chevron: true, wings: true }, crimson: { metal: CRIMSON, face: ['#140306', '#22070c', '#330c14'], rivets: true, wings: true, crown: true },
  null: { metal: NULLS, face: ['#061208', '#0c2110', '#14341a'], rivets: true, wings: true, crown: true, glow: true },
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function crestPixels(id: CrestId): Uint8ClampedArray {
  const N = CREST_CELLS, L = LOOKS[id], M = L.metal, C = 19.5, out = new Uint8ClampedArray(N * N * 4);
  const put = (x: number, y: number, c: string) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < N && y < N) out.set([...rgb(c), 255], (y * N + x) * 4); };
  const both = (x: number, y: number, c: string) => { put(x, y, c); put(N - 1 - x, y, c); };
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && out[(y * N + x) * 4 + 3] > 0;
  const outline = () => { const at: number[][] = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1))) at.push([x, y]); at.forEach(([x, y]) => put(x, y, M[0])); };

  if (L.wings) for (let i = 0; i < 4; i++) for (let k = 0; k < 9 - i; k++) for (let w = 0; w < 3; w++) both(9 - k, 10 + i * 5 + w - k * 0.75 + i, M[w === 0 ? 5 : w === 1 ? 4 - (k > 5 ? 1 : 0) : 2]);
  if (L.bars) for (let y = 13; y < 27; y++) for (let x = 1; x < 4; x++) both(x, y, M[x === 1 ? 4 : x === 2 ? 3 : 1]);
  if (L.wings || L.bars) outline();

  // The plate. `d` is how far a cell is from the nearest of the eight sides.
  const dist = (x: number, y: number) => { const a = Math.abs(x - C), b = Math.abs(y - C - 0.5); return Math.min(16 - a, 16 - b, (23.4 - a - b) / Math.SQRT2); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = dist(x, y); if (d < 0) continue;
    const gx = dist(x + 1, y) - dist(x - 1, y), gy = dist(x, y + 1) - dist(x, y - 1), lit = (gx * 0.5 + gy * 0.8) / 2;
    if (d < 1) put(x, y, M[0]);
    else if (d < 4) put(x, y, M[Math.max(1, Math.min(6, Math.round(3.6 + lit * 2.4 + (d < 2 ? 0.7 : d < 3 ? 0 : -0.8))))]);
    else if (d < 5) put(x, y, M[0]);
    else { const v = (y - 8) / 24, glow = L.glow && d < 6.4; put(x, y, glow ? M[3] : L.face[v < 0.3 ? 2 : v < 0.65 ? 1 : 0]); }
  }
  if (L.rivets) for (const y of [11, 29]) { both(6, y, M[6]); both(7, y + 1, M[1]); }
  if (L.chevron) for (let k = 0; k < 5; k++) for (let w = 0; w < 3; w++) both(19 - k, 34 + w - k * 0.6, M[w === 0 ? 6 : w === 1 ? 4 : 1]);
  if (L.crown) {
    for (let x = 0; x < 9; x++) { const h = 3 + Math.max(0, 6 - x * 2.2, 4 - Math.abs(x - 7) * 2); for (let y = 0; y < h; y++) both(19 - x, 7 - y, M[y === 0 ? 2 : y > h - 1.5 ? 6 : 4]); }
    both(19, 5, M[6]); outline();
  }
  return out;
}

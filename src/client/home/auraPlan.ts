import type { LootRarity } from '../../core/cosmetics/loot-items';

/**
 * What moves around the lobby avatar for each aura (0.3.65). Plain numbers and no drawing, so it can be tested.
 * Places are in avatar pixels: the portrait is 40 by 40, and the picture around it reaches AROUND pixels further on every side.
 */
export const AROUND = 10;
export type Motion = 'flame' | 'dust' | 'petal' | 'snow' | 'bubble' | 'smoke' | 'spark' | 'drift';
type Plan = { move: Motion; /** Dark to light. Empty: the player's own aura colour. */ colors?: string[]; /** Strikes of lightning a second at common rarity. */ bolts?: number };
const FIRE = ['#8e2f22', '#d9582b', '#f59a3c', '#ffe08a'], GOLD = ['#8a6423', '#d3a03f', '#ffd76a', '#fff6cf'];
export const PLANS: Record<string, Plan> = {
  flames: { move: 'flame', colors: FIRE }, embers: { move: 'flame', colors: FIRE }, phoenix: { move: 'flame', colors: ['#a5332a', '#f0702e', '#ffc24d', '#fff1b8'] },
  bolts: { move: 'spark', bolts: 0.5 }, thunderhead: { move: 'spark', colors: ['#4a6fb0', '#8fc4ff', '#d8efff', '#ffffff'], bolts: 0.4 }, ring: { move: 'spark' },
  coins: { move: 'dust', colors: GOLD }, coinorbit: { move: 'dust', colors: GOLD }, halo: { move: 'dust', colors: GOLD }, crown: { move: 'dust', colors: GOLD }, sparkles: { move: 'dust' }, fireflies: { move: 'dust' }, orbit: { move: 'dust' }, vortex: { move: 'dust' }, blackhole: { move: 'dust', colors: ['#5b3a86', '#c86a3a', '#ffcf6b', '#ffffff'] }, comets: { move: 'dust' },
  petals: { move: 'petal', colors: ['#b8577c', '#e58aa8', '#f7bccd', '#fff0f4'] }, butterflies: { move: 'petal' },
  frost: { move: 'snow', colors: ['#6f9fc0', '#a9d6ec', '#e2f6ff', '#ffffff'] }, bubbles: { move: 'bubble' }, smoke: { move: 'smoke', colors: ['#2c3531', '#46524b', '#64736b', '#8b9790'] }, ghosts: { move: 'smoke', colors: ['#43365e', '#6a5792', '#9a86c4', '#d6c8f0'] },
};
export const planOf = (id: string): Plan | null => (id === 'none' ? null : PLANS[id] ?? { move: 'drift' });
const MANY: Record<LootRarity, number> = { common: 16, uncommon: 26, rare: 40, epic: 60, legendary: 90 };
/** How many pieces fly at once: more for a rarer aura, about half on a phone. */
export const countOf = (move: Motion, rarity: LootRarity, phone = false) => Math.round(MANY[rarity] * (move === 'flame' ? 1.5 : move === 'smoke' || move === 'bubble' ? 0.5 : 1) * (phone ? 0.5 : 1));
export const wildness = (r: LootRarity) => ({ common: 1, uncommon: 1.1, rare: 1.25, epic: 1.45, legendary: 1.7 })[r];

const rnd = (i: number, salt: number) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(salt + 11, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export type Piece = { x: number; y: number; /** Size in avatar pixels. */ size: number; /** Which of the four colours, 0 dark to 3 light. */ tone: number; alpha: number; /** Behind the body: hidden where the avatar is. */ behind: boolean; pic: number };

/** Piece `i` at second `t`. The same second always gives the same place, so nothing has to be remembered between pictures. */
export function pieceAt(move: Motion, i: number, t: number, wild = 1): Piece {
  const a = rnd(i, 1), b = rnd(i, 2), c = rnd(i, 3), low = 39 + AROUND, high = -AROUND, behind = i % 5 !== 0;
  if (move === 'flame') { // hugs the shoulders and head, narrowing as it climbs
    const life = 0.8 + a * 0.9, n = Math.floor((t * wild) / life + b), k = (t * wild) / life + b - n, u = rnd(i, n * 7 + 5), side = u < 0.5 ? -1 : 1, off = 12 + rnd(i, n * 7 + 6) * 9;
    return { x: 19.5 + side * off * (1 - k * 0.35) + Math.sin(t * 7 + i) * k * 1.6, y: 40 - k * (22 + c * 24), size: k < 0.3 ? 2.5 : k < 0.65 ? 1.75 : 1, tone: k < 0.18 ? 3 : k < 0.42 ? 2 : k < 0.72 ? 1 : 0, alpha: k > 0.85 ? 0.5 : 1, behind: i % 9 !== 0, pic: 0 };
  }
  if (move === 'dust' || move === 'spark') { // circles the body while it climbs
    const turn = t * wild * (move === 'spark' ? 1.5 : 0.55) * (0.7 + a * 0.6) + b * Math.PI * 2, k = (c + t * wild * (0.05 + a * 0.05)) % 1, wide = 17 + a * 8, lit = Math.sin(t * (3 + b * 4) + i * 2.1);
    return { x: 19.5 + Math.cos(turn) * wide, y: 42 - k * 50 + Math.sin(turn) * 4, size: lit > 0.75 ? 1.5 : 1, tone: lit > 0.75 ? 3 : lit > 0 ? 2 : 1, alpha: Math.min(1, Math.sin(k * Math.PI) * 2.2) * (lit < -0.7 ? 0.35 : 1), behind: Math.sin(turn) < 0, pic: lit > 0.9 ? 2 : 0 };
  }
  if (move === 'smoke' || move === 'bubble') {
    const k = (a + t * wild * (0.1 + b * 0.08)) % 1, side = i % 2 ? 1 : -1;
    return { x: 19.5 + side * (13 + c * 12) + Math.sin(t * 1.3 + i) * 2, y: low - k * (low - high), size: move === 'smoke' ? 5 - k * 2.5 : 2 + b * 2, tone: move === 'smoke' ? (k < 0.4 ? 1 : 2) : 2, alpha: move === 'smoke' ? (1 - k) * 0.55 : k > 0.93 ? 0 : 0.9, behind: move === 'smoke' || behind, pic: move === 'smoke' ? 3 : 4 };
  }
  // Falling things: petals tumble across, snow comes straight down. Anything else drifts up slowly in the aura's colour.
  const fall = move !== 'drift', k = (a + t * wild * (move === 'petal' ? 0.13 + b * 0.08 : 0.08 + b * 0.07)) % 1, y = high + k * (low - high);
  return { x: high + c * (low - high) + Math.sin(t * (move === 'petal' ? 1.5 : 0.8) + i * 1.7) * (move === 'petal' ? 5 : 2.2), y: fall ? y : 39 - y, size: move === 'petal' ? 2 : b > 0.7 ? 1.5 : 1, tone: 1 + Math.floor(b * 2.99), alpha: Math.min(1, Math.sin(k * Math.PI) * 4), behind: i % 3 !== 0, pic: move === 'petal' ? (Math.floor(t * 4 + i) % 2 ? 1 : 5) : 0 };
}

/** The points of a lightning strike beside the body. `n` picks a new one each time. */
export function boltAt(n: number): Array<[number, number]> {
  const side = rnd(n, 21) < 0.5 ? -1 : 1, pts: Array<[number, number]> = []; let x = 19.5 + side * (15 + rnd(n, 22) * 7);
  for (let y = -AROUND + 1, j = 0; y < 30 + rnd(n, 23) * 12; y += 3 + rnd(n, 30 + j) * 4, j++) { pts.push([x, y]); x = 19.5 + side * Math.max(12, side * (x - 19.5) + (rnd(n, 60 + j) - 0.5) * 9); }
  return pts;
}

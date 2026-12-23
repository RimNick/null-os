import { RANK_TIERS } from '../scoring/ranks';
import { AVATAR_ITEMS } from './avatar-items';
import { FINISH_ITEMS } from './finish-items';
import { ACHIEVEMENTS, BANNERS, EMBLEMS } from './items';
import { ACCENTS, BADGES, PATTERNS, SEASON_TRACK, TITLES, unlocked } from './progression';
import type { CosmeticItem } from './types';

/**
 * EVERY COSMETIC IN THE GAME (0.3.32), in one list. The admin panel shows this list, and the server refuses keys that
 * are not in it. Everything is free or earned by playing: nothing here is ever for sale (AGENTS.md rule 1).
 */
const startsWith = unlocked(0);
const trackHow = (kind: string, id: string) => {
  const r = SEASON_TRACK.find((x) => x.kind === kind && x.id === id);
  return r ? `Season Track level ${r.level}.` : 'Everyone has it.';
};
const achievementHow = (id: string | null) => {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  return a ? `${a.name}: ${a.description}` : 'Everyone has it.';
};

export const COSMETICS: CosmeticItem[] = [
  ...EMBLEMS.map((e): CosmeticItem => ({ key: `emblem:${e.id}`, kind: 'emblem', name: e.name, how: achievementHow(e.unlock), free: e.unlock === null, fallback: e.id === 'twin-slash' })),
  ...BANNERS.map((b): CosmeticItem => ({ key: `banner:${b.id}`, kind: 'banner', name: b.name, how: achievementHow(b.unlock), free: b.unlock === null, fallback: b.id === 'obsidian' })),
  ...PATTERNS.map((p): CosmeticItem => ({ key: `pattern:${p.id}`, kind: 'pattern', name: p.name, how: trackHow('pattern', p.id), free: startsWith.patterns.has(p.id), fallback: p.id === 'default' })),
  ...ACCENTS.map((a): CosmeticItem => ({ key: `accent:${a.id}`, kind: 'accent', name: a.name, how: trackHow('accent', a.id), free: startsWith.accents.has(a.id), fallback: a.id === 'default' })),
  ...TITLES.map((t): CosmeticItem => ({ key: `title:${t.id}`, kind: 'title', name: t.name, how: t.how, free: t.id === 'trader', fallback: t.id === 'trader' })),
  ...RANK_TIERS.map((t): CosmeticItem => ({ key: `border:${t}`, kind: 'border', name: `${t} border`, how: `Reach ${t}.`, free: t === RANK_TIERS[0], fallback: t === RANK_TIERS[0] })),
  ...Object.entries(BADGES).map(([id, b]): CosmeticItem => ({ key: `badge:${id}`, kind: 'badge', name: b.name, how: id.endsWith('_finish') ? 'Play in the season until it ends.' : `Season Track level ${id.replace(/^.*lvl/, '')}.` })),
  ...AVATAR_ITEMS,
  ...FINISH_ITEMS,
];

const byKey = new Map(COSMETICS.map((c) => [c.key, c]));
export const cosmetic = (key: string): CosmeticItem | undefined => byKey.get(key);
export const COSMETIC_KINDS: string[] = [...new Set(COSMETICS.map((c) => c.kind))];

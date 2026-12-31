import { LEVEL_BORDERS } from '../avatar/borders';

/**
 * PLAYER LEVEL (0.3.69): one level for everything you have ever played. It only goes up, has no last level and carries
 * over from season to season, unlike the Season Track (progression.ts), which starts again each season. Both are fed by
 * the same XP. Rewards are cosmetic and earned by playing; nothing here is for sale (AGENTS.md rule 1) and a level never
 * changes a match. Every number is a balancing proposal (rule 9).
 */
export const LEVEL_RULES = {
  /** XP from level 1 to level 2. */
  first: 250,
  /** Every further level needs this much more than the one before... */
  step: 50,
  /** ...until a level costs this much. From there on they all cost the same. */
  most: 1500,
};
/** XP needed to go from this level to the next. */
export const levelCost = (level: number) => Math.min(LEVEL_RULES.most, LEVEL_RULES.first + LEVEL_RULES.step * (Math.max(1, level) - 1));

/** XP at which a level begins. Level 1 begins at 0. */
export function levelStart(level: number): number {
  const n = Math.max(0, Math.floor(level) - 1), rising = Math.min(n, Math.ceil((LEVEL_RULES.most - LEVEL_RULES.first) / LEVEL_RULES.step));
  return rising * LEVEL_RULES.first + (LEVEL_RULES.step * rising * (rising - 1)) / 2 + (n - rising) * LEVEL_RULES.most;
}
export type LevelView = { level: number; /** XP collected inside this level. */ into: number; /** XP this level takes. */ need: number };
export function playerLevel(totalXp: number): LevelView {
  const xp = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;
  let level = 1;
  while (level < 1e4 && levelCost(level) < LEVEL_RULES.most && xp >= levelStart(level + 1)) level++;
  if (levelCost(level) >= LEVEL_RULES.most) level += Math.floor((xp - levelStart(level)) / LEVEL_RULES.most);
  return { level, into: xp - levelStart(level), need: levelCost(level) };
}

/** What a level gives. Titles are listed in progression.ts and frames in avatar/borders.ts, unlocked by these levels. */
export type LevelReward = { level: number; key: string; name: string };
export const LEVEL_TITLES = [
  { id: 'lv_regular', name: 'Floor Regular', level: 5 }, { id: 'lv_seasoned', name: 'Seasoned', level: 15 }, { id: 'lv_tape', name: 'Tape Reader', level: 20 },
  { id: 'lv_maker', name: 'Market Maker', level: 30 }, { id: 'lv_oldhand', name: 'Old Hand', level: 40 }, { id: 'lv_boss', name: 'Floor Boss', level: 60 },
  { id: 'lv_institution', name: 'The Institution', level: 75 }, { id: 'lv_legend', name: 'Living Legend', level: 100 },
];
/** Avatar frames: a first one at 10, then a border every 25 levels up to 1000. */
export const LEVEL_FRAMES = [{ id: 'staircase', name: 'Staircase', level: 10 }, ...LEVEL_BORDERS.map(({ id, name, level }) => ({ id, name, level }))];
export const LEVEL_REWARDS: LevelReward[] = [
  ...LEVEL_TITLES.map((t) => ({ level: t.level, key: `title:${t.id}`, name: t.name })),
  ...LEVEL_FRAMES.map((f) => ({ level: f.level, key: `avatar.frame:${f.id}`, name: f.name })),
].sort((a, b) => a.level - b.level);
/** Rewards on the way from one level to another. */
export const rewardsBetween = (from: number, to: number) => LEVEL_REWARDS.filter((r) => r.level > from && r.level <= to);

/** The crest behind the number wears the border of the last milestone. Until the first one it is plain stone. */
export type Crest = { id: string; name: string; level: number; color: string };
export const CRESTS: Crest[] = [{ id: 'stone', name: 'Stone', level: 1, color: '#a3b1a9' }, ...LEVEL_BORDERS.map((b) => ({ id: b.id, name: b.name, level: b.level, color: b.main }))];
export const crestAt = (level: number) => [...CRESTS].reverse().find((c) => level >= c.level) ?? CRESTS[0];
/** The borders by hundreds. */
export const BORDER_THEMES = ['Metals', 'Stones', 'Weather', 'The trading floor', 'Royalty', 'Beasts', 'Sky', 'Space', 'Beyond', 'The top'].map((name, i) => ({ name, borders: CRESTS.slice(i * 4 + 1, i * 4 + 5) }));

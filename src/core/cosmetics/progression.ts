import { LOOT_TITLES } from './loot-items';
import { SEASON_TITLES } from '../season/items';
import { LEVEL_TITLES } from './level';

/**
 * Progression (0.3.6): Season Track, titles, banner patterns and accents, season badges and season recaps.
 *
 * Everything here is EARNED BY PLAYING. There is no premium track, nothing to buy, and no currency
 * (AGENTS.md hard rule 1). The Season Track is a free level ladder: season XP comes from ranked matches (and a little
 * from Personal Trading), every level unlocks a cosmetic, and it resets with the season. Values are PROPOSED.
 */
export type PatternId = 'default' | 'lines' | 'grid' | 'rays' | 'waves' | 'chevrons' | 'circuit' | 'stars' | 'candles' | 'none';
export type AccentId = 'default' | 'null' | 'gold' | 'amethyst' | 'ice' | 'crimson' | 'emerald' | 'silver' | 'sunset';

export const PATTERNS: Array<{ id: PatternId; name: string }> = [
  { id: 'default', name: 'Banner default' }, { id: 'none', name: 'Plain' }, { id: 'lines', name: 'Lines' }, { id: 'grid', name: 'Grid' }, { id: 'rays', name: 'Rays' },
  { id: 'waves', name: 'Waves' }, { id: 'chevrons', name: 'Chevrons' }, { id: 'circuit', name: 'Circuit' }, { id: 'stars', name: 'Starfield' }, { id: 'candles', name: 'Candles' },
];
export const ACCENTS: Array<{ id: AccentId; name: string; color: string }> = [
  { id: 'default', name: 'Banner default', color: 'transparent' },
  { id: 'null', name: 'NULL green', color: '#baff86' }, { id: 'silver', name: 'Silver', color: '#b5beb9' }, { id: 'gold', name: 'Gold', color: '#edca77' },
  { id: 'amethyst', name: 'Amethyst', color: '#bd8aff' }, { id: 'ice', name: 'Ice', color: '#8fc7e8' }, { id: 'crimson', name: 'Crimson', color: '#e0848e' },
  { id: 'emerald', name: 'Emerald', color: '#7fd89c' }, { id: 'sunset', name: 'Sunset', color: '#ff9f6b' },
];

/** Player stats tracked from 0.3.6 (absent = zero for older profiles). */
export type ProgressStats = {
  curStreak: number; bestStreak: number;
  formatWins: Record<string, number>; formatMatches: Record<string, number>;
  blitzMatches: number; blitzWins: number; historicalMatches: number;
  longWins: number; quickWins: number; comebacks: number; teamWins: number;
  /** Rank position (rankIndex × 100 + LP) after each ranked match, oldest first, last 60. */
  rankTrail: number[];
};
export const EMPTY_STATS: ProgressStats = { curStreak: 0, bestStreak: 0, formatWins: {}, formatMatches: {}, blitzMatches: 0, blitzWins: 0, historicalMatches: 0, longWins: 0, quickWins: 0, comebacks: 0, teamWins: 0, rankTrail: [] };

export type SeasonRecap = {
  seasonId: string; seasonName: string; endedAt: string;
  matches: number; wins: number; lpNet: number; bank: number; bestReturn: number | null;
  level: number; rankLabel: string; badge: string | null;
};

// ---------- Season Track ----------
export const XP_PER_LEVEL = 300;
export const TRACK_LEVELS = 30;
export type TrackReward = { level: number; kind: 'pattern' | 'accent' | 'title' | 'badge'; id: string; name: string };
export const SEASON_TRACK: TrackReward[] = [
  { level: 1, kind: 'accent', id: 'null', name: 'NULL green accent' },
  { level: 2, kind: 'pattern', id: 'chevrons', name: 'Chevrons pattern' },
  { level: 3, kind: 'title', id: 's0_rookie', name: 'Title: Season 0 Rookie' },
  { level: 4, kind: 'accent', id: 'silver', name: 'Silver accent' },
  { level: 5, kind: 'pattern', id: 'grid', name: 'Grid pattern' },
  { level: 6, kind: 'accent', id: 'ice', name: 'Ice accent' },
  { level: 7, kind: 'pattern', id: 'waves', name: 'Waves pattern' },
  { level: 8, kind: 'title', id: 's0_contender', name: 'Title: Contender' },
  { level: 9, kind: 'accent', id: 'emerald', name: 'Emerald accent' },
  { level: 10, kind: 'badge', id: 's0_lvl10', name: 'Season 0 badge: Level 10' },
  { level: 12, kind: 'pattern', id: 'circuit', name: 'Circuit pattern' },
  { level: 14, kind: 'accent', id: 'crimson', name: 'Crimson accent' },
  { level: 16, kind: 'title', id: 's0_veteran', name: 'Title: Market Veteran' },
  { level: 18, kind: 'pattern', id: 'candles', name: 'Candles pattern' },
  { level: 20, kind: 'badge', id: 's0_lvl20', name: 'Season 0 badge: Level 20' },
  { level: 22, kind: 'accent', id: 'sunset', name: 'Sunset accent' },
  { level: 24, kind: 'pattern', id: 'stars', name: 'Starfield pattern' },
  { level: 26, kind: 'accent', id: 'amethyst', name: 'Amethyst accent' },
  { level: 28, kind: 'title', id: 's0_elite', name: 'Title: Season 0 Elite' },
  { level: 30, kind: 'badge', id: 's0_lvl30', name: 'Season 0 badge: Level 30' },
];
/** Unlocked from the start. */
const BASE_PATTERNS: PatternId[] = ['default', 'none', 'lines', 'rays'];
const BASE_ACCENTS: AccentId[] = ['default', 'gold'];

export const levelFor = (xp: number) => Math.min(TRACK_LEVELS, Math.floor(xp / XP_PER_LEVEL));
export const xpIntoLevel = (xp: number) => (levelFor(xp) >= TRACK_LEVELS ? XP_PER_LEVEL : xp % XP_PER_LEVEL);

export type XpFacts = { personal: boolean; placement: number; competitors: number; victory: boolean; netReturn: number };
export type XpPart = { label: string; xp: number };
/** XP for one match and what it was for. Personal Trading gives a little; ranked gives more for a better finish and a profit. Counts for the season and the player level. */
export function matchXpParts(o: XpFacts): XpPart[] {
  if (o.personal) return [{ label: 'Finished', xp: 40 }];
  const place = o.competitors > 1 ? Math.round(((o.competitors - o.placement) / (o.competitors - 1)) * 80) : 0;
  return [{ label: 'Match', xp: 120 }, { label: 'Place', xp: place }, { label: 'Win', xp: o.victory ? 60 : 0 }, { label: 'Profit', xp: Math.max(0, Math.min(60, Math.round(o.netReturn * 1200))) }].filter((x) => x.xp > 0);
}
export const matchXp = (o: XpFacts) => matchXpParts(o).reduce((a, x) => a + x.xp, 0);

// ---------- Titles ----------
export type TitleCtx = { achievements: Record<string, string>; stats: ProgressStats; level: number; bank: number; lessonsDone: number; drills: { played: number; sound: number }; lifetimeTrades: number; badges: string[]; /** Player level (level.ts); `level` is the season's. */ playerLevel: number };
export type TitleDef = { id: string; name: string; how: string; earned: (c: TitleCtx) => boolean };
export const TITLES: TitleDef[] = [
  { id: 'trader', name: 'Trader', how: 'Everyone starts here.', earned: () => true },
  { id: 'diamond_hands', name: 'Diamond Hands', how: 'Win 5 trades held for a quarter of the session or longer.', earned: (c) => c.stats.longWins >= 5 },
  { id: 'scalper', name: 'Scalper', how: 'Win 15 quick trades (closed within a fortieth of the session).', earned: (c) => c.stats.quickWins >= 15 },
  { id: 'risk_manager', name: 'Risk Manager', how: 'Earn the Safety Net achievement.', earned: (c) => !!c.achievements.protected },
  { id: 'golden_touch', name: 'Golden Touch', how: 'Earn a gold-tier trade.', earned: (c) => !!c.achievements.gold_trade },
  { id: 'blitz_ace', name: 'Blitz Ace', how: 'Win 3 Blitz matches.', earned: (c) => c.stats.blitzWins >= 3 },
  { id: 'duelist', name: 'Duelist', how: 'Win 3 1v1 matches.', earned: (c) => (c.stats.formatWins.duel ?? 0) >= 3 },
  { id: 'team_player', name: 'Team Player', how: 'Win 5 team matches (2v2, Duo, Trio or 5v5).', earned: (c) => c.stats.teamWins >= 5 },
  { id: 'unbeaten', name: 'Unbeaten', how: 'Win 5 matches in a row.', earned: (c) => c.stats.bestStreak >= 5 },
  { id: 'comeback_kid', name: 'Comeback Kid', how: 'Win a match after being down more than 3%.', earned: (c) => c.stats.comebacks >= 1 },
  { id: 'bank_builder', name: 'Bank Builder', how: 'Reach a Seasonal Bank of +$5,000.', earned: (c) => c.bank >= 5000 || !!c.achievements.bank_5k },
  { id: 'historian', name: 'Historian', how: 'Play 10 matches on real historical markets.', earned: (c) => c.stats.historicalMatches >= 10 },
  { id: 'student', name: 'Student of the Market', how: 'Finish all 12 Academy lessons.', earned: (c) => c.lessonsDone >= 12 },
  { id: 'chart_reader', name: 'Chart Reader', how: 'Play 50 chart drills with 70% sound calls.', earned: (c) => c.drills.played >= 50 && c.drills.sound / c.drills.played >= 0.7 },
  { id: 'centurion', name: 'Centurion', how: 'Close 100 trades.', earned: (c) => c.lifetimeTrades >= 100 },
  { id: 's0_rookie', name: 'Season 0 Rookie', how: 'Season Track level 3.', earned: (c) => c.level >= 3 || c.badges.includes('s0_rookie') },
  { id: 's0_contender', name: 'Contender', how: 'Season Track level 8.', earned: (c) => c.level >= 8 || c.badges.includes('s0_contender') },
  { id: 's0_veteran', name: 'Market Veteran', how: 'Season Track level 16.', earned: (c) => c.level >= 16 || c.badges.includes('s0_veteran') },
  { id: 's0_elite', name: 'Season 0 Elite', how: 'Season Track level 28.', earned: (c) => c.level >= 28 || c.badges.includes('s0_elite') },
  ...LEVEL_TITLES.map((t): TitleDef => ({ id: t.id, name: t.name, how: `Reach player level ${t.level}.`, earned: (c) => c.playerLevel >= t.level })),
];
export const titleName = (id: string | undefined) => (TITLES.find((t) => t.id === id) ?? LOOT_TITLES.find((t) => t.id === id) ?? SEASON_TITLES.find((t) => t.id === id))?.name;

// ---------- Badges (permanent) ----------
export const BADGES: Record<string, { name: string; tone: 'gold' | 'amethyst' | 'silver' | 'green' }> = {
  s0_lvl10: { name: 'Season 0 · Level 10', tone: 'silver' },
  s0_lvl20: { name: 'Season 0 · Level 20', tone: 'gold' },
  s0_lvl30: { name: 'Season 0 · Level 30', tone: 'amethyst' },
  s0_finish: { name: 'Season 0 · Finished', tone: 'green' },
};

/** Cosmetics a player has unlocked: base set, Season Track levels (this season), and anything kept from past seasons. */
export function unlocked(level: number, kept: string[] = []) {
  const track = SEASON_TRACK.filter((r) => r.level <= level);
  const patterns = new Set<PatternId>([...BASE_PATTERNS, ...(track.filter((r) => r.kind === 'pattern').map((r) => r.id) as PatternId[]), ...(kept.filter((k) => k.startsWith('pattern:')).map((k) => k.slice(8)) as PatternId[])]);
  const accents = new Set<AccentId>([...BASE_ACCENTS, ...(track.filter((r) => r.kind === 'accent').map((r) => r.id) as AccentId[]), ...(kept.filter((k) => k.startsWith('accent:')).map((k) => k.slice(7)) as AccentId[])]);
  return { patterns, accents };
}
/** Track rewards are kept for good once earned (written into `kept` when the season ends). */
export const keepRewards = (level: number) => SEASON_TRACK.filter((r) => r.level <= level).map((r) => `${r.kind}:${r.id}`);

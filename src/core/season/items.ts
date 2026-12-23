import type { CosmeticItem } from '../cosmetics/types';

/**
 * Cosmetics that only the Seasonal Bank gives: on the way up (milestones) and for the top places when a season ends.
 * The rules are in season.ts and the banner art in src/client/season/banners.ts. Only the server hands these out.
 */
export type SeasonBannerId = 'deposit' | 'bullion' | 'reserve' | 's0_champion' | 's0_podium' | 's0_topten';
export type SeasonBanner = { id: SeasonBannerId; name: string; about: string; how: string; animated: boolean };
export const SEASON_BANNERS: SeasonBanner[] = [
  { id: 'deposit', name: 'Deposit Boxes', about: 'One of them is yours.', how: 'Seasonal Bank milestone: $10,000.', animated: false },
  { id: 'bullion', name: 'Bullion', about: 'Stacked, counted, still warm.', how: 'Seasonal Bank milestone: $100,000.', animated: true },
  { id: 'reserve', name: 'The Reserve', about: 'The door is open. It knows you.', how: 'Seasonal Bank milestone: $500,000.', animated: true },
  { id: 's0_champion', name: 'Season 0 Champion', about: 'There is only one of these.', how: 'Finish Season 0 in 1st place on the global leaderboard.', animated: true },
  { id: 's0_podium', name: 'Season 0 Podium', about: 'Three steps. You stood on one.', how: 'Finish Season 0 in the top 3 of the global leaderboard.', animated: true },
  { id: 's0_topten', name: 'Season 0 Top Ten', about: 'Ten names out of everyone.', how: 'Finish Season 0 in the top 10 of the global leaderboard.', animated: false },
];
export const SEASON_TITLES: Array<{ id: string; name: string; how: string }> = [
  { id: 'b_black', name: 'In the Black', how: 'Seasonal Bank milestone: $5,000.' },
  { id: 'b_rainmaker', name: 'Rainmaker', how: 'Seasonal Bank milestone: $35,000.' },
  { id: 'b_oldmoney', name: 'Old Money', how: 'Seasonal Bank milestone: $150,000.' },
  { id: 'b_centralbank', name: 'Central Bank', how: 'Seasonal Bank milestone: $500,000.' },
  { id: 's0_champion', name: 'Season 0 Champion', how: 'Finish Season 0 in 1st place on the global leaderboard.' },
  { id: 's0_podium', name: 'Season 0 Podium', how: 'Finish Season 0 in the top 3 of the global leaderboard.' },
  { id: 's0_topten', name: 'Season 0 Top Ten', how: 'Finish Season 0 in the top 10 of the global leaderboard.' },
  { id: 's0_tophundred', name: 'Season 0 Top 100', how: 'Finish Season 0 in the top 100 of the global leaderboard.' },
];

const banners = new Map<string, SeasonBanner>(SEASON_BANNERS.map((b) => [b.id, b]));
export const seasonBanner = (id: string): SeasonBanner | undefined => banners.get(id);
/** Catalogue entries, for the server and the admin panel. */
export const SEASON_ITEMS: CosmeticItem[] = [
  ...SEASON_BANNERS.map((b): CosmeticItem => ({ key: `banner:${b.id}`, kind: 'banner', name: b.name, how: b.how })),
  ...SEASON_TITLES.map((t): CosmeticItem => ({ key: `title:${t.id}`, kind: 'title', name: t.name, how: t.how })),
];
const names = new Map(SEASON_ITEMS.map((x) => [x.key, x.name]));
export const seasonItemName = (key: string) => names.get(key) ?? key;
/** Only the server gives these: a game's own claim to have earned one is never believed. */
export const isSeasonKey = (key: string) => names.has(key);

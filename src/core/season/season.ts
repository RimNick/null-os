import type { LootRarity } from '../cosmetics/loot-items';

/**
 * WHAT THE SEASONAL BANK IS FOR: milestones on the way up, a global leaderboard, and prizes for the top places when the
 * season ends. Shared by the server, which decides everything here, and the client, which shows it.
 *
 * The bank is a score and is never spent. Rewards are cosmetics and chests, earned by playing, never sold (AGENTS.md
 * rule 1). Every number is a balancing proposal (rule 9).
 */
/** The current season. Changing `id` ends the old one: the server pays its prizes and every bank starts again at $0. */
export const CURRENT_SEASON = { id: 's0', name: 'Season 0', note: 'Provisional', endsAt: '2027-03-01T00:00:00Z' } as const;
export const seasonName = (id: string) => `Season ${id.replace(/^s/, '')}`;

/** Owner decision (2026-12-23): profits the Autopilot made go into the bank at half. Losses count in full. */
export const BANK_RULES = { autopilotShare: 0.5 };
/**
 * What is kept off the bank. Never more than the Autopilot's share of what the match made as a whole, so a match that
 * ended in profit always adds to the bank.
 */
export const autopilotCut = (matchProfit: number, pilotProfit: number) => Math.max(0, Math.round(Math.min(matchProfit, pilotProfit) * (1 - BANK_RULES.autopilotShare) * 100) / 100);

export type ChestGift = Partial<Record<LootRarity, number>>;
export type Reward = { items?: string[]; chests?: ChestGift };
export type Milestone = Reward & { at: number };
/** Reached once per season, and kept when the bank drops again. */
export const MILESTONES: Milestone[] = [
  { at: 1_000, chests: { common: 1 } },
  { at: 2_500, chests: { uncommon: 1 } },
  { at: 5_000, items: ['title:b_black'] },
  { at: 10_000, items: ['banner:deposit'] },
  { at: 20_000, chests: { rare: 1 } },
  { at: 35_000, items: ['title:b_rainmaker'] },
  { at: 50_000, chests: { epic: 1 } },
  { at: 75_000, chests: { rare: 2 } },
  { at: 100_000, items: ['banner:bullion'] },
  { at: 150_000, items: ['title:b_oldmoney'] },
  { at: 250_000, chests: { legendary: 1 } },
  { at: 500_000, items: ['banner:reserve', 'title:b_centralbank'] },
];

export const BOARD = {
  /** Rows sent to a player, besides their own neighbourhood. */
  top: 100,
  /** Finished matches this season before a player is ranked. */
  minMatches: 1,
};

/** Season-end prizes. A place gets its own tier and every tier below it. */
export type PrizeTier = { upTo: number; label: string; items: string[] };
export const SEASON_PRIZES: Record<string, PrizeTier[]> = {
  s0: [
    { upTo: 1, label: '1st', items: ['banner:s0_champion', 'title:s0_champion'] },
    { upTo: 3, label: 'Top 3', items: ['banner:s0_podium', 'title:s0_podium'] },
    { upTo: 10, label: 'Top 10', items: ['banner:s0_topten', 'title:s0_topten'] },
    { upTo: 100, label: 'Top 100', items: ['title:s0_tophundred'] },
  ],
};
/** A season-end prize needs this many finished matches and money earned, so an empty board hands nothing out. */
export const PRIZE_RULES = { minMatches: 10 };
export const canWinPrize = (r: { net: number; matches: number }) => r.net > 0 && r.matches >= PRIZE_RULES.minMatches;
export const prizesFor = (seasonId: string, place: number) => (SEASON_PRIZES[seasonId] ?? []).filter((t) => place <= t.upTo).flatMap((t) => t.items);

export const nextMilestone = (reached: number[], bank: number) => MILESTONES.find((m) => !reached.includes(m.at) && bank < m.at);

// ---------- standings ----------
export type Standing = { id: string; name: string; net: number; matches: number };
/** Most earned first. Level on money: fewer matches first, then by name, so the order never flickers. */
export const byEarnings = (a: Standing, b: Standing) => b.net - a.net || a.matches - b.matches || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export type BoardRow = { place: number; name: string; net: number; matches: number; avatar?: string; you?: true };
/** The player just above you, and how much more than their total you still need. */
export type Rival = { place: number; name: string; avatar?: string; gap: number };
export type SeasonBoard = {
  season: { id: string; name: string; endsAt: string | null };
  players: number;
  top: BoardRow[];
  /** You and the players around you, when you are signed in. `place` is null until you are ranked. */
  you: null | { place: number | null; net: number; matches: number; reached: number[]; ahead: Rival | null; around: BoardRow[] };
};
/** Sent with an online match result: what it did for the milestones and the leaderboard. */
export type SeasonStep = {
  reached: number[];
  place: number | null;
  placeBefore: number | null;
  players: number;
  ahead: Rival | null;
  /** The next milestone still to reach. Absent when all are. */
  next?: number;
};
/** One cent more than the player ahead: what it takes to pass them. */
export const gapTo = (ahead: number, you: number) => Math.round((ahead - you + 0.01) * 100) / 100;

import { load, save } from '../storage';
import { applyLp, rankIndex, STARTING_RANK, type Rank, type RankTier } from '../../core/scoring/ranks';
import type { MatchResult } from '../../core/match/match';

export type EmblemId = 'twin-slash' | 'monolith' | 'candle-crown' | 'orbit' | 'ledger' | 'apex';
export type BannerId = 'obsidian' | 'verdant' | 'ember' | 'aurora' | 'meridian';

export type AchievementDef = { id: string; name: string; description: string; icon: 'trophy' | 'shield' | 'bolt' | 'candle' | 'crown' | 'eye' };
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_match', name: 'First Session', description: 'Complete your first match.', icon: 'candle' },
  { id: 'first_profit', name: 'In the Green', description: 'Close a profitable trade.', icon: 'bolt' },
  { id: 'victory', name: 'Victor', description: 'Win a match.', icon: 'trophy' },
  { id: 'top_lobby', name: 'Top of the Lobby', description: 'Finish first among all competitors.', icon: 'crown' },
  { id: 'amethyst_trade', name: 'Measured Edge', description: 'Earn an amethyst-tier trade.', icon: 'eye' },
  { id: 'gold_trade', name: 'Golden Execution', description: 'Earn a gold-tier trade.', icon: 'trophy' },
  { id: 'capital_keeper', name: 'Capital Keeper', description: 'Finish with under 2% drawdown while actively invested.', icon: 'shield' },
  { id: 'protected', name: 'Safety Net', description: 'Close five trades with protective orders in one match.', icon: 'shield' },
];

export const EMBLEMS: Array<{ id: EmblemId; name: string; unlock: string | null }> = [
  { id: 'twin-slash', name: 'Twin Slash', unlock: null },
  { id: 'monolith', name: 'Monolith', unlock: null },
  { id: 'candle-crown', name: 'Candle Crown', unlock: 'first_profit' },
  { id: 'orbit', name: 'Orbit', unlock: 'capital_keeper' },
  { id: 'ledger', name: 'Ledger', unlock: 'protected' },
  { id: 'apex', name: 'Apex', unlock: 'gold_trade' },
];

export const BANNERS: Array<{ id: BannerId; name: string; unlock: string | null }> = [
  { id: 'obsidian', name: 'Obsidian', unlock: null },
  { id: 'verdant', name: 'Verdant', unlock: null },
  { id: 'meridian', name: 'Meridian', unlock: 'first_match' },
  { id: 'ember', name: 'Ember', unlock: 'victory' },
  { id: 'aurora', name: 'Aurora', unlock: 'amethyst_trade' },
];

/** The current season. Changing `id` resets every player's season record (including the Seasonal Bank) on next load. */
export const CURRENT_SEASON = { id: 's0', name: 'Season 0', note: 'Provisional' } as const;

export type MatchSummary = {
  /** Net dollars won or lost in the match (absent before 0.3.4). */
  profit?: number;
  /** Season id the match counted towards (absent before 0.3.4). */
  season?: string;
  at: string; format: string; seed: string; placement: number; competitors: number; netReturn: number; lp: number; victory: boolean; trades: number;
  /** Absent before 0.3.0 (synthetic). */
  market?: 'synthetic' | 'historical';
};

export type Profile = {
  version: 1;
  name: string;
  emblem: EmblemId;
  banner: BannerId;
  /** 'auto' follows current rank; otherwise any earned rank tier (highest achieved or below). */
  border: 'auto' | RankTier;
  featured: string[];
  rank: Rank;
  highestRank: Rank;
  achievements: Record<string, string>;
  /**
   * Season record. `bank` is the Seasonal Bank: net dollars earned across the season's ranked matches, beyond the
   * $10,000 every match starts with (it goes up with profits and down with losses, and resets each season).
   * Part of the public profile data the multiplayer layer will sync. Absent in profiles from before 0.3.4 (= 0).
   */
  season: { id?: string; matches: number; wins: number; lpNet: number; bestReturn: number | null; bank?: number };
  lifetime: { matches: number; wins: number; trades: number; profitableTrades: number; bestReturn: number | null; worstReturn: number | null; tierCounts: Record<string, number> };
  history: MatchSummary[];
};

export const DEFAULT_PROFILE: Profile = {
  version: 1,
  name: 'New Trader',
  emblem: 'twin-slash',
  banner: 'obsidian',
  border: 'auto',
  featured: [],
  rank: STARTING_RANK,
  highestRank: STARTING_RANK,
  achievements: {},
  season: { id: CURRENT_SEASON.id, matches: 0, wins: 0, lpNet: 0, bestReturn: null, bank: 0 },
  lifetime: { matches: 0, wins: 0, trades: 0, profitableTrades: 0, bestReturn: null, worstReturn: null, tierCounts: {} },
  history: [],
};

const KEY = 'null.profile.v1';
export const loadProfile = (): Profile => {
  const p = load<Profile>(KEY, DEFAULT_PROFILE);
  // New season: start a fresh season record (rank and lifetime stats carry over).
  if ((p.season.id ?? 's0') !== CURRENT_SEASON.id) return { ...p, season: { ...DEFAULT_PROFILE.season } };
  return p;
};
/** Seasonal Bank in dollars (see Profile.season). */
export const seasonBank = (p: Profile) => p.season.bank ?? 0;
export const saveProfile = (p: Profile) => save(KEY, p);

export const isUnlocked = (p: Profile, unlock: string | null) => unlock === null || !!p.achievements[unlock];

/**
 * Apply a settled LOCAL match to the local profile. Local results are practice
 * records: in production, LP and rewards come only from verified server results.
 */
export function applyMatchResult(p: Profile, r: MatchResult): { profile: Profile; newAchievements: string[]; rankBefore: Rank; promoted: boolean; demoted: boolean } {
  const pl = r.player;
  const now = new Date().toISOString();
  const earned: string[] = [];
  const grant = (id: string, cond: boolean) => {
    if (cond && !p.achievements[id]) earned.push(id);
  };
  grant('first_match', true);
  grant('first_profit', pl.trades.some((t) => t.netPnl > 0));
  grant('victory', r.victory);
  grant('top_lobby', pl.placement === 1);
  grant('amethyst_trade', pl.trades.some((t) => t.tier === 'amethyst' || t.tier === 'gold'));
  grant('gold_trade', pl.trades.some((t) => t.tier === 'gold'));
  grant('capital_keeper', pl.metrics.maxDrawdown < 0.02 && pl.metrics.avgExposure >= 0.1);
  grant('protected', pl.trades.filter((t) => t.usedProtectiveOrder).length >= 5);
  const lp = applyLp(p.rank, pl.lp.total);
  const tierCounts = { ...p.lifetime.tierCounts };
  for (const t of pl.trades) tierCounts[t.tier] = (tierCounts[t.tier] ?? 0) + 1;
  const ret = pl.metrics.netReturn;
  const achievements = { ...p.achievements };
  for (const id of earned) achievements[id] = now;
  const featured = p.featured.length < 3 ? [...p.featured, ...earned].slice(0, 3) : p.featured;
  const profile: Profile = {
    ...p,
    rank: lp.rank,
    highestRank: rankIndex(lp.rank) > rankIndex(p.highestRank) ? lp.rank : p.highestRank,
    achievements,
    featured,
    season: {
      id: CURRENT_SEASON.id,
      matches: p.season.matches + 1, wins: p.season.wins + (r.victory ? 1 : 0), lpNet: p.season.lpNet + pl.lp.total,
      bank: Math.round(((p.season.bank ?? 0) + (pl.metrics.finalEquity - pl.metrics.startingCapital)) * 100) / 100,
      bestReturn: p.season.bestReturn === null ? ret : Math.max(p.season.bestReturn, ret),
    },
    lifetime: {
      matches: p.lifetime.matches + 1, wins: p.lifetime.wins + (r.victory ? 1 : 0), trades: p.lifetime.trades + pl.trades.length,
      profitableTrades: p.lifetime.profitableTrades + pl.trades.filter((t) => t.netPnl > 0).length,
      bestReturn: p.lifetime.bestReturn === null ? ret : Math.max(p.lifetime.bestReturn, ret),
      worstReturn: p.lifetime.worstReturn === null ? ret : Math.min(p.lifetime.worstReturn, ret),
      tierCounts,
    },
    history: [{ season: CURRENT_SEASON.id, profit: Math.round((pl.metrics.finalEquity - pl.metrics.startingCapital) * 100) / 100, at: now, format: r.format, seed: r.seed, placement: pl.placement, competitors: r.competitors.length, netReturn: ret, lp: pl.lp.total, victory: r.victory, trades: pl.trades.length, market: r.provenance.kind }, ...p.history].slice(0, 25),
  };
  return { profile, newAchievements: earned, rankBefore: p.rank, promoted: lp.promoted, demoted: lp.demoted };
}

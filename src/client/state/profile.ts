import { load, save } from '../storage';
import { applyLp, rankIndex, STARTING_RANK, type Rank, type RankTier } from '../../core/scoring/ranks';
import { FORMATS, type MatchResult } from '../../core/match/match';
import { EMPTY_STATS, keepRewards, levelFor, matchXp, type AccentId, type PatternId, type ProgressStats, type SeasonRecap } from './progression';
import { rankLabel } from '../../core/scoring/ranks';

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
  // 0.3.6
  { id: 'streak_3', name: 'On a Roll', description: 'Win three matches in a row.', icon: 'bolt' },
  { id: 'blitz_win', name: 'Lightning Round', description: 'Win a Blitz match.', icon: 'bolt' },
  { id: 'duel_win', name: 'Head to Head', description: 'Win a 1v1.', icon: 'crown' },
  { id: 'team_win', name: 'Shared Victory', description: 'Win a team match (2v2, Duo, Trio or 5v5).', icon: 'trophy' },
  { id: 'historical_match', name: 'Time Traveller', description: 'Finish a match on a real historical market.', icon: 'eye' },
  { id: 'comeback', name: 'Comeback', description: 'Win after being down more than 3%.', icon: 'shield' },
  { id: 'bank_5k', name: 'Vault', description: 'Reach a Seasonal Bank of +$5,000.', icon: 'crown' },
  { id: 'hundred_trades', name: 'Centurion', description: 'Close 100 trades.', icon: 'candle' },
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
export const CURRENT_SEASON = { id: 's0', name: 'Season 0', note: 'Provisional', endsAt: '2027-03-01T00:00:00Z' } as const;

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
  season: { id?: string; matches: number; wins: number; lpNet: number; bestReturn: number | null; bank?: number; /** Season Track XP (0.3.6). */ xp?: number };
  lifetime: { matches: number; wins: number; trades: number; profitableTrades: number; bestReturn: number | null; worstReturn: number | null; tierCounts: Record<string, number> };
  history: MatchSummary[];
  // ---- 0.3.6 (all optional so older profiles load unchanged) ----
  /** Selected title id (see TITLES). */
  title?: string;
  /** Banner pattern and accent overrides. */
  pattern?: PatternId;
  accent?: AccentId;
  /** Short motto shown on the profile card (24 chars). */
  motto?: string;
  stats?: ProgressStats;
  /** Permanent badges (season badges and finishes). */
  badges?: string[];
  /** Cosmetics kept from past seasons' tracks ("pattern:x", "accent:y"). */
  kept?: string[];
  pastSeasons?: SeasonRecap[];
  /** A finished season's recap waiting to be shown once. */
  pendingRecap?: SeasonRecap | null;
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
  // New season: recap the old one, keep its track rewards, then start a fresh season record (rank and lifetime stats carry over).
  if ((p.season.id ?? 's0') !== CURRENT_SEASON.id) return rolloverSeason(p, new Date().toISOString());
  return p;
};
/** Close the profile's current season record: recap, permanent badges and kept rewards. */
export function rolloverSeason(p: Profile, now: string, seasonName = `Season ${(p.season.id ?? 's0').replace(/^s/, '')}`): Profile {
  const level = levelFor(p.season.xp ?? 0);
  const badgeIds = [level >= 30 ? 's0_lvl30' : level >= 20 ? 's0_lvl20' : level >= 10 ? 's0_lvl10' : null, p.season.matches > 0 ? 's0_finish' : null]
    .filter((b): b is string => !!b).map((b) => b.replace(/^s0_/, `${p.season.id ?? 's0'}_`));
  const recap: SeasonRecap = { seasonId: p.season.id ?? 's0', seasonName, endedAt: now, matches: p.season.matches, wins: p.season.wins, lpNet: p.season.lpNet, bank: p.season.bank ?? 0, bestReturn: p.season.bestReturn, level, rankLabel: rankLabel(p.rank), badge: badgeIds[0] ?? null };
  const played = p.season.matches > 0;
  return {
    ...p,
    season: { ...DEFAULT_PROFILE.season },
    badges: Array.from(new Set([...(p.badges ?? []), ...badgeIds])),
    kept: Array.from(new Set([...(p.kept ?? []), ...keepRewards(level)])),
    pastSeasons: played ? [recap, ...(p.pastSeasons ?? [])].slice(0, 12) : p.pastSeasons,
    pendingRecap: played ? recap : null,
  };
}
export const seasonXp = (p: Profile) => p.season.xp ?? 0;
export const seasonLevel = (p: Profile) => levelFor(seasonXp(p));
/** Personal Trading sessions add a little Season Track XP (no LP, rank or bank). */
export const applyPersonalXp = (p: Profile): Profile => ({ ...p, season: { ...p.season, xp: seasonXp(p) + matchXp({ personal: true, placement: 1, competitors: 1, victory: false, netReturn: 0 }) } });

/** Seasonal Bank in dollars (see Profile.season). */
export const seasonBank = (p: Profile) => p.season.bank ?? 0;
export const saveProfile = (p: Profile) => save(KEY, p);

export const isUnlocked = (p: Profile, unlock: string | null) => unlock === null || !!p.achievements[unlock];

/**
 * Apply a settled LOCAL match to the local profile. Local results are practice
 * records: in production, LP and rewards come only from verified server results.
 */
export function applyMatchResult(p: Profile, r: MatchResult, opts: { blitz?: boolean; sessionTicks?: number } = {}): { profile: Profile; newAchievements: string[]; rankBefore: Rank; promoted: boolean; demoted: boolean; xp: number } {
  const pl = r.player;
  const now = new Date().toISOString();
  const earned: string[] = [];
  // 0.3.18: achievements are for your own trading, so none are earned in a match where the Autopilot traded.
  const grant = (id: string, cond: boolean) => {
    if (cond && !p.achievements[id] && !r.autopilot?.length && !r.forfeited) earned.push(id);
  };
  grant('first_match', true);
  grant('first_profit', pl.trades.some((t) => t.netPnl > 0));
  grant('victory', r.victory);
  grant('top_lobby', pl.placement === 1);
  grant('amethyst_trade', pl.trades.some((t) => t.tier === 'amethyst' || t.tier === 'gold'));
  grant('gold_trade', pl.trades.some((t) => t.tier === 'gold'));
  grant('capital_keeper', pl.metrics.maxDrawdown < 0.02 && pl.metrics.avgExposure >= 0.1);
  grant('protected', pl.trades.filter((t) => t.usedProtectiveOrder).length >= 5);
  // 0.3.6 stats and achievements
  const st0 = { ...EMPTY_STATS, ...(p.stats ?? {}) };
  const team = FORMATS[r.format].teamSize > 1;
  const span = opts.sessionTicks ?? Math.max(1, r.settledTick);
  const comeback = r.victory && pl.metrics.maxDrawdown > 0.03;
  const st: ProgressStats = {
    ...st0,
    curStreak: r.victory ? st0.curStreak + 1 : 0,
    bestStreak: Math.max(st0.bestStreak, r.victory ? st0.curStreak + 1 : 0),
    formatWins: { ...st0.formatWins, [r.format]: (st0.formatWins[r.format] ?? 0) + (r.victory ? 1 : 0) },
    formatMatches: { ...st0.formatMatches, [r.format]: (st0.formatMatches[r.format] ?? 0) + 1 },
    blitzMatches: st0.blitzMatches + (opts.blitz ? 1 : 0),
    blitzWins: st0.blitzWins + (opts.blitz && r.victory ? 1 : 0),
    historicalMatches: st0.historicalMatches + (r.provenance.kind === 'historical' ? 1 : 0),
    longWins: st0.longWins + pl.trades.filter((t) => t.netPnl > 0 && t.closedTick - t.openedTick >= span / 4).length,
    quickWins: st0.quickWins + pl.trades.filter((t) => t.netPnl > 0 && t.closedTick - t.openedTick <= span / 40).length,
    comebacks: st0.comebacks + (comeback ? 1 : 0),
    teamWins: st0.teamWins + (team && r.victory ? 1 : 0),
    rankTrail: st0.rankTrail,
  };
  const nextBank = (p.season.bank ?? 0) + (pl.metrics.finalEquity - pl.metrics.startingCapital);
  grant('streak_3', st.curStreak >= 3);
  grant('blitz_win', !!opts.blitz && r.victory);
  grant('duel_win', r.format === 'duel' && r.victory);
  grant('team_win', team && r.victory);
  grant('historical_match', r.provenance.kind === 'historical');
  grant('comeback', comeback);
  grant('bank_5k', nextBank >= 5000);
  grant('hundred_trades', p.lifetime.trades + pl.trades.length >= 100);
  // 0.3.30: leaving early earns no XP or achievements, or joining and leaving would be the fastest way up the Season Track.
  const xp = r.forfeited ? 0 : matchXp({ personal: false, placement: pl.placement, competitors: r.competitors.length, victory: r.victory, netReturn: pl.metrics.netReturn });
  // 0.3.18: Casual counts for the Seasonal Bank, stats and XP, never for LP or rank.
  const lp = applyLp(p.rank, r.mode === 'casual' ? 0 : pl.lp.total);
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
      xp: (p.season.xp ?? 0) + xp,
    },
    stats: { ...st, rankTrail: [...st.rankTrail, rankIndex(lp.rank) * 100 + Math.min(99, lp.rank.lp)].slice(-60) },
    lifetime: {
      matches: p.lifetime.matches + 1, wins: p.lifetime.wins + (r.victory ? 1 : 0), trades: p.lifetime.trades + pl.trades.length,
      profitableTrades: p.lifetime.profitableTrades + pl.trades.filter((t) => t.netPnl > 0).length,
      bestReturn: p.lifetime.bestReturn === null ? ret : Math.max(p.lifetime.bestReturn, ret),
      worstReturn: p.lifetime.worstReturn === null ? ret : Math.min(p.lifetime.worstReturn, ret),
      tierCounts,
    },
    history: [{ season: CURRENT_SEASON.id, profit: Math.round((pl.metrics.finalEquity - pl.metrics.startingCapital) * 100) / 100, at: now, format: r.format, seed: r.seed, placement: pl.placement, competitors: r.competitors.length, netReturn: ret, lp: pl.lp.total, victory: r.victory, trades: pl.trades.length, market: r.provenance.kind }, ...p.history].slice(0, 25),
  };
  return { profile, newAchievements: earned, rankBefore: p.rank, promoted: lp.promoted, demoted: lp.demoted, xp };
}

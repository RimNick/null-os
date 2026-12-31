import { load, save } from '../storage';
import type { FinishPair } from '../../core/cosmetics/finish-items';
import { applyLp, rankIndex, STARTING_RANK, type Rank, type RankTier } from '../../core/scoring/ranks';
import { bankedProfit, FORMATS, type MatchResult } from '../../core/match/match';
import { playerLevel } from '../../core/cosmetics/level';
import { EMPTY_STATS, keepRewards, levelFor, matchXpParts, XP_PER_LEVEL, type XpPart, type AccentId, type PatternId, type ProgressStats, type SeasonRecap } from './progression';
import { rankLabel } from '../../core/scoring/ranks';
import { betterTrade, type BestTrade } from '../../core/scoring/bestTrade';

export { ACHIEVEMENTS, BANNERS } from '../../core/cosmetics/items';
export type { AchievementDef, BannerId } from '../../core/cosmetics/items';
import type { BannerId } from '../../core/cosmetics/items';

import { CURRENT_SEASON } from '../../core/season/season';
export { CURRENT_SEASON } from '../../core/season/season';

export type MatchSummary = {
  /** Net dollars the match put into or took from the Seasonal Bank (absent before 0.3.4). */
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
  lifetime: { matches: number; wins: number; trades: number; profitableTrades: number; bestReturn: number | null; worstReturn: number | null; tierCounts: Record<string, number>; /** Best single trade. Absent until one is made in a match that counts. */ bestTrade?: BestTrade };
  history: MatchSummary[];
  /** 0.3.69: all XP ever earned, for the player level. Never reset by a season. Absent = an older profile (see totalXp). */
  totalXp?: number;
  // ---- 0.3.6 (all optional so older profiles load unchanged) ----
  /** 0.3.34: avatar code, and avatar items earned on this device (kept for good, also after a season reset). */
  avatar?: string;
  earnedItems?: string[];
  /** 0.3.56: your card in the lobby shows your rank badge in place of your avatar. */
  badge?: boolean;
  /** 0.3.38: chosen win and loss animations. */
  finish?: FinishPair;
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
  // 0.3.41: older profiles still name the player icon they wore; icons are gone.
  const { emblem: _icon, ...saved } = load<Profile & { emblem?: string }>(KEY, DEFAULT_PROFILE);
  // 0.3.69: fix the XP earned so far before anything resets the season's.
  const p: Profile = { ...saved, totalXp: totalXp(saved) };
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
/** All XP ever earned. A profile from before player levels starts with this season's XP and the levels its past seasons recorded. */
export const totalXp = (p: Profile) => p.totalXp ?? seasonXp(p) + (p.pastSeasons ?? []).reduce((a, s) => a + s.level * XP_PER_LEVEL, 0);
export const levelOf = (p: Profile) => playerLevel(totalXp(p));
/** The one way to earn XP: it counts for the season and for the player level. */
export const addXp = (p: Profile, xp: number): Profile => ({ ...p, totalXp: totalXp(p) + xp, season: { ...p.season, xp: seasonXp(p) + xp } });
/** What a match gave, for the results screen. */
export type XpGain = { before: number; parts: XpPart[] };
const PERSONAL_XP = matchXpParts({ personal: true, placement: 1, competitors: 1, victory: false, netReturn: 0 });
const sum = (parts: XpPart[]) => parts.reduce((a, x) => a + x.xp, 0);
export const seasonLevel = (p: Profile) => levelFor(seasonXp(p));
/** Personal Trading sessions add a little XP (no LP, rank or bank). */
export const applyPersonalXp = (p: Profile): Profile => addXp(p, sum(PERSONAL_XP));
export const personalGain = (p: Profile): XpGain => ({ before: totalXp(p), parts: PERSONAL_XP });

/** Seasonal Bank in dollars (see Profile.season). */
export const seasonBank = (p: Profile) => p.season.bank ?? 0;
export const saveProfile = (p: Profile) => save(KEY, p);

export const isUnlocked = (p: Profile, unlock: string | null) => unlock === null || !!p.achievements[unlock];

/**
 * Apply a settled LOCAL match to the local profile. Local results are practice
 * records: in production, LP and rewards come only from verified server results.
 */
export function applyMatchResult(p: Profile, r: MatchResult, opts: { blitz?: boolean; sessionTicks?: number } = {}): { profile: Profile; newAchievements: string[]; rankBefore: Rank; promoted: boolean; demoted: boolean; xp: number; gain: XpGain } {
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
  const nextBank = (p.season.bank ?? 0) + bankedProfit(r);
  grant('streak_3', st.curStreak >= 3);
  grant('blitz_win', !!opts.blitz && r.victory);
  grant('duel_win', r.format === 'duel' && r.victory);
  grant('team_win', team && r.victory);
  grant('historical_match', r.provenance.kind === 'historical');
  grant('comeback', comeback);
  grant('bank_5k', nextBank >= 5000);
  grant('hundred_trades', p.lifetime.trades + pl.trades.length >= 100);
  // 0.3.30: leaving early earns no XP or achievements, or joining and leaving would be the fastest way up the Season Track.
  const parts = r.forfeited ? [] : matchXpParts({ personal: false, placement: pl.placement, competitors: r.competitors.length, victory: r.victory, netReturn: pl.metrics.netReturn });
  const xp = sum(parts);
  // 0.3.18: Casual counts for the Seasonal Bank, stats and XP, never for LP or rank.
  const lp = applyLp(p.rank, r.mode === 'casual' || r.mode === 'standing' || r.mode === 'winner' ? 0 : pl.lp.total);
  const tierCounts = { ...p.lifetime.tierCounts };
  for (const t of pl.trades) tierCounts[t.tier] = (tierCounts[t.tier] ?? 0) + 1;
  const ret = pl.metrics.netReturn;
  const achievements = { ...p.achievements };
  for (const id of earned) achievements[id] = now;
  const featured = p.featured.length < 3 ? [...p.featured, ...earned].slice(0, 3) : p.featured;
  const profile: Profile = {
    ...p,
    totalXp: totalXp(p) + xp,
    rank: lp.rank,
    highestRank: rankIndex(lp.rank) > rankIndex(p.highestRank) ? lp.rank : p.highestRank,
    achievements,
    featured,
    season: {
      id: CURRENT_SEASON.id,
      matches: p.season.matches + 1, wins: p.season.wins + (r.victory ? 1 : 0), lpNet: p.season.lpNet + pl.lp.total,
      bank: Math.round(nextBank * 100) / 100,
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
      bestTrade: betterTrade(p.lifetime.bestTrade, r),
    },
    history: [{ season: CURRENT_SEASON.id, profit: bankedProfit(r), at: now, format: r.format, seed: r.seed, placement: pl.placement, competitors: r.competitors.length, netReturn: ret, lp: pl.lp.total, victory: r.victory, trades: pl.trades.length, market: r.provenance.kind }, ...p.history].slice(0, 25),
  };
  return { profile, newAchievements: earned, rankBefore: p.rank, promoted: lp.promoted, demoted: lp.demoted, xp, gain: { before: totalXp(p), parts } };
}

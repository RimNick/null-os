import { createRng } from '../../core/rng';
import type { TradeTier } from '../../core/scoring/tiers';
import { load, save } from '../storage';
import type { EmblemId } from '../art/emblems';
import type { AcademyProgress } from './academy';
import type { Profile } from './profile';

/**
 * DAILY AND WEEKLY CHALLENGES (0.3.7). Free goals that pay Season Track XP; nothing to buy, nothing expires into a penalty.
 * Three daily goals (reset at local midnight) and three weekly goals (reset Monday, local time), picked deterministically from
 * the pools below by date, so every player on the same day gets the same set. Balancing numbers live in CHALLENGE_RULES.
 */
export const CHALLENGE_RULES = { dailyXp: 100, weeklyXp: 350, dailyCount: 3, weeklyCount: 3 };

export type MatchContext = {
  mode: 'ranked' | 'casual' | 'standing' | 'winner' | 'personal' | 'custom' | 'boss' | 'bots';
  victory: boolean;
  placement: number;
  competitors: number;
  netReturn: number;
  profit: number;
  maxDrawdown: number;
  tiers: TradeTier[];
  pnls: number[];
  symbols: string[];
  blitz: boolean;
};

type Def = {
  id: string;
  text: string;
  need: number;
  /** Progress added by one finished match (0 = none). */
  match?: (c: MatchContext) => number;
  /** Progress derived from Academy drills done within the period. */
  drills?: true;
  /** Shown as dollars. */
  money?: true;
};

const ranked = (c: MatchContext) => c.mode === 'ranked';
const good: TradeTier[] = ['emerald', 'amethyst', 'gold'];

export const DAILY: Def[] = [
  { id: 'd_play2', text: 'Play 2 ranked matches', need: 2, match: (c) => (ranked(c) ? 1 : 0) },
  { id: 'd_profit', text: 'Finish a ranked match in profit', need: 1, match: (c) => (ranked(c) && c.profit > 0 ? 1 : 0) },
  { id: 'd_tophalf', text: 'Finish in the top half of a ranked match', need: 1, match: (c) => (ranked(c) && c.placement <= Math.ceil(c.competitors / 2) ? 1 : 0) },
  { id: 'd_emerald', text: 'Make an Emerald-or-better trade', need: 1, match: (c) => c.tiers.filter((t) => good.includes(t)).length },
  { id: 'd_blitz', text: 'Play a Blitz match', need: 1, match: (c) => (c.blitz && c.mode !== 'personal' ? 1 : 0) },
  { id: 'd_diverse', text: 'Trade 3 different assets in one match', need: 1, match: (c) => (new Set(c.symbols).size >= 3 ? 1 : 0) },
  { id: 'd_calm', text: 'Finish a match with under 3% drawdown (at least one trade)', need: 1, match: (c) => (c.pnls.length > 0 && c.maxDrawdown < 0.03 ? 1 : 0) },
  { id: 'd_drills', text: 'Complete 5 Academy chart drills', need: 5, drills: true },
  { id: 'd_personal', text: 'Play a Personal Trading session', need: 1, match: (c) => (c.mode === 'personal' ? 1 : 0) },
];

export const WEEKLY: Def[] = [
  { id: 'w_win3', text: 'Win 3 ranked matches', need: 3, match: (c) => (ranked(c) && c.victory ? 1 : 0) },
  { id: 'w_play10', text: 'Play 10 ranked matches', need: 10, match: (c) => (ranked(c) ? 1 : 0) },
  { id: 'w_bank', text: 'Earn $1,000 in ranked matches this week', need: 1000, money: true, match: (c) => (ranked(c) ? c.profit : 0) },
  { id: 'w_gold', text: 'Land 3 Amethyst or Gold trades', need: 3, match: (c) => c.tiers.filter((t) => t === 'amethyst' || t === 'gold').length },
  { id: 'w_clean', text: 'Finish 2 matches with no losing trade (2+ trades)', need: 2, match: (c) => (c.pnls.length >= 2 && c.pnls.every((p) => p >= 0) ? 1 : 0) },
  { id: 'w_drills', text: 'Complete 20 Academy chart drills', need: 20, drills: true },
  { id: 'w_blitz3', text: 'Play 3 Blitz matches', need: 3, match: (c) => (c.blitz && c.mode !== 'personal' ? 1 : 0) },
];

type Period = { key: string; ids: string[]; progress: Record<string, number>; claimed: string[] };
export type ChallengeState = { version: 1; daily: Period; weekly: Period };

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function weekKey(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return dayKey(m);
}
/** When the current day / week ends (local time). */
export function resetsAt(d: Date) {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  const week = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + 7);
  return { day, week };
}

function pick(pool: Def[], n: number, seed: string): string[] {
  const r = createRng(seed);
  const ids = pool.map((d) => d.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = r.int(0, i); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids.slice(0, n);
}

/** Bring a stored state up to the current day and week (new periods start empty). */
export function current(s: ChallengeState | null, now: Date): ChallengeState {
  const dk = dayKey(now), wk = weekKey(now);
  const daily = s?.daily.key === dk ? s.daily : { key: dk, ids: pick(DAILY, CHALLENGE_RULES.dailyCount, `daily:${dk}`), progress: {}, claimed: [] };
  const weekly = s?.weekly.key === wk ? s.weekly : { key: wk, ids: pick(WEEKLY, CHALLENGE_RULES.weeklyCount, `weekly:${wk}`), progress: {}, claimed: [] };
  return { version: 1, daily, weekly };
}

const KEY = 'null.challenges.v1';
export const loadChallenges = () => current(load<ChallengeState | null>(KEY, null), new Date());
export const saveChallenges = (s: ChallengeState) => save(KEY, s);

const def = (id: string) => DAILY.find((d) => d.id === id) ?? WEEKLY.find((d) => d.id === id)!;

/** Add one finished match. Returns the new state and the texts of challenges it completed. */
export function recordMatch(s0: ChallengeState, c: MatchContext, now: Date): { state: ChallengeState; completed: string[] } {
  const s = current(s0, now);
  const completed: string[] = [];
  const bump = (p: Period): Period => {
    const progress = { ...p.progress };
    for (const id of p.ids) {
      const d = def(id);
      if (!d.match) continue;
      const before = progress[id] ?? 0;
      const after = d.money ? Math.round((before + d.match(c)) * 100) / 100 : before + d.match(c);
      progress[id] = after;
      if (before < d.need && after >= d.need) completed.push(d.text);
    }
    return { ...p, progress };
  };
  return { state: { version: 1, daily: bump(s.daily), weekly: bump(s.weekly) }, completed };
}

function drillsSince(a: AcademyProgress | null, since: Date) {
  if (!a) return 0;
  const t = since.getTime();
  return a.drills.recent.filter((r) => Date.parse(r.at) >= t).length;
}
function periodStart(key: string) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }

/** 0.3.32: finish every challenge of the current day and week (admin panel). The player still claims the XP. */
export function completeAll(s: ChallengeState): ChallengeState {
  const fill = (p: Period): Period => ({ ...p, progress: { ...p.progress, ...Object.fromEntries(p.ids.map((id) => [id, Math.max(p.progress[id] ?? 0, def(id).need)])) } });
  return { version: 1, daily: fill(s.daily), weekly: fill(s.weekly) };
}

export type ChallengeView = { id: string; text: string; have: number; need: number; money: boolean; done: boolean; claimed: boolean; xp: number; period: 'daily' | 'weekly' };
export function view(s: ChallengeState, academy: AcademyProgress | null): ChallengeView[] {
  const row = (p: Period, period: 'daily' | 'weekly') => p.ids.map((id) => {
    const d = def(id);
    const have = Math.max(d.drills ? drillsSince(academy, periodStart(p.key)) : -Infinity, p.progress[id] ?? (d.drills ? -Infinity : 0));
    return { id, text: d.text, have, need: d.need, money: !!d.money, done: have >= d.need, claimed: p.claimed.includes(id), xp: period === 'daily' ? CHALLENGE_RULES.dailyXp : CHALLENGE_RULES.weeklyXp, period };
  });
  return [...row(s.daily, 'daily'), ...row(s.weekly, 'weekly')];
}
export const claimable = (s: ChallengeState, academy: AcademyProgress | null) => view(s, academy).filter((v) => v.done && !v.claimed).length;

/** Claim a finished challenge: adds its Season Track XP once. */
export function claim(s: ChallengeState, p: Profile, id: string, academy: AcademyProgress | null): { state: ChallengeState; profile: Profile } | null {
  const v = view(s, academy).find((x) => x.id === id);
  if (!v || !v.done || v.claimed) return null;
  const key = v.period;
  const state: ChallengeState = { ...s, [key]: { ...s[key], claimed: [...s[key].claimed, id] } };
  const profile: Profile = { ...p, season: { ...p.season, xp: (p.season.xp ?? 0) + v.xp } };
  return { state, profile };
}

/** The picture of each challenge. Shared by the Season page and the Play bar. */
const MARK: Record<string, EmblemId> = { d_profit: 'gains', d_tophalf: 'trophy', d_emerald: 'gem', d_blitz: 'bolt', d_diverse: 'candles', d_calm: 'shield', d_drills: 'target', d_personal: 'chart', w_win3: 'trophy', w_bank: 'ingots', w_gold: 'gem', w_clean: 'shield', w_drills: 'target', w_blitz3: 'bolt' };
export const challengeMark = (c: ChallengeView): EmblemId => MARK[c.id] ?? 'swords';

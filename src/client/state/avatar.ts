/**
 * The player's avatar and its unlocks (0.3.34). Progress is read from what the game already records on this device;
 * items stay unlocked once earned, even after a season reset. The server keeps the same list for signed-in players.
 */
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar } from '../../core/avatar/avatar';
import type { Metrics, Unlock } from '../../core/avatar/unlocks';
import { AVATAR_ITEMS, AVATAR_UNLOCKS, onlyOwned, serverOnly, unlockedBy } from '../../core/cosmetics/avatar-items';
import { finishesFor } from '../../core/cosmetics/finish-items';
import { RANK_TIERS } from '../../core/scoring/ranks';
import { load, save } from '../storage';
import { loadAcademy } from './academy';
import { loadBossRecords } from './bosses';
import { owns } from './cosmetics';
import { levelOf, seasonBank, seasonLevel, type Profile } from './profile';
import { EMPTY_STATS } from './progression';

export function metricsOf(p: Profile): Metrics {
  const st = { ...EMPTY_STATS, ...(p.stats ?? {}) }, tiers = p.lifetime.tierCounts, a = loadAcademy(), b = loadBossRecords();
  const beaten = Object.keys(b).filter((id) => b[id].wins > 0);
  return {
    matches: p.lifetime.matches, wins: p.lifetime.wins, trades: p.lifetime.trades, profitable: p.lifetime.profitableTrades,
    gold: tiers.gold ?? 0, amethyst: tiers.amethyst ?? 0, emerald: tiers.emerald ?? 0,
    streak: st.bestStreak, comebacks: st.comebacks, blitzWins: st.blitzWins, duelWins: st.formatWins.duel ?? 0, teamWins: st.teamWins, historical: st.historicalMatches, longWins: st.longWins, quickWins: st.quickWins,
    bank: seasonBank(p), level: seasonLevel(p), playerLevel: levelOf(p).level, rank: RANK_TIERS.indexOf(p.highestRank.tier), achievements: Object.keys(p.achievements).length,
    lessons: Object.keys(a.lessons).length, drills: a.drills.played, bosses: beaten.length,
    inGreen: +!!p.achievements.first_profit, keeper: +!!p.achievements.capital_keeper, safetyNet: +!!p.achievements.protected, golden: +!!p.achievements.gold_trade,
    ...Object.fromEntries(beaten.map((id) => [id, 1])),
  };
}

/** Add newly completed unlocks to the profile. `fresh` lists the new item keys; the same profile comes back when there are none. */
export function collectUnlocks(p: Profile): { profile: Profile; fresh: string[] } {
  const had = new Set(p.earnedItems ?? []);
  const fresh = [...unlockedBy(metricsOf(p)), ...finishesFor(p.achievements)].filter((k) => !had.has(k) && !serverOnly(k));
  return fresh.length ? { profile: { ...p, earnedItems: [...had, ...fresh] }, fresh } : { profile: p, fresh };
}

/** Progress towards an unlock, or null when this device cannot count it (online tasks). */
export function progressOf(u: Unlock, m: Metrics): { have: number; need: number } | null {
  if (!u || m[u[0]] === undefined) return u && ['bear', 'bull', 'whale', 'phantom', 'mirage', 'hydra', 'swan', 'kevin'].includes(u[0]) ? { have: 0, need: 1 } : null;
  return { have: Math.max(0, Math.min(u[1], Math.floor(m[u[0]]!))), need: u[1] };
}

/** What the player wears right now: their saved look without anything they do not own. */
export const myAvatar = (p: Profile): string => encodeAvatar(onlyOwned(decodeAvatar(p.avatar) ?? DEFAULT_AVATAR, (k) => owns(p, k)));
/** Locked avatar items grouped by task, closest first. Tasks only the server can count come last. */
export function nextGoals(p: Profile) {
  const m = metricsOf(p), groups = new Map<string, { u: NonNullable<Unlock>; keys: string[] }>();
  for (const it of AVATAR_ITEMS) {
    const u = AVATAR_UNLOCKS.get(it.key);
    if (!u || owns(p, it.key)) continue;
    const g = groups.get(u.join(':')) ?? { u, keys: [] };
    g.keys.push(it.key);
    groups.set(u.join(':'), g);
  }
  return [...groups.values()].map((g) => { const at = progressOf(g.u, m); return { ...g, at, share: at ? at.have / at.need : -1 }; }).sort((a, b) => b.share - a.share || a.u[1] - b.u[1]);
}
export const ownedCount = (p: Profile) => AVATAR_ITEMS.filter((i) => owns(p, i.key)).length;

/** Saved looks on this device. */
export const LOOK_SLOTS = 8;
const LOOKS_KEY = 'null.avatar.looks.v1';
export const loadLooks = (): Array<string | null> => { const l = load<{ looks: unknown[] }>(LOOKS_KEY, { looks: [] }).looks; return Array.from({ length: LOOK_SLOTS }, (_, i) => (decodeAvatar(l[i]) ? (l[i] as string) : null)); };
export const saveLooks = (looks: Array<string | null>) => save(LOOKS_KEY, { looks });

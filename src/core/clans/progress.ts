/**
 * Clan progress (0.3.35). The profile keeps only the latest 25 matches, so clan XP used to fall once older matches dropped
 * off the end. Totals are now banked on the clan itself: each finished ranked match is added once, in time order.
 */
export const CLAN_XP = { match: 100, win: 100, perLp: 5, perLevel: 1000 } as const;

export type ClanMatch = { at: string; victory: boolean; lp: number; profit?: number };
export type ClanTotals = { xp: number; matches: number; wins: number; profit: number; /** Time of the newest match already counted. */ through: string };

export const matchXp = (h: ClanMatch) => CLAN_XP.match + (h.victory ? CLAN_XP.win : 0) + Math.max(0, h.lp) * CLAN_XP.perLp;

/** Adds every match newer than the last one counted. Returns the same object when there is nothing new. */
export function bankMatches(totals: ClanTotals | undefined, since: string, history: ClanMatch[]): ClanTotals {
  const base = totals ?? { xp: 0, matches: 0, wins: 0, profit: 0, through: '' };
  const fresh = history.filter((h) => h.at >= since && h.at > base.through);
  if (!fresh.length) return base;
  return fresh.reduce((t, h) => ({
    xp: t.xp + matchXp(h), matches: t.matches + 1, wins: t.wins + (h.victory ? 1 : 0),
    profit: Math.round((t.profit + (h.profit ?? 0)) * 100) / 100, through: h.at > t.through ? h.at : t.through,
  }), base);
}

export function clanLevel(xp: number) {
  return { level: Math.floor(xp / CLAN_XP.perLevel) + 1, into: xp % CLAN_XP.perLevel, need: CLAN_XP.perLevel };
}

/** Clan career medals: three tiers for each total. For show only; they give nothing in a match. */
export const MEDAL_TIERS = ['Bronze', 'Silver', 'Gold'] as const;
export const CLAN_MEDALS = [
  { id: 'matches', name: 'Regulars', unit: 'ranked matches played', steps: [10, 50, 200] },
  { id: 'wins', name: 'Winners', unit: 'matches won', steps: [5, 25, 100] },
  { id: 'profit', name: 'Rainmakers', unit: 'earned for the clan', steps: [1_000, 10_000, 50_000] },
] as const;

export function medalFor(value: number, steps: readonly number[]) {
  const earned = steps.filter((s) => value >= s).length;
  const next = steps[earned] ?? null;
  return { earned, next, progress: next === null ? 1 : Math.max(0, Math.min(1, value / next)) };
}

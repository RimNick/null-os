import type { MatchResult } from '../../core/match/match';

/**
 * The final tally (0.3.38), as numbers: who starts where, what their winning trades added, what their losing trades
 * took away, and in which order the totals are settled. Every figure comes from the settled result; the picture on
 * screen only moves between them. No DOM here, so it can be tested.
 */
export type TallyLine = { id: string; name: string; me: boolean; start: number; /** Added by winning trades and bounties. */ won: number; /** Taken by losing trades. */ lost: number; final: number };
/** One place in the standings: a player, or a whole team. */
export type TallyGroup = { key: string; place: number; name: string | null; me: boolean; lines: TallyLine[]; start: number; final: number };
export type Tally = { groups: TallyGroup[]; /** Money at the foot and the top of the picture. */ low: number; high: number; /** Groups in the order they settle: last place first. */ order: string[] };

export function tallyOf(r: MatchResult): Tally {
  const line = (c: MatchResult['competitors'][number]): TallyLine => {
    const start = c.metrics.startingCapital, final = c.metrics.finalEquity;
    // What the winners added; the rest of the way to the final total is what was lost, so the sums always meet.
    const won = Math.max(0, c.metrics.grossProfit + (c.bounty ?? 0), final - start);
    return { id: c.id, name: c.name, me: c.isPlayer, start, won, lost: Math.max(0, start + won - final), final };
  };
  const sum = (ls: TallyLine[], k: 'start' | 'final') => ls.reduce((a, l) => a + l[k], 0);
  const people = [...r.competitors].sort((a, b) => a.placement - b.placement);
  const groups: TallyGroup[] = r.player.teamPlacement
    ? r.teams.map((t) => { const lines = people.filter((c) => c.teamId === t.teamId).map(line); return { key: `t${t.teamId}`, place: t.placement, name: t.name, me: t.teamId === r.player.teamId, lines, start: sum(lines, 'start'), final: sum(lines, 'final') }; })
    : people.map((c) => { const l = line(c); return { key: c.id, place: c.placement, name: null, me: l.me, lines: [l], start: l.start, final: l.final }; });
  const all = groups.flatMap((g) => g.lines);
  const high = Math.max(...all.map((l) => l.start + l.won)), least = Math.min(...all.map((l) => Math.min(l.start, l.final)));
  const span = Math.max(high - least, all[0].start * 0.004);
  // On screen the seats keep their order, so nothing gives the result away before it settles.
  const seat = new Map(r.competitors.map((c, i) => [c.id, i]));
  const shown = [...groups].sort((a, b) => Math.min(...a.lines.map((l) => seat.get(l.id)!)) - Math.min(...b.lines.map((l) => seat.get(l.id)!)));
  return { groups: shown, low: least - span * 0.28, high, order: [...groups].sort((a, b) => b.place - a.place).map((g) => g.key) };
}

/** Seconds of the show. */
export const ENTER = 0.5, ADD = 2.2, HOLD = 0.55, DROP = 0.42;
export type Beat = { key: string; at: number };
/** When each place settles: quick at the bottom, slower towards the top. */
export function beats(order: string[]): { settle: Beat[]; end: number } {
  let t = ENTER + ADD + HOLD;
  const n = order.length;
  const settle = order.map((key, i) => { const left = n - i; t += i === 0 ? 0 : left === 1 ? 1.15 : left === 2 ? 0.95 : left === 3 ? 0.7 : Math.max(0.36, 0.55 - n * 0.02); return { key, at: t }; });
  return { settle, end: t + DROP + 1.9 };
}
const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - (1 - k) ** 3;
/** Money shown for one player at second `t`; `i` staggers the start a little, `at` is when their place settles. */
export function moneyAt(l: TallyLine, t: number, i: number, at: number): number {
  const up = ease(clamp((t - ENTER - Math.min(i, 9) * 0.05) / (ADD - 0.45))), down = ease(clamp((t - at) / DROP));
  return down >= 1 ? l.final : l.start + l.won * up - l.lost * down;
}

import { lastOf } from '../../core/match/standing';
import type { MatchView } from '../net/view';
import { hasLeft } from './leave';

/**
 * The live order of a match: everyone still playing by money, then players who left, then the knocked out by the place
 * they already have (0.3.41 Last Trader Standing).
 */
export function boardOrder(match: MatchView): MatchView['competitors'] {
  const out = new Map(match.outs.map((o) => [o.id, o.place]));
  const money = new Map(match.competitors.map((c) => [c.id, c.account.equity() / c.account.startingCapital]));
  return [...match.competitors].sort((a, b) => (out.get(a.id) ?? 0) - (out.get(b.id) ?? 0) || Number(hasLeft(a)) - Number(hasLeft(b)) || money.get(b.id)! - money.get(a.id)! || a.id.localeCompare(b.id));
}

/** Who would be knocked out if the clock ran out now, and how far everyone else is from that. */
export function onTheLine(match: MatchView): { id: string; name: string; idle: boolean; /** What the last player needs to pass the next one. */ gap: number; alive: number } | null {
  if (!match.config.knockout) return null;
  const idle = new Set(match.sittingOut);
  const alive = match.competitors.filter((c) => !match.isOut(c.id) && !hasLeft(c)).map((c) => ({ id: c.id, name: c.name, equity: c.account.equity(), idle: idle.has(c.id) }));
  if (alive.length < 2) return null;
  const last = lastOf(alive);
  const next = Math.min(...alive.filter((x) => x !== last).map((x) => x.equity));
  return { id: last.id, name: last.name, idle: last.idle, gap: Math.max(0, next - last.equity), alive: alive.length };
}

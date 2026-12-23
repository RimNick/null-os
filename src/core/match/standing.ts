import type { MatchConfig } from '../config';

/**
 * Last Trader Standing (0.3.41): last place is knocked out on a fixed clock until one trader is left. The clock comes from
 * `MatchConfig.knockout`, so the server, a local match and the client's countdown all read the same rule.
 */
export type Out = { id: string; /** Final place, fixed the moment they are out. */ place: number; tick: number };

export const ticksOf = (c: MatchConfig, seconds: number) => Math.max(1, Math.round((seconds * c.acceleration) / c.market.tickSeconds));

/** Whether this session tick (1 = first live tick) knocks out last place. */
export function knocksOutAt(c: MatchConfig, sessionTick: number): boolean {
  const k = c.knockout;
  if (!k) return false;
  const first = ticksOf(c, k.firstSeconds), every = ticksOf(c, k.everySeconds);
  return sessionTick >= first && (sessionTick - first) % every === 0;
}

/** Real milliseconds until the next knockout, or null when this match has none left. */
export function nextKnockoutMs(c: MatchConfig, liveElapsedMs: number, alive: number): number | null {
  const k = c.knockout;
  if (!k || alive < 2) return null;
  const first = k.firstSeconds * 1000, every = k.everySeconds * 1000;
  const at = liveElapsedMs < first ? first : first + (Math.floor((liveElapsedMs - first) / every) + 1) * every;
  return at > c.matchSeconds * 1000 + 1 ? null : at - liveElapsedMs;
}

type Runner = { id: string; equity: number; idle: boolean };
/** Who goes: anyone who sat the round out, otherwise whoever has the least money. */
export function lastOf<T extends Runner>(alive: T[]): T {
  return alive.reduce((a, b) => (b.idle !== a.idle ? (b.idle ? b : a) : b.equity < a.equity || (b.equity === a.equity && b.id > a.id) ? b : a));
}

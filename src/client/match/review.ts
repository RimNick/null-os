import type { MatchResult } from '../../core/match/match';
import type { MatchView } from '../net/view';

/** One competitor's line in "The race" chart (return since the start, downsampled). */
export type RaceLine = { id: string; name: string; isPlayer: boolean; isBot?: boolean; avatar?: string | null; placement: number; returns: number[]; /** Settled net return (what the standings show). */ final: number };
export type Mover = { symbol: string; name: string; change: number; traded: boolean };

/**
 * Post-match review data that the results screen draws: when each equity sample happened, the field's
 * return lines, and the session's biggest market moves. Built after settlement from data every player
 * could already see by the end of the match (no hidden information).
 */
export type ReviewData = {
  sessionOpen: number;
  /** Simulated milliseconds between equity-curve samples (one sample per market tick). */
  sampleMs: number;
  race: RaceLine[];
  topGainer: Mover | null;
  topLoser: Mover | null;
  peak: { equity: number; index: number };
  trough: { equity: number; index: number };
};

const MAX_POINTS = 240;

function downsample(values: number[], n = MAX_POINTS) {
  if (values.length <= n) return values.slice();
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(values[Math.round((i / (n - 1)) * (values.length - 1))]);
  return out;
}

export function buildReview(match: MatchView, result: MatchResult): ReviewData {
  const m = match.market;
  const placement = new Map(result.competitors.map((c) => [c.id, c.placement]));
  const finals = new Map(result.competitors.map((c) => [c.id, c.metrics.netReturn]));
  const race = match.competitors
    .map((c) => ({ id: c.id, name: c.name, isPlayer: c.isPlayer, isBot: c.isBot, avatar: c.avatar, placement: placement.get(c.id) ?? 99, returns: downsample(c.equityCurve.map((e) => e / c.account.startingCapital - 1)), final: finals.get(c.id) ?? 0 }))
    .sort((a, b) => a.placement - b.placement);
  // Keep the chart readable: the top three plus the player.
  const shown = race.filter((r, i) => i < 3 || r.isPlayer);

  const traded = new Set(result.player.trades.map((t) => t.symbol));
  for (const f of match.player.account.fills) traded.add(f.symbol);
  let topGainer: Mover | null = null;
  let topLoser: Mover | null = null;
  for (const a of m.assets) {
    const ch = m.stats(a.symbol).changeSession;
    if (!Number.isFinite(ch)) continue;
    if (!topGainer || ch > topGainer.change) topGainer = { symbol: a.symbol, name: a.name, change: ch, traded: traded.has(a.symbol) };
    if (!topLoser || ch < topLoser.change) topLoser = { symbol: a.symbol, name: a.name, change: ch, traded: traded.has(a.symbol) };
  }
  if (topGainer && topGainer.change <= 0) topGainer = null;
  if (topLoser && topLoser.change >= 0) topLoser = null;

  const curve = result.playerEquityCurve;
  let peak = { equity: curve[0] ?? 0, index: 0 };
  let trough = { equity: curve[0] ?? 0, index: 0 };
  curve.forEach((e, i) => {
    if (e > peak.equity) peak = { equity: e, index: i };
    if (e < trough.equity) trough = { equity: e, index: i };
  });

  return { sessionOpen: m.sessionOpenTime, sampleMs: m.config.tickSeconds * 1000, race: shown, topGainer, topLoser, peak, trough };
}

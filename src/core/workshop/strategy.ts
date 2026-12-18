import type { MarketSession } from '../market/marketSession';
import { SimulatedMarketSession } from '../market/session';
import { buildUniverse } from '../market/assets';
import { PaperAccount } from '../trading/account';
import type { CompletedTrade } from '../trading/types';
import { computeMetrics, type PerformanceMetrics } from '../scoring/metrics';
import type { MatchConfig } from '../config';

/**
 * WORKSHOP: no-code strategies and backtests (first version, 0.3.4).
 * A strategy is a small set of plain rules. It is only ever run in backtests on simulated sessions:
 * it never trades in a ranked match (equal tools for everyone; AGENTS.md rule 6).
 */
export type EntryRule =
  | { kind: 'momentum'; minutes: number; pct: number } // price rose at least pct% over the last N minutes
  | { kind: 'dip'; minutes: number; pct: number } // price fell at least pct% over the last N minutes
  | { kind: 'breakout'; minutes: number } // price makes a new N-minute high
  | { kind: 'trend'; fast: number; slow: number }; // fast average crosses above the slow average (minutes)

export type StrategySpec = {
  id: string;
  name: string;
  /** Which coins it may trade: the biggest N by market tier, or a fixed list. */
  universe: { kind: 'top'; count: number } | { kind: 'list'; symbols: string[] };
  entry: EntryRule;
  /** Share of current equity per new position, 0..1. */
  size: number;
  maxPositions: number;
  stopPct: number | null;
  takeProfitPct: number | null;
  /** Sell after this many minutes regardless (null = hold until an exit or the end). */
  maxHoldMinutes: number | null;
  /** Minutes to wait between checks (smaller = more trades). */
  checkEveryMinutes: number;
};

export const STRATEGY_TEMPLATES: Array<{ label: string; blurb: string; spec: Omit<StrategySpec, 'id'> }> = [
  { label: 'Ride the momentum', blurb: 'Buy coins that are already rising fast, with a stop-loss and a target.', spec: { name: 'Momentum rider', universe: { kind: 'top', count: 12 }, entry: { kind: 'momentum', minutes: 10, pct: 1.2 }, size: 0.25, maxPositions: 3, stopPct: 2.5, takeProfitPct: 4, maxHoldMinutes: 30, checkEveryMinutes: 2 } },
  { label: 'Buy the dip', blurb: 'Buy coins after a sharp drop and sell into the bounce.', spec: { name: 'Dip buyer', universe: { kind: 'top', count: 8 }, entry: { kind: 'dip', minutes: 15, pct: 2 }, size: 0.3, maxPositions: 2, stopPct: 3, takeProfitPct: 2.5, maxHoldMinutes: 45, checkEveryMinutes: 3 } },
  { label: 'Breakout', blurb: 'Buy when a coin breaks above its recent high.', spec: { name: 'Breakout hunter', universe: { kind: 'top', count: 15 }, entry: { kind: 'breakout', minutes: 30 }, size: 0.2, maxPositions: 4, stopPct: 2, takeProfitPct: 5, maxHoldMinutes: 40, checkEveryMinutes: 2 } },
  { label: 'Follow the trend', blurb: 'Buy when the short-term average crosses above the long-term average.', spec: { name: 'Trend follower', universe: { kind: 'top', count: 6 }, entry: { kind: 'trend', fast: 10, slow: 40 }, size: 0.3, maxPositions: 2, stopPct: 3, takeProfitPct: null, maxHoldMinutes: 60, checkEveryMinutes: 5 } },
];

/** Plain-language description of a strategy's rules. */
export function describeStrategy(s: StrategySpec): string[] {
  const e = s.entry;
  const coins = s.universe.kind === 'top' ? `one of the ${s.universe.count} biggest coins` : s.universe.symbols.join(', ');
  const when = e.kind === 'momentum' ? `has risen at least ${e.pct}% in the last ${e.minutes} minutes`
    : e.kind === 'dip' ? `has fallen at least ${e.pct}% in the last ${e.minutes} minutes`
    : e.kind === 'breakout' ? `reaches a new ${e.minutes}-minute high`
    : `its ${e.fast}-minute average crosses above its ${e.slow}-minute average`;
  const out = [`Buy ${coins} when it ${when}.`, `Put ${Math.round(s.size * 100)}% of my money in each trade, at most ${s.maxPositions} coins at once.`];
  const exits: string[] = [];
  if (s.stopPct !== null) exits.push(`it falls ${s.stopPct}% (stop-loss)`);
  if (s.takeProfitPct !== null) exits.push(`it rises ${s.takeProfitPct}% (take profit)`);
  if (s.maxHoldMinutes !== null) exits.push(`I've held it ${s.maxHoldMinutes} minutes`);
  out.push(exits.length ? `Sell when ${exits.join(', or when ')}.` : 'Hold until the session ends.');
  return out;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** Does the entry rule fire for this symbol right now? Uses revealed prices only. */
export function entrySignal(m: MarketSession, symbol: string, e: EntryRule, ticksPerMin: number): boolean {
  const need = e.kind === 'trend' ? e.slow : e.minutes;
  const p = m.recentPrices(symbol, Math.max(2, Math.round(need * ticksPerMin) + 2));
  if (p.length < 3) return false;
  const last = p[p.length - 1];
  if (e.kind === 'momentum') return last / p[0] - 1 >= e.pct / 100;
  if (e.kind === 'dip') return last / p[0] - 1 <= -e.pct / 100;
  if (e.kind === 'breakout') return last > Math.max(...p.slice(0, -1));
  const fastN = Math.max(2, Math.round(e.fast * ticksPerMin));
  const slowNow = avg(p.slice(-p.length + 1)), slowPrev = avg(p.slice(0, -1));
  const fastNow = avg(p.slice(-fastN)), fastPrev = avg(p.slice(-fastN - 1, -1));
  return fastPrev <= slowPrev && fastNow > slowNow;
}

export type BacktestRun = { seed: string; equityCurve: number[]; trades: CompletedTrade[]; metrics: PerformanceMetrics; buyHoldReturn: number; buyHoldSymbol: string };
export type BacktestResult = { runs: BacktestRun[]; avgReturn: number; avgBuyHold: number; winRate: number | null; totalTrades: number; worstDrawdown: number };

/** Run a strategy over one simulated session (deterministic for a given seed). */
export function backtestOnce(spec: StrategySpec, seed: string, cfg: MatchConfig, market?: MarketSession): BacktestRun {
  const m = market ?? new SimulatedMarketSession(seed, buildUniverse(), cfg.market, cfg.execution);
  const acct = new PaperAccount('workshop', cfg.startingCapital, m, cfg.execution);
  const ticksPerMin = 60 / m.config.tickSeconds;
  const symbols = spec.universe.kind === 'top'
    ? [...m.assets].sort((a, b) => a.tier - b.tier || m.stats(b.symbol).marketCap - m.stats(a.symbol).marketCap).slice(0, spec.universe.count).map((a) => a.symbol)
    : spec.universe.symbols.filter((s) => m.hasAsset(s));
  const benchmark = m.hasAsset('BTC') ? 'BTC' : symbols[0] ?? m.assets[0].symbol;
  const bench0 = m.quote(benchmark).mid;
  const opened = new Map<string, number>();
  const curve: number[] = [acct.equity()];
  let seq = 0;
  const id = () => `ws-${++seq}`;
  const every = Math.max(1, Math.round(spec.checkEveryMinutes * ticksPerMin));
  while (!m.isFinished) {
    m.advance();
    acct.processTick();
    for (const s of [...opened.keys()]) if (!acct.position(s)) opened.delete(s);
    // Time exit.
    if (spec.maxHoldMinutes !== null) {
      for (const [s, t] of opened) {
        if (m.sessionTick - t >= spec.maxHoldMinutes * ticksPerMin) {
          for (const o of acct.openOrders()) if (o.symbol === s) acct.cancel(o.id);
          const p = acct.position(s);
          if (p) acct.submit({ clientOrderId: id(), symbol: s, side: 'sell', type: 'market', quantity: p.quantity });
          opened.delete(s);
        }
      }
    }
    if (m.sessionTick % every === 0 && opened.size < spec.maxPositions) {
      for (const s of symbols) {
        if (opened.size >= spec.maxPositions) break;
        if (acct.position(s) || !entrySignal(m, s, spec.entry, ticksPerMin)) continue;
        const q = m.quote(s);
        const budget = Math.min(acct.cash * 0.98, acct.equity() * spec.size);
        const qty = Math.min(budget / (q.ask * 1.01), acct.maxBuyQuantity(s));
        if (qty * q.ask < 20) continue;
        const r = acct.submit({ clientOrderId: id(), symbol: s, side: 'buy', type: 'market', quantity: qty });
        if (!r.ok) continue;
        const held = acct.position(s)?.quantity ?? 0;
        if (held <= 0) continue;
        opened.set(s, m.sessionTick);
        const bid = m.quote(s).bid;
        if (spec.stopPct !== null) acct.submit({ clientOrderId: id(), symbol: s, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: bid * (1 - spec.stopPct / 100) });
        if (spec.takeProfitPct !== null) acct.submit({ clientOrderId: id(), symbol: s, side: 'sell', type: 'take_profit', quantity: held, triggerPrice: bid * (1 + spec.takeProfitPct / 100) });
      }
    }
    curve.push(acct.equity());
  }
  acct.settle();
  const exposure = curve.map(() => 0);
  const metrics = computeMetrics({ startingCapital: cfg.startingCapital, equityCurve: curve, exposureCurve: exposure, trades: acct.trades, feesPaid: acct.feesPaid, slippagePaid: acct.slippagePaid, finalEquity: acct.equity() });
  return { seed, equityCurve: curve, trades: [...acct.trades], metrics, buyHoldReturn: m.quote(benchmark).mid / bench0 - 1, buyHoldSymbol: benchmark };
}

/** Backtest over several different simulated sessions so one lucky session does not decide the verdict. */
export function backtest(spec: StrategySpec, cfg: MatchConfig, seeds: string[]): BacktestResult {
  const runs = seeds.map((s) => backtestOnce(spec, s, cfg));
  const trades = runs.flatMap((r) => r.trades);
  return {
    runs,
    avgReturn: avg(runs.map((r) => r.metrics.netReturn)),
    avgBuyHold: avg(runs.map((r) => r.buyHoldReturn)),
    winRate: trades.length ? trades.filter((t) => t.netPnl > 0).length / trades.length : null,
    totalTrades: trades.length,
    worstDrawdown: Math.max(0, ...runs.map((r) => r.metrics.maxDrawdown)),
  };
}

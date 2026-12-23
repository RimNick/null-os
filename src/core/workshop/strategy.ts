import type { MarketSession } from '../market/marketSession';
import { SimulatedMarketSession } from '../market/session';
import { buildUniverse } from '../market/assets';
import { PaperAccount } from '../trading/account';
import type { CompletedTrade } from '../trading/types';
import { computeMetrics, type PerformanceMetrics } from '../scoring/metrics';
import type { MatchConfig } from '../config';
import { twistById, twistScript, type TwistId } from '../match/twists';

/**
 * WORKSHOP: no-code strategies and backtests (first version, 0.3.4).
 * A strategy ("bot" in the interface) is a small set of plain rules. It runs in backtests on simulated sessions and,
 * through the Autopilot, in Casual modes. It never trades in a ranked match (equal tools for everyone; AGENTS.md rule 6).
 */
export type EntryRule =
  | { kind: 'momentum'; minutes: number; pct: number } // price rose at least pct% over the last N minutes
  | { kind: 'dip'; minutes: number; pct: number } // price fell at least pct% over the last N minutes
  | { kind: 'breakout'; minutes: number } // price makes a new N-minute high
  | { kind: 'trend'; fast: number; slow: number } // fast average crosses above the slow average (minutes)
  /** 0.3.49: climbing step after step by at least pct% over N minutes, with the latest volume at least `volume` times normal. */
  | { kind: 'rocket'; minutes: number; pct: number; volume: number };

export type StrategySpec = {
  id: string;
  name: string;
  /** Which coins it may trade: the biggest N by market tier, the small coins (tiers 3 to 5), or a fixed list. */
  universe: { kind: 'top'; count: number } | { kind: 'small' } | { kind: 'list'; symbols: string[] };
  entry: EntryRule;
  /** Share of current equity per new position, 0..1. */
  size: number;
  maxPositions: number;
  stopPct: number | null;
  takeProfitPct: number | null;
  /** 0.3.49: sell once the price falls this far below its best since buying. Missing (older strategies) = off. */
  trailPct?: number | null;
  /** Sell after this many minutes regardless (null = hold until an exit or the end). */
  maxHoldMinutes: number | null;
  /** Minutes to wait between checks (smaller = more trades). */
  checkEveryMinutes: number;
};

/**
 * 0.3.49 GREED: one choice that sets how much a bot bets, how many coins it holds and when it sells. It only writes the
 * ordinary rule fields, so a bot made with the simple choices and one tuned by hand are the same thing.
 * All numbers are balancing proposals (AGENTS.md rule 9).
 */
export type Greed = 1 | 2 | 3 | 4 | 5;
export const GREED_NAMES: Record<Greed, string> = { 1: 'Careful', 2: 'Steady', 3: 'Bold', 4: 'Greedy', 5: 'All in' };
export type GreedRules = Required<Pick<StrategySpec, 'size' | 'maxPositions' | 'stopPct' | 'takeProfitPct' | 'trailPct' | 'maxHoldMinutes'>>;
const greedRules = (size: number, maxPositions: number, stopPct: number, takeProfitPct: number, trailPct: number | null, maxHoldMinutes: number): GreedRules => ({ size, maxPositions, stopPct, takeProfitPct, trailPct, maxHoldMinutes });
const GREED: Record<Greed, GreedRules> = {
  1: greedRules(0.1, 4, 2, 3, null, 30),
  2: greedRules(0.2, 4, 2.5, 5, null, 40),
  3: greedRules(0.3, 3, 3.5, 8, null, 50),
  4: greedRules(0.5, 2, 5, 15, 5, 60),
  5: greedRules(1, 1, 8, 30, 8, 90),
};
/** Rockets swing far harder than ordinary moves, so every exit is wider. */
const GREED_ROCKET: Record<Greed, GreedRules> = {
  1: greedRules(0.1, 4, 15, 50, 15, 10),
  2: greedRules(0.2, 4, 18, 80, 18, 12),
  3: greedRules(0.3, 3, 20, 120, 20, 15),
  4: greedRules(0.5, 2, 22, 200, 22, 20),
  5: greedRules(1, 1, 25, 300, 25, 25),
};
export const rulesForGreed = (kind: EntryRule['kind'], g: Greed): GreedRules => (kind === 'rocket' ? GREED_ROCKET : GREED)[g];

/** The greed level a bot's rules match exactly, or null when they were changed by hand. */
export function greedOf(s: StrategySpec): Greed | null {
  for (const g of [1, 2, 3, 4, 5] as Greed[]) {
    const r = rulesForGreed(s.entry.kind, g);
    if ((Object.keys(r) as Array<keyof GreedRules>).every((k) => (s[k] ?? null) === r[k])) return g;
  }
  return null;
}

export function defaultEntry(kind: EntryRule['kind']): EntryRule {
  switch (kind) {
    case 'momentum': return { kind, minutes: 10, pct: 1.2 };
    case 'dip': return { kind, minutes: 15, pct: 2 };
    case 'breakout': return { kind, minutes: 30 };
    case 'trend': return { kind, fast: 10, slow: 40 };
    case 'rocket': return { kind, minutes: 2, pct: 7, volume: 9 };
  }
}
const CHECK_EVERY: Record<EntryRule['kind'], number> = { momentum: 2, dip: 3, breakout: 2, trend: 5, rocket: 0.5 };

/** The rules to write when a bot is pointed at a different kind of move. Keeps its greed (Bold if it was set by hand). */
export function withStyle(s: Omit<StrategySpec, 'id'>, kind: EntryRule['kind']): Pick<StrategySpec, 'entry' | 'checkEveryMinutes'> & GreedRules {
  return { entry: defaultEntry(kind), checkEveryMinutes: CHECK_EVERY[kind], ...rulesForGreed(kind, greedOf({ ...s, id: '' }) ?? 3) };
}

/** A complete bot from the three simple choices. */
export function makeBot(name: string, kind: EntryRule['kind'], universe: StrategySpec['universe'], greed: Greed): Omit<StrategySpec, 'id'> {
  return { name, universe, entry: defaultEntry(kind), checkEveryMinutes: CHECK_EVERY[kind], ...rulesForGreed(kind, greed) };
}

/** Starting points: one per kind of move, Bold until the player says otherwise. */
export const STRATEGY_TEMPLATES: Array<{ label: string; blurb: string; spec: Omit<StrategySpec, 'id'> }> = [
  { label: 'Rising coins', blurb: 'Buys coins that are already going up.', spec: makeBot('Momentum rider', 'momentum', { kind: 'top', count: 15 }, 3) },
  { label: 'Dips', blurb: 'Buys a sharp drop and hopes for a bounce.', spec: makeBot('Dip buyer', 'dip', { kind: 'top', count: 8 }, 3) },
  { label: 'New highs', blurb: 'Buys when a coin beats its recent best price.', spec: makeBot('Breakout hunter', 'breakout', { kind: 'top', count: 15 }, 3) },
  { label: 'Slow trends', blurb: 'Buys when a slow climb begins and stays patient.', spec: makeBot('Trend follower', 'trend', { kind: 'top', count: 8 }, 3) },
  { label: 'Rockets', blurb: 'Buys small coins that suddenly take off.', spec: makeBot('Rocket hunter', 'rocket', { kind: 'small' }, 3) },
];
/** Everything on one small coin that is taking off, holding on for +300%. */
export const ALL_IN_ROCKET: Omit<StrategySpec, 'id'> = makeBot('All-in rocket', 'rocket', { kind: 'small' }, 5);

/** Plain-language description of a strategy's rules. */
export function describeStrategy(s: StrategySpec): string[] {
  const e = s.entry;
  const coins = s.universe.kind === 'top' ? `one of the ${s.universe.count} biggest coins` : s.universe.kind === 'small' ? 'a small coin' : s.universe.symbols.join(', ');
  const when = e.kind === 'momentum' ? `has risen at least ${e.pct}% in the last ${e.minutes} minutes`
    : e.kind === 'dip' ? `has fallen at least ${e.pct}% in the last ${e.minutes} minutes`
    : e.kind === 'breakout' ? `reaches a new ${e.minutes}-minute high`
    : e.kind === 'rocket' ? `climbs at least ${e.pct}% in ${e.minutes} minutes, step after step, on ${e.volume} times its normal volume`
    : `its ${e.fast}-minute average crosses above its ${e.slow}-minute average`;
  const out = [`Buy ${coins} when it ${when}.`, s.size >= 1 ? 'Put all my money into that one coin.' : `Put ${Math.round(s.size * 100)}% of my money in each trade, at most ${s.maxPositions} ${s.maxPositions === 1 ? 'coin' : 'coins'} at once.`];
  const exits: string[] = [];
  if (s.stopPct !== null) exits.push(`it falls ${s.stopPct}% (stop-loss)`);
  if (s.takeProfitPct !== null) exits.push(`it rises ${s.takeProfitPct}% (take profit)`);
  if (s.trailPct) exits.push(`it drops ${s.trailPct}% from its best price`);
  if (s.maxHoldMinutes !== null) exits.push(`I've held it ${s.maxHoldMinutes} minutes`);
  out.push(exits.length ? `Sell when ${exits.join(', or when ')}.` : 'Hold until the session ends.');
  return out;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/**
 * Does the entry rule fire for this symbol right now? Uses revealed prices only. `since` is how many ticks ago the bot
 * last looked: an average that crossed at any moment since then counts (0.3.49; before, only a cross on the exact tick
 * of a check did, so trend bots hardly ever traded).
 */
export function entrySignal(m: MarketSession, symbol: string, e: EntryRule, ticksPerMin: number, since = 1): boolean {
  const need = e.kind === 'trend' ? e.slow : e.minutes;
  const p = m.recentPrices(symbol, Math.max(2, Math.round(need * ticksPerMin) + 1 + (e.kind === 'trend' ? since : 1)));
  if (p.length < 3) return false;
  const last = p[p.length - 1];
  if (e.kind === 'rocket') return isRocket(m, symbol, e, ticksPerMin);
  if (e.kind === 'momentum') return last / p[0] - 1 >= e.pct / 100;
  if (e.kind === 'dip') return last / p[0] - 1 <= -e.pct / 100;
  if (e.kind === 'breakout') return last > Math.max(...p.slice(0, -1));
  const fastN = Math.max(2, Math.round(e.fast * ticksPerMin));
  const then = p.slice(0, -since), slowN = Math.min(then.length, Math.round(e.slow * ticksPerMin) + 1);
  const slowNow = avg(p.slice(-slowN)), slowPrev = avg(then.slice(-slowN));
  const fastNow = avg(p.slice(-fastN)), fastPrev = avg(then.slice(-fastN));
  return fastPrev <= slowPrev && fastNow > slowNow;
}

/** Average volume a climb needs over its whole length, against normal, before the latest volume is even looked at. */
const ROCKET_AVERAGE_VOLUME = 2.5;
/** The Autopilot's explosion test (edge.ts, "squeeze rider") as a rule: higher at every third of the climb, near its high, volume still building. */
function isRocket(m: MarketSession, symbol: string, e: Extract<EntryRule, { kind: 'rocket' }>, ticksPerMin: number): boolean {
  const third = Math.max(2, Math.round((e.minutes * ticksPerMin) / 3)), W = third * 3;
  const p = m.recentPrices(symbol, W + 1);
  if (p.length < W + 1 || p[W] / p[0] - 1 < e.pct / 100) return false;
  if (!(p[third] > p[0] && p[2 * third] > p[third] && p[W] > p[2 * third] && p[W] >= Math.max(...p) * 0.99)) return false;
  const vols = m.candles(symbol, m.config.tickSeconds, Math.max(240, W * 3)).map((c) => c.volume);
  if (vols.length < W + 36) return false;
  const before = vols.slice(0, -W).sort((a, b) => a - b), normal = before[before.length >> 1];
  return normal > 0 && avg(vols.slice(-W)) / normal >= ROCKET_AVERAGE_VOLUME && avg(vols.slice(-Math.min(6, W))) / normal >= e.volume;
}

/** The coins a strategy may trade in this market. */
export function botCoins(m: MarketSession, u: StrategySpec['universe'], cryptoOnly = false): string[] {
  if (u.kind === 'list') return u.symbols.filter((s) => m.hasAsset(s));
  const ranked = m.assets.filter((a) => !(cryptoOnly || u.kind === 'small') || !a.assetClass).sort((a, b) => a.tier - b.tier || m.stats(b.symbol).marketCap - m.stats(a.symbol).marketCap);
  return (u.kind === 'top' ? ranked.slice(0, u.count) : ranked.filter((a) => a.tier >= 3)).map((a) => a.symbol);
}

/** Coins whose buy rule fires now, in the order to buy them. A rocket bot takes the fastest climber first. */
export function coinsToBuy(m: MarketSession, symbols: string[], e: EntryRule, ticksPerMin: number, since = 1): string[] {
  const hits = symbols.filter((s) => entrySignal(m, s, e, ticksPerMin, since));
  if (e.kind !== 'rocket' || hits.length < 2) return hits;
  const rise = (s: string) => { const p = m.recentPrices(s, Math.round(e.minutes * ticksPerMin) + 1); return p[p.length - 1] / p[0]; };
  return hits.map((s) => ({ s, r: rise(s) })).sort((a, b) => b.r - a.r).map((x) => x.s);
}

/** Remembers each coin's best price since it was bought, for the trailing stop. */
export function trailWatcher(trailPct: number | null | undefined) {
  const best = new Map<string, number>();
  const fallen = new Set<string>();
  return {
    /** Call every tick for a coin the bot holds. True once it has fallen trailPct from its best, and until it is forgotten: a thin market can take several sales to leave. */
    fell(symbol: string, bid: number): boolean {
      if (!trailPct) return false;
      const top = Math.max(best.get(symbol) ?? bid, bid);
      best.set(symbol, top);
      if (bid < top * (1 - trailPct / 100)) fallen.add(symbol);
      return fallen.has(symbol);
    },
    forget: (symbol: string) => { best.delete(symbol); fallen.delete(symbol); },
  };
}

/** Practice markets a bot can be tested on: an ordinary match, or one of the Casual scenarios. */
export const TEST_MARKETS: Array<{ id: 'normal' | Extract<TwistId, 'moon_season' | 'meme_mania' | 'crash_course' | 'fake_news'>; label: string }> = [
  { id: 'normal', label: 'Normal match' }, { id: 'moon_season', label: 'Moon Season' }, { id: 'meme_mania', label: 'Meme Mania' }, { id: 'crash_course', label: 'Crash Course' }, { id: 'fake_news', label: 'Fake News' },
];
export type TestMarketId = (typeof TEST_MARKETS)[number]['id'];
/** The match settings and market of one test session. */
export function testSession(id: TestMarketId, seed: string, cfg: MatchConfig): { cfg: MatchConfig; market: MarketSession } {
  const twist = id === 'normal' ? null : twistById(id);
  const c = twist?.config?.(cfg) ?? cfg, universe = buildUniverse();
  return { cfg: c, market: new SimulatedMarketSession(seed, universe, c.market, c.execution, twist ? twistScript(twist, seed, universe, c.matchSeconds) : undefined) };
}

export type BacktestRun = { seed: string; equityCurve: number[]; trades: CompletedTrade[]; metrics: PerformanceMetrics; buyHoldReturn: number; buyHoldSymbol: string };
export type BacktestResult = { runs: BacktestRun[]; avgReturn: number; avgBuyHold: number; winRate: number | null; totalTrades: number; worstDrawdown: number };

/** Run a strategy over one simulated session (deterministic for a given seed). */
export function backtestOnce(spec: StrategySpec, seed: string, cfg: MatchConfig, market?: MarketSession): BacktestRun {
  const m = market ?? new SimulatedMarketSession(seed, buildUniverse(), cfg.market, cfg.execution);
  const acct = new PaperAccount('workshop', cfg.startingCapital, m, cfg.execution);
  const ticksPerMin = 60 / m.config.tickSeconds;
  const symbols = botCoins(m, spec.universe);
  const trail = trailWatcher(spec.trailPct);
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
    for (const [s, t] of [...opened]) {
      const p = acct.position(s);
      const over = p && (trail.fell(s, m.quote(s).bid) || (spec.maxHoldMinutes !== null && m.sessionTick - t >= spec.maxHoldMinutes * ticksPerMin));
      if (p && !over) continue;
      if (p) {
        for (const o of acct.openOrders()) if (o.symbol === s) acct.cancel(o.id);
        acct.submit({ clientOrderId: id(), symbol: s, side: 'sell', type: 'market', quantity: p.quantity });
        if (acct.position(s)) continue; // a small coin could not take it all: sell the rest next tick
      }
      opened.delete(s);
      trail.forget(s);
    }
    if (m.sessionTick % every === 0 && opened.size < spec.maxPositions) {
      for (const s of coinsToBuy(m, symbols.filter((x) => !acct.position(x)), spec.entry, ticksPerMin, every)) {
        if (opened.size >= spec.maxPositions) break;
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
export function backtest(spec: StrategySpec, cfg: MatchConfig, seeds: string[], on: TestMarketId = 'normal'): BacktestResult {
  return summarise(seeds.map((s) => { const t = testSession(on, s, cfg); return backtestOnce(spec, s, t.cfg, t.market); }));
}
export function summarise(runs: BacktestRun[]): BacktestResult {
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

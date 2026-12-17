import type { Candle } from '../market/types';
import type { MarketSession } from '../market/marketSession';
import type { Rng } from '../rng';
import { atr, levelsAt, relVolume, rsi, sma, swings, trendAt } from './indicators';

/**
 * Academy chart drills (0.3.6). The player sees a chart up to a decision candle, chooses, and then the next candles
 * are revealed with feedback. Two kinds:
 *   entry: Buy now or Wait (spot only, so there is no short).
 *   exit:  you already hold from an earlier candle; Hold or Sell.
 * The "setup" is read only from candles up to the decision candle (no look-ahead); the outcome uses the candles after it.
 * Grading separates process (did the signals support the choice?) from outcome (what the market then did),
 * because a good decision can lose and a bad one can win. Signal thresholds are teaching heuristics, not trading advice.
 */
export type DrillKind = 'entry' | 'exit';
export type DrillAction = 'buy' | 'wait' | 'hold' | 'sell';
export type DrillSignal = { key: string; label: string; /** +1 supports buying/holding... see `lean` */ lean: -1 | 0 | 1; detail: string };

export type Drill = {
  id: string;
  kind: DrillKind;
  symbol: string;
  source: 'synthetic' | 'historical';
  timeframeSeconds: number;
  /** All candles: 0..decisionIndex are shown before the choice; the rest are revealed after. */
  candles: Candle[];
  decisionIndex: number;
  /** Exit drills: the candle you bought on (at its close). */
  entryIndex: number | null;
  entryPrice: number | null;
  signals: DrillSignal[];
  /** Sum of signal leans. Entry: positive favours buying. Exit: positive favours selling. */
  score: number;
  /** The choice the signals support; 'either' when they are mixed. */
  best: DrillAction | 'either';
  /** Suggested protective stop and target (entry drills: for a buy at the next open; exit drills: the stop you would keep). */
  stop: number;
  target: number;
};

export type DrillOutcome = {
  action: DrillAction;
  process: 'good' | 'fine' | 'poor';
  /** Entry: R multiple of the buy (taken or not). Exit: % change from selling now vs what holding did. */
  buyR: number | null;
  exitAt: number;
  exitReason: 'stop' | 'target' | 'end' | 'sold';
  /** Price change from the decision close to the last revealed close. */
  moveAfter: number;
  /** Exit drills: return of selling now and of holding, from the entry price. */
  sellNowReturn?: number;
  holdReturn?: number;
  verdict: string;
  lesson: string;
};

export const DRILL_REVEAL = 24;
const MIN_HISTORY = 40;

const fmtPct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;

/** Read the entry setup at candle i. */
export function entrySignals(c: Candle[], i: number): DrillSignal[] {
  const closes = c.map((x) => x.close);
  const out: DrillSignal[] = [];
  const t = trendAt(closes, i);
  out.push(t === 'up'
    ? { key: 'trend', label: 'Trend up', lean: 1, detail: 'The 20-candle average is rising and price is above it. Buying with the trend puts the odds on your side.' }
    : t === 'down'
      ? { key: 'trend', label: 'Trend down', lean: -1, detail: 'The 20-candle average is falling and price is below it. Buying here is fighting the trend.' }
      : { key: 'trend', label: 'No clear trend', lean: 0, detail: 'The average is flat. Price is ranging, so levels matter more than direction.' });
  const a = atr(c.slice(0, i + 1))[i] ?? (c[i].high - c[i].low);
  const m = sma(closes.slice(0, i + 1), 20)[i];
  if (m != null && a > 0) {
    const dist = (closes[i] - m) / a;
    if (dist > 2.5) out.push({ key: 'stretch', label: 'Stretched above average', lean: -1, detail: `Price is ${dist.toFixed(1)} ATR above its average. Late entries after a big run often get caught in the pullback.` });
    else if (t === 'up' && dist >= -0.6 && dist <= 0.8) out.push({ key: 'pullback', label: 'Pullback to the average', lean: 1, detail: 'In an uptrend, price has come back to its rising average: a classic lower-risk place to join.' });
  }
  const r = rsi(closes.slice(0, i + 1))[i];
  if (r != null) {
    if (r > 72) out.push({ key: 'rsi', label: `RSI ${r.toFixed(0)}: overbought`, lean: -1, detail: 'RSI above 70 says the move is hot. It can keep going, but the reward for a new buy is smaller and the risk of a pullback larger.' });
    else if (r < 30 && t !== 'down') out.push({ key: 'rsi', label: `RSI ${r.toFixed(0)}: oversold`, lean: 1, detail: 'RSI under 30 outside a downtrend often marks a washed-out dip that bounces.' });
    else if (r < 30) out.push({ key: 'rsi', label: `RSI ${r.toFixed(0)}: oversold in a downtrend`, lean: -1, detail: 'Oversold in a downtrend is a falling knife: RSI can stay low while price keeps dropping.' });
  }
  const lv = levelsAt(c, i);
  if (lv.support !== null && a > 0 && (closes[i] - lv.support) / a < 1.2) out.push({ key: 'support', label: 'Just above support', lean: 1, detail: `Support at ${lv.support.toPrecision(5)} is close below, so a stop just under it keeps the risk small.` });
  if (lv.resistance !== null && a > 0 && (lv.resistance - closes[i]) / a < 1) out.push({ key: 'resistance', label: 'Right under resistance', lean: -1, detail: `Resistance at ${lv.resistance.toPrecision(5)} is overhead and close. Sellers there often cap the move: little room to profit.` });
  if (lv.resistance === null) {
    const prevHigh = Math.max(...c.slice(Math.max(0, i - 30), i).map((x) => x.high));
    if (closes[i] > prevHigh) out.push({ key: 'breakout', label: 'Breaking out', lean: 1, detail: 'Price just closed above the highest high of the last 30 candles. Breakouts with volume often run.' });
  }
  const rv = relVolume(c, i);
  if (rv !== null && rv > 1.6) {
    const green = c[i].close >= c[i].open;
    out.push(green
      ? { key: 'volume', label: `Volume ${rv.toFixed(1)}× average, buyers`, lean: 1, detail: 'A strong green candle on heavy volume shows real buying, not a drift.' }
      : { key: 'volume', label: `Volume ${rv.toFixed(1)}× average, sellers`, lean: -1, detail: 'A red candle on heavy volume shows real selling pressure.' });
  }
  return out;
}

/** Read the exit setup at candle i for a position bought at entryIndex. Positive lean favours selling. */
export function exitSignals(c: Candle[], i: number, entryPrice: number): DrillSignal[] {
  const closes = c.map((x) => x.close);
  const out: DrillSignal[] = [];
  const t = trendAt(closes, i);
  const m = sma(closes.slice(0, i + 1), 20)[i];
  const gain = closes[i] / entryPrice - 1;
  if (t === 'down' || (m != null && closes[i] < m && closes[i - 1] < m)) out.push({ key: 'trend', label: 'Closed below the average', lean: 1, detail: 'Two closes below the 20-candle average: the trend that justified the trade is breaking.' });
  else if (t === 'up') out.push({ key: 'trend', label: 'Trend still up', lean: -1, detail: 'Price is above a rising average. The reason you bought still holds: let winners run.' });
  const s = swings(c, 3, i);
  const lastLow = s.lows.length ? c[s.lows[s.lows.length - 1]].low : null;
  if (lastLow !== null && closes[i] < lastLow) out.push({ key: 'lowerlow', label: 'Broke the last swing low', lean: 1, detail: 'Price closed under the most recent swing low: a lower low, the first sign an uptrend is over.' });
  const r = rsi(closes.slice(0, i + 1))[i];
  const lv = levelsAt(c, i);
  const a = atr(c.slice(0, i + 1))[i] ?? 0;
  if (r != null && r > 75 && gain > 0) out.push({ key: 'rsi', label: `RSI ${r.toFixed(0)}: very overbought`, lean: 1, detail: 'You are in profit and RSI is above 75. Taking some or all of it here is reasonable.' });
  if (lv.resistance !== null && a > 0 && (lv.resistance - closes[i]) / a < 0.7 && gain > 0) out.push({ key: 'resistance', label: 'At resistance, in profit', lean: 1, detail: 'Price has reached a level that stopped it before, with you in profit. A good place to take profit.' });
  if (gain < -0.03) out.push({ key: 'loss', label: `Down ${fmtPct(gain)}`, lean: 1, detail: 'The trade is well against you. Losses are capped by stops, not by hope.' });
  if (gain > 0 && out.every((x) => x.lean <= 0)) out.push({ key: 'ride', label: `Up ${fmtPct(gain)} and nothing broken`, lean: -1, detail: 'In profit with no sell signal. Selling early is the most common way winners turn small.' });
  return out;
}

const sum = (s: DrillSignal[]) => s.reduce((a, x) => a + x.lean, 0);

function plan(c: Candle[], i: number) {
  const a = atr(c.slice(0, i + 1))[i] ?? (c[i].high - c[i].low);
  const entry = c[Math.min(i + 1, c.length - 1)].open;
  const lv = levelsAt(c, i);
  let stop = lv.support !== null ? lv.support - 0.25 * a : entry - 1.5 * a;
  stop = Math.min(entry - 0.6 * a, Math.max(stop, entry - 2.5 * a));
  return { entry, stop, target: entry + 2 * (entry - stop) };
}

/** Walk the revealed candles after i for a long from `entry` with stop/target. Stop is checked first in a candle (conservative). */
export function walk(c: Candle[], from: number, to: number, _entry: number, stop: number, target: number) {
  for (let k = from; k <= to; k++) {
    if (c[k].low <= stop) return { exit: stop, reason: 'stop' as const, at: k };
    if (c[k].high >= target) return { exit: target, reason: 'target' as const, at: k };
  }
  return { exit: c[to].close, reason: 'end' as const, at: to };
}

export function makeDrill(candles: Candle[], symbol: string, kind: DrillKind, rng: Rng, source: Drill['source'], timeframeSeconds: number, id: string): Drill | null {
  const last = candles.length - 1 - DRILL_REVEAL;
  if (last <= MIN_HISTORY + 2) return null;
  const want = rng.next() < 0.7; // prefer clear setups most of the time
  let best: Drill | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const i = rng.int(MIN_HISTORY, last);
    let d: Drill;
    if (kind === 'entry') {
      const sig = entrySignals(candles, i);
      const p = plan(candles, i);
      const score = sum(sig);
      d = { id, kind, symbol, source, timeframeSeconds, candles, decisionIndex: i, entryIndex: null, entryPrice: null, signals: sig, score, best: score >= 2 ? 'buy' : score <= 0 ? 'wait' : 'either', stop: p.stop, target: p.target };
    } else {
      const e = i - rng.int(8, 20);
      if (e < MIN_HISTORY - 10) continue;
      const ep = candles[e].close;
      const sig = exitSignals(candles, i, ep);
      const score = sum(sig);
      const a = atr(candles.slice(0, i + 1))[i] ?? 0;
      const s = swings(candles, 3, i);
      const lastLow = s.lows.length ? candles[s.lows[s.lows.length - 1]].low : candles[i].close - 2 * a;
      const stop = Math.min(candles[i].close - 0.5 * a, lastLow - 0.2 * a);
      d = { id, kind, symbol, source, timeframeSeconds, candles, decisionIndex: i, entryIndex: e, entryPrice: ep, signals: sig, score, best: score >= 2 ? 'sell' : score <= -1 ? 'hold' : 'either', stop, target: Infinity };
    }
    if (d.signals.length === 0) continue;
    const clear = d.best !== 'either';
    if (!best || (clear === want)) best = d;
    if (clear === want) break;
  }
  return best;
}

export function gradeDrill(d: Drill, action: DrillAction): DrillOutcome {
  const c = d.candles, i = d.decisionIndex;
  const to = Math.min(c.length - 1, i + DRILL_REVEAL);
  const moveAfter = c[to].close / c[i].close - 1;
  const agree = d.best === 'either' || d.best === action;
  const strong = Math.abs(d.score) >= 3;
  const process: DrillOutcome['process'] = d.best === 'either' ? 'fine' : agree ? 'good' : strong ? 'poor' : 'fine';
  if (d.kind === 'entry') {
    const p = plan(c, i);
    const w = walk(c, i + 1, to, p.entry, p.stop, p.target);
    const r = (w.exit - p.entry) / (p.entry - p.stop);
    const happened = w.reason === 'stop' ? `the buy would have hit its stop for -1R` : w.reason === 'target' ? `the buy would have hit its 2R target` : `the buy would have ended at ${r >= 0 ? '+' : ''}${r.toFixed(1)}R`;
    const verdict = action === 'buy'
      ? (process === 'poor' ? `Risky entry: the signals leaned against buying. ${cap(happened)}.` : `${process === 'good' ? 'Good entry.' : 'Reasonable call on a mixed chart.'} ${cap(happened)}.`)
      : (process === 'poor' ? `You waited on a strong setup. ${cap(happened)}.` : `${process === 'good' ? 'Good patience.' : 'Fair: the chart was mixed.'} If you had bought, ${happened}.`);
    const luck = (action === 'buy' && process === 'poor' && r > 0) ? ' It worked this time, but repeated over many trades that kind of entry loses.' : (action === 'buy' && process === 'good' && r < 0) ? ' Losing on a good setup is normal: the stop kept the loss to 1R. Over many trades, good setups win.' : '';
    return { action, process, buyR: r, exitAt: w.at, exitReason: action === 'buy' ? w.reason : 'end', moveAfter, verdict: verdict + luck, lesson: lessonFor(d) };
  }
  const ep = d.entryPrice!;
  const sellNow = c[i].close / ep - 1;
  const w = walk(c, i + 1, to, c[i].close, d.stop, Infinity);
  const hold = w.exit / ep - 1;
  const better = hold > sellNow ? 'hold' : 'sell';
  const verdict = action === 'sell'
    ? `${process === 'poor' ? 'Early exit: nothing on the chart said sell yet.' : process === 'good' ? 'Good exit.' : 'Fair call on a mixed chart.'} Selling locked in ${fmtPct(sellNow)}; holding${w.reason === 'stop' ? ' (with a stop under the last swing low)' : ''} would have ended at ${fmtPct(hold)}.`
    : `${process === 'poor' ? 'Holding through sell signals is how gains turn into losses.' : process === 'good' ? 'Good hold.' : 'Fair call on a mixed chart.'} Holding${w.reason === 'stop' ? ' got stopped out' : ''} ended at ${fmtPct(hold)}; selling then would have locked in ${fmtPct(sellNow)}.`;
  const luck = action !== better && process === 'good' ? ' The market went the other way this time, which happens; the process is what you repeat.' : '';
  return { action, process, buyR: null, exitAt: action === 'hold' ? w.at : i, exitReason: action === 'sell' ? 'sold' : w.reason, moveAfter, sellNowReturn: sellNow, holdReturn: hold, verdict: verdict + luck, lesson: lessonFor(d) };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function lessonFor(d: Drill): string {
  const keys = new Set(d.signals.map((s) => s.key));
  if (d.kind === 'exit') {
    if (keys.has('lowerlow')) return 'Exits and trailing stops';
    if (keys.has('rsi') || keys.has('resistance')) return 'Taking profit';
    return 'Exits and trailing stops';
  }
  if (keys.has('pullback') || keys.has('trend')) return 'Trends';
  if (keys.has('support') || keys.has('resistance')) return 'Support and resistance';
  if (keys.has('rsi') || keys.has('stretch')) return 'Momentum and RSI';
  if (keys.has('volume') || keys.has('breakout')) return 'Volume and breakouts';
  return 'Trends';
}

/** Pick a candle timeframe that gives at least `minCandles` candles over the session's total span. */
export function drillTimeframe(totalSeconds: number, tickSeconds: number, minCandles = 90): number {
  const options = [60, 120, 180, 300, 600, 900];
  let tf = options[0];
  for (const o of options) if (totalSeconds / o >= minCandles && o >= tickSeconds) tf = o;
  return tf;
}

/** Run a session to its end (it only reveals as it advances) and return candles for the given symbols. */
export function sessionCandles(session: MarketSession, symbols: string[], timeframeSeconds: number): Record<string, Candle[]> {
  while (!session.isFinished) session.advance();
  const out: Record<string, Candle[]> = {};
  for (const s of symbols) out[s] = session.candles(s, timeframeSeconds, 10_000);
  return out;
}

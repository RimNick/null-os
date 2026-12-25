import type { MatchMode, MatchResult } from '../match/match';
import type { Candle } from '../market/types';
import { pilotOrders } from '../match/pilot-share';
import { isEntry, type Fill, type FillReason, type Order } from '../trading/types';
import { classifyTrade, type TradeTier } from './tiers';

/**
 * Trade replays (0.3.57). A clip is the data of one finished trade, cut out of the match once it has settled, so nothing
 * runs during a match. The picture is drawn from it later (client/replay). Everything here is pure.
 */

/** A fill, placed at `u`: the sample whose close is the moment of the fill (may fall between two). */
export type ReplayFill = { u: number; price: number; qty: number; fee: number; open: boolean };
export type ReplayClip = {
  v: 1;
  id: string;
  /** When the match ended, ISO. */
  at: string;
  symbol: string;
  mode: MatchMode;
  market: 'synthetic' | 'historical';
  /** Where historical prices came from. */
  source?: string;
  short?: true; boost?: number;
  /** The Autopilot opened it, or part of it. Always said on the clip. */
  pilot?: true;
  pnl: number; ret: number;
  /** What went into the trade, fees included. */
  cost: number;
  /** Money the match started with. */
  capital: number;
  tier: TradeTier;
  closedBy: FillReason;
  entry: number; exit: number;
  /** Market time from the first buy to the last sale, and how many market seconds passed per second of play. */
  heldMs: number; speed: number;
  /** Samples per candle. */
  per: number;
  /** Open, high, low and close of every sample, one after the other. */
  bars: number[];
  fills: ReplayFill[];
};

/** Candles before the trade, the most candles the trade itself may take, and candles after it. */
const LEAD = 57, HOLD = 44, AFTER = 4;
const FRAMES = [1, 2, 3, 6, 12, 24, 60, 120, 240]; // candle length in ticks
const PARTS = [6, 4, 3, 2, 1];

type ReplayMatch = {
  mode: MatchMode;
  config: { market: { tickSeconds: number }; startingCapital: number; acceleration: number };
  setup: { seed: string };
  market: { candles(symbol: string, timeframeSeconds: number, limit?: number): Candle[]; sessionTicks: number };
  player: { id: string; account: { fills: Fill[]; orders: Order[] } };
};
type Trade = MatchResult['player']['trades'][number];
const round = (v: number) => Number(v.toPrecision(7));

/** Cuts one trade out of a finished match, or null if its prices are not all there. */
export function buildClip(m: ReplayMatch, r: MatchResult, t: Trade, at: string): ReplayClip | null {
  const tick = m.config.market.tickSeconds, tickMs = tick * 1000;
  const heldMs = Math.max(tickMs, t.closedTime - t.openedTime);
  const frame = FRAMES.find((f) => heldMs / (f * tickMs) <= HOLD) ?? FRAMES[FRAMES.length - 1];
  const per = PARTS.find((p) => frame % p === 0) ?? 1;
  const stepTicks = frame / per, stepMs = stepTicks * tickMs;
  const all = m.market.candles(t.symbol, stepTicks * tick, 100_000);
  // The time a sample closes. Real-history candles are stamped a tick earlier than practice ones.
  const closes = (c: Candle) => c.time + (r.provenance.kind === 'historical' ? tickMs : 0) + (stepTicks - 1) * tickMs;
  const first = all.findIndex((c) => closes(c) >= t.openedTime - LEAD * per * stepMs);
  if (first < 0) return null;
  const bars = all.slice(first).filter((c) => closes(c) <= t.closedTime + (AFTER * per + 1) * stepMs);
  if (!bars.length || closes(bars[0]) > t.openedTime || closes(bars[bars.length - 1]) + stepMs < t.closedTime) return null;
  if (bars.some((c, i) => ![c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0) || (i > 0 && Math.abs(c.time - bars[i - 1].time - stepMs) > 1))) return null;
  const u0 = closes(bars[0]);
  const fills = m.player.account.fills.filter((f) => f.symbol === t.symbol && f.time >= t.openedTime && f.time <= t.closedTime);
  const mine = ownFills(fills, t);
  if (!mine.length) return null;
  const pilots = pilotOrders(m.player.id, m.player.account.orders);
  return {
    v: 1, id: `${m.setup.seed}:${t.id}`, at, symbol: t.symbol, mode: m.mode, market: r.provenance.kind,
    ...(r.provenance.kind === 'historical' ? { source: r.provenance.providerName } : {}),
    ...(t.short ? { short: true as const } : {}), ...(t.boost ? { boost: t.boost } : {}), ...(mine.some((f) => isEntry(f) && pilots.has(f.orderId)) ? { pilot: true as const } : {}),
    pnl: Math.round(t.netPnl * 100) / 100, ret: Math.round(t.netReturn * 1e5) / 1e5, cost: round(t.entryCost), capital: m.config.startingCapital,
    tier: classifyTrade(t), closedBy: t.closedBy, entry: round(t.avgEntryPrice), exit: round(t.avgExitPrice), heldMs, speed: m.config.acceleration, per,
    bars: bars.flatMap((c) => [round(c.open), round(c.high), round(c.low), round(c.close)]),
    fills: mine.map((f) => ({ u: Math.max(0, Math.round(((f.time - u0) / stepMs) * 1000) / 1000), price: f.price, qty: f.quantity, fee: f.fee, open: isEntry(f) })),
  };
}

const pnlOf = (fills: Fill[], t: Trade) => fills.reduce((a, x) => a - x.fee + (isEntry(x) === !!t.short ? 1 : -1) * x.price * x.quantity, 0);
/** One trade can end and the next begin in the same tick: keep the fills from this trade's first buy to the sale that emptied it. */
function ownFills(fills: Fill[], t: Trade): Fill[] {
  let run: Fill[] = [], q = 0;
  for (const f of fills) {
    if (isEntry(f)) q += f.quantity; else if (!run.length) continue; else q -= f.quantity;
    run.push(f);
    if (q > f.quantity * 1e-6) continue;
    if (f.time === t.closedTime && (Math.abs(pnlOf(run, t) - t.netPnl) < 0.01 || t.closedBy === 'wiped')) return run;
    run = []; q = 0;
  }
  // Online, the sale at the end of the match is in the result but not among the fills the player was sent: work it out from the trade.
  if (!run.length || q <= 0) return [];
  const sum = (open: boolean, of: (f: Fill) => number) => run.reduce((a, f) => a + (isEntry(f) === open ? of(f) : 0), 0);
  const last: Fill = { ...run[run.length - 1], id: `${t.id}-end`, orderId: '', side: t.short ? 'buy' : 'sell', quantity: q, time: t.closedTime, tick: t.closedTick, reason: t.closedBy,
    price: (t.avgExitPrice * sum(true, (f) => f.quantity) - sum(false, (f) => f.quantity * f.price)) / q, fee: Math.max(0, t.fees - run.reduce((a, f) => a + f.fee, 0)) };
  const all = [...run, last];
  return last.price > 0 && (t.closedBy === 'wiped' || Math.abs(pnlOf(all, t) - t.netPnl) < 0.01) ? all : [];
}

export const samples = (c: ReplayClip) => c.bars.length / 4;
/** Price at `u`, straight between the closes of two samples. */
export function priceAt(c: ReplayClip, u: number): number {
  const n = samples(c) - 1, k = Math.max(0, Math.min(n, Math.floor(u))), a = c.bars[k * 4 + 3], b = c.bars[Math.min(n, k + 1) * 4 + 3];
  return a + (b - a) * Math.max(0, Math.min(1, u - k));
}
/** What the trade had made at `u`. After the last sale it is exactly the trade's result. */
export function pnlAt(c: ReplayClip, u: number): number {
  if (u >= c.fills[c.fills.length - 1].u) return c.pnl;
  let qty = 0, cash = 0, fees = 0;
  for (const f of c.fills) {
    if (f.u > u) break;
    qty += f.open ? f.qty : -f.qty;
    cash += (f.open ? -1 : 1) * f.qty * f.price;
    fees += f.fee;
  }
  return Math.max(-c.cost, (c.short ? -1 : 1) * (qty * priceAt(c, u) + cash) - fees);
}

// ---- how a clip plays, in seconds
const RUN_IN = 1.5, BUY_HOLD = 0.45, SOLD = 1.3, CARD = 3.2;
export type Beats = { buy: number; go: number; sell: number; card: number; end: number };
export function beats(c: ReplayClip): Beats {
  const candles = (c.fills[c.fills.length - 1].u - c.fills[0].u) / c.per;
  const go = RUN_IN + BUY_HOLD, sell = go + Math.max(3.6, Math.min(6.5, 3 + candles * 0.09));
  return { buy: RUN_IN, go, sell, card: sell + SOLD, end: sell + SOLD + CARD };
}
/** Where the price is `t` seconds into the clip. It never runs backwards. */
export function playhead(c: ReplayClip, t: number, b = beats(c)): number {
  const buy = c.fills[0].u, sell = c.fills[c.fills.length - 1].u, last = samples(c) - 1;
  const lead = Math.min(buy, 9 * c.per);
  if (t < b.buy) return buy - lead * (1 - Math.max(0, t) / b.buy);
  if (t < b.go) return buy;
  if (t < b.sell) return buy + (sell - buy) * (1 - (1 - (t - b.go) / (b.sell - b.go)) ** 1.3);
  return sell + (Math.max(sell, last) - sell) * Math.min(1, Math.max(0, t - b.sell - 0.5) / (b.end - b.sell - 0.5));
}

// ---- which clips are kept
/** Clips kept on this device. */
export const KEEP = 12;
/** Trades of one match that are looked at. */
const PER_MATCH = 5;
/** Matches start with different amounts (Custom, Winner Takes All), so a trade counts by its share of the starting money. */
export const clipScore = (c: ReplayClip) => c.pnl / c.capital;
export const rankClips = (list: ReplayClip[]) => [...list].sort((a, b) => clipScore(b) - clipScore(a) || b.at.localeCompare(a.at)).filter((c, i, l) => l.findIndex((x) => x.id === c.id) === i).slice(0, KEEP);

/** The clips of a finished match, best first: every kind of match, also with the Autopilot (its trades are marked) or left early. */
export function clipsOf(m: ReplayMatch, r: MatchResult, at: string): ReplayClip[] {
  return [...r.player.trades].filter((t) => t.netPnl > 0).sort((a, b) => b.netPnl - a.netPnl).slice(0, PER_MATCH).flatMap((t) => buildClip(m, r, t, at) ?? []);
}

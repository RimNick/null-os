import type { HistoricalTape, TapeColumns } from './tape';

export class FutureDataError extends Error {
  constructor(tick: number, limit: number) {
    super(`Future market data is not accessible (requested tick ${tick}, revealed up to ${limit}).`);
    this.name = 'FutureDataError';
  }
}

/** Read-only, bounds-checked access to revealed ticks of a tape. */
export interface TapeReader {
  readonly assetCount: number;
  readonly totalTicks: number;
  /** Highest revealed tick index. */
  readonly limit: number;
  open(asset: number, tick: number): number;
  high(asset: number, tick: number): number;
  low(asset: number, tick: number): number;
  close(asset: number, tick: number): number;
  quoteVolume(asset: number, tick: number): number;
  takerBuyQuote(asset: number, tick: number): number;
  trades(asset: number, tick: number): number;
  filled(asset: number, tick: number): boolean;
}

/**
 * Seal a tape: the columns are captured in a closure and only reachable through a
 * reader that refuses any tick above the revealed limit. Only the returned
 * `revealNext` (kept privately by the market session) can raise the limit.
 *
 * Scope of the guarantee: this stops every game system (UI, bots, intelligence,
 * accounts) from reading the future through the API. It is not tamper-proof
 * against someone inspecting process memory on their own PC; for ranked play the
 * server streams revealed ticks only (see docs/MARKET_DATA.md).
 */
export function sealTape(tape: HistoricalTape, initialLimit: number): { reader: TapeReader; revealNext: () => number } {
  const cols: TapeColumns[] = tape.columns;
  const T = tape.header.totalTicks;
  let limit = Math.min(initialLimit, T - 1);
  const check = (a: number, t: number) => {
    if (t > limit) throw new FutureDataError(t, limit);
    if (t < 0 || a < 0 || a >= cols.length) throw new RangeError(`Tape index out of range (asset ${a}, tick ${t})`);
  };
  const reader: TapeReader = Object.freeze({
    assetCount: cols.length,
    totalTicks: T,
    get limit() { return limit; },
    open: (a: number, t: number) => { check(a, t); return cols[a].open[t]; },
    high: (a: number, t: number) => { check(a, t); return cols[a].high[t]; },
    low: (a: number, t: number) => { check(a, t); return cols[a].low[t]; },
    close: (a: number, t: number) => { check(a, t); return cols[a].close[t]; },
    quoteVolume: (a: number, t: number) => { check(a, t); return cols[a].quoteVolume[t]; },
    takerBuyQuote: (a: number, t: number) => { check(a, t); return cols[a].takerBuyQuote[t]; },
    trades: (a: number, t: number) => { check(a, t); return cols[a].trades[t]; },
    filled: (a: number, t: number) => { check(a, t); return cols[a].filled[t] === 1; },
  });
  return { reader, revealNext: () => (limit < T - 1 ? ++limit : limit) };
}

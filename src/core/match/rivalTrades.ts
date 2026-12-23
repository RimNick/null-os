import type { Competitor } from './match';

/** 0.3.51: another player's trade as everyone else may see it: who, which coin, which way and at what price. Never how much. */
export type SeenTrade = { id: string; by: string; symbol: string; time: number; price: number; buy: boolean };
/** Real seconds before a trade is shown to the others, so nobody can copy the leader. Proposed value. */
export const RIVAL_DELAY_SECONDS = 5;
/** How many a server keeps for someone who joins or reconnects. */
export const SEEN_TRADES_KEPT = 120;

/** Hands out each trade once, when it is old enough. */
export class TradeFeed {
  private done = new Map<string, number>();
  readonly shown: SeenTrade[] = [];
  /** `now` is market time in ms. Returns the trades that became visible since the last call. */
  release(competitors: ReadonlyArray<Pick<Competitor, 'id' | 'account'>>, now: number, acceleration: number): SeenTrade[] {
    const until = now - RIVAL_DELAY_SECONDS * 1000 * acceleration, out: SeenTrade[] = [];
    for (const c of competitors) {
      const fills = c.account.fills;
      let i = this.done.get(c.id) ?? 0;
      for (; i < fills.length && fills[i].time <= until; i++) { const f = fills[i]; out.push({ id: `${c.id}:${f.id}`, by: c.id, symbol: f.symbol, time: f.time, price: f.price, buy: f.side === 'buy' }); }
      this.done.set(c.id, i);
    }
    this.shown.push(...out);
    if (this.shown.length > SEEN_TRADES_KEPT * 2) this.shown.splice(0, this.shown.length - SEEN_TRADES_KEPT);
    return out;
  }
}

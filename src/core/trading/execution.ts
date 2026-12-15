import type { ExecutionConfig } from '../config';
import type { Quote } from '../market/types';
import type { Side } from './types';

/**
 * SIMULATED EXECUTION MODEL (documented in docs/MARKET_ENGINE.md).
 *
 * The prototype has no genuine historical order-book data, so execution is
 * modelled — never presented as real order-book information:
 *  - Taker orders cross the half-spread (bid/ask).
 *  - Market impact follows a square-root law: impact = 1% * sqrt(notional / depth1Pct).
 *  - Orders larger than maxDepthMultiple * depth1Pct are only partially filled.
 *  - Resting limit orders fill at their limit price, capped at maxParticipation of tick volume.
 */
export function impactFraction(notional: number, depth1Pct: number) {
  if (notional <= 0) return 0;
  return 0.01 * Math.sqrt(notional / Math.max(depth1Pct, 1));
}

export type TakerFill = { quantity: number; price: number; slippageCost: number; partial: boolean };

export function simulateTakerFill(
  quote: Quote,
  side: Side,
  quantity: number,
  cfg: ExecutionConfig,
  opts: { uncapped?: boolean; worstPrice?: number } = {},
): TakerFill {
  const touch = side === 'buy' ? quote.ask : quote.bid;
  let qty = quantity;
  let partial = false;
  if (!opts.uncapped) {
    const maxNotional = quote.depth1Pct * cfg.maxDepthMultiple;
    if (qty * touch > maxNotional) {
      qty = maxNotional / touch;
      partial = true;
    }
  }
  if (opts.worstPrice !== undefined) {
    // Limit protection: cap impact so the average price does not pass the limit.
    const allowed = side === 'buy' ? opts.worstPrice / touch - 1 : 1 - opts.worstPrice / touch;
    if (allowed < 0) return { quantity: 0, price: touch, slippageCost: 0, partial: true };
    const maxNotional = quote.depth1Pct * (allowed / 0.01) ** 2;
    if (qty * touch > maxNotional) {
      qty = maxNotional / touch;
      partial = true;
    }
  }
  const impact = impactFraction(qty * touch, quote.depth1Pct);
  const price = side === 'buy' ? touch * (1 + impact) : touch * (1 - impact);
  const slippageCost = Math.abs(price - quote.mid) * qty;
  return { quantity: qty, price, slippageCost, partial };
}

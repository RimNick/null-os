import type { Position } from '../../core/trading/types';
import type { MatchView } from '../net/view';

/**
 * One-tap trades (0.3.40), shared by the PC and phone screens. Each is made of ordinary orders, so the match checks
 * them like any other and an online server needs nothing special.
 */
export type Outcome = { ok: boolean; text: string };
const id = (what: string) => `${what}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Close a share of a position (1 = all of it). */
export function closeShare(match: MatchView, symbol: string, share: number): Outcome {
  const a = match.player.account, p = a.position(symbol);
  if (!p) return { ok: false, text: `You have no ${symbol} trade to close.` };
  const was = p.quantity;
  const r = match.submitOrder({ clientOrderId: id('close'), symbol, side: a.closeSide(p), type: 'market', quantity: share >= 1 ? was : was * share });
  if (!r.ok) return { ok: false, text: r.error };
  const left = a.position(symbol)?.quantity ?? 0;
  if (share >= 1 && left > 0) return { ok: true, text: `Closed ${Math.round((1 - left / was) * 100)}% of ${symbol}. The market is too thin to take the rest at once.` };
  return { ok: true, text: share >= 1 ? `Closed ${symbol}` : `Closed ${Math.round(share * 100)}% of ${symbol}` };
}

export function closeEverything(match: MatchView): Outcome {
  const a = match.player.account, held = a.openPositions().map((p) => p.symbol);
  if (!held.length) return { ok: false, text: 'You have no open trades.' };
  const done = held.map((s) => closeShare(match, s, 1));
  const bad = done.find((d) => !d.ok) ?? done.find((_, i) => a.position(held[i]));
  return bad ?? { ok: true, text: `Closed ${held.length} trade${held.length > 1 ? 's' : ''}` };
}

/** Close a trade and put what comes back on the opposite direction, at the same boost. */
export function flip(match: MatchView, symbol: string): Outcome {
  const a = match.player.account, p = a.position(symbol);
  if (!match.rules.short) return { ok: false, text: 'Betting on a fall is not available in this match.' };
  if (!p) return { ok: false, text: `You have no ${symbol} trade to flip.` };
  const boost = p.boost ?? 1, toShort = !p.short;
  for (const o of a.openOrders()) if (o.symbol === symbol) match.cancelOrder(o.id);
  const before = a.cash;
  const out = closeShare(match, symbol, 1);
  if (!out.ok || a.position(symbol)) return out;
  // What came back, and never more than the boost limit allows.
  const spend = Math.min(a.cash - before, a.cash, boost > 1 ? a.boostRoom() : Infinity) * 0.999;
  const quantity = spend > 0 ? a.estimateOpen(symbol, toShort, boost, spend).fillableQty : 0;
  if (!(quantity > 0)) return { ok: false, text: `Closed ${symbol}, but nothing was left to bet the other way.` };
  const r = match.submitOrder({ clientOrderId: id('flip'), symbol, side: toShort ? 'sell' : 'buy', type: 'market', quantity, ...(toShort ? { short: true as const } : {}), ...(boost > 1 ? { boost } : {}) });
  return r.ok ? { ok: true, text: `Flipped ${symbol}: now betting on a ${toShort ? 'fall' : 'rise'}` } : { ok: false, text: `Closed ${symbol}, but the new bet was refused: ${r.error}` };
}

/** The trailing stop on a position, if it has one. */
export const trailOf = (match: MatchView, symbol: string) => match.player.account.openOrders().find((o) => o.symbol === symbol && o.type === 'trailing_stop') ?? null;

/** Trailing distances on offer. A boosted trade is wiped out sooner, so its stops sit closer. */
export const trailSteps = (p: Position) => ((p.boost ?? 1) >= 10 ? [0.01, 0.02, 0.05] : (p.boost ?? 1) >= 5 ? [0.02, 0.05, 0.1] : [0.03, 0.05, 0.1]);

/** Set, change or remove (null) the trailing stop on a position. */
export function setTrail(match: MatchView, symbol: string, pct: number | null): Outcome {
  const a = match.player.account, p = a.position(symbol);
  if (!p) return { ok: false, text: `You have no ${symbol} trade.` };
  const old = trailOf(match, symbol);
  if (pct === null) { if (old) match.cancelOrder(old.id); return { ok: true, text: `Trailing stop off for ${symbol}` }; }
  const r = match.submitOrder({ clientOrderId: id('trail'), symbol, side: a.closeSide(p), type: 'trailing_stop', trailPct: pct, quantity: p.quantity });
  if (!r.ok) return { ok: false, text: r.error };
  if (old) match.cancelOrder(old.id); // only once the new one stands, so the trade is never left unguarded
  return { ok: true, text: `Trailing stop on ${symbol}: ${pct * 100}% behind the best price` };
}

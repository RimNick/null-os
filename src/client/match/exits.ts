import type { Order, Position } from '../../core/trading/types';
import type { MatchView } from '../net/view';
import type { Outcome } from './actions';
import { price as fmtPrice } from '../format';

/**
 * Exits set by hand on the chart: a target where the trade sells with a gain and a stop where it sells to protect you.
 * They are the ordinary take-profit and stop-loss orders of the trade panel, so the match (and an online server) checks
 * them like any other, and everyone can still set them there.
 */
export type ExitKind = 'target' | 'stop';
const TYPE = { target: 'take_profit', stop: 'stop_loss' } as const;
/** Orders set on the chart carry this, so they keep covering the whole trade when you add to it (see fitExits). */
const HAND = 'exit-';
const newId = (kind: ExitKind) => `${HAND}${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/** Closest an exit may sit to the price, as a share of it. Any closer and it would go off at once. */
const GAP = 0.0008;

export const exitOf = (match: MatchView, symbol: string, kind: ExitKind): Order | null =>
  match.player.account.openOrders().find((o) => o.symbol === symbol && o.type === TYPE[kind]) ?? null;

/** Is this exit above the price? A bet on a fall is the other way round. */
export const isAbove = (kind: ExitKind, short: boolean) => (kind === 'target') !== short;

/** The nearest price this exit can really be set to: on its own side of the price, and before the trade is wiped out. */
export function fitPrice(kind: ExitKind, want: number, now: number, short: boolean, wipe: number | null): number {
  if (isAbove(kind, short)) {
    const top = kind === 'stop' && wipe !== null ? wipe * (1 - GAP) : Infinity;
    return Math.max(now * (1 + GAP), Math.min(top, want));
  }
  const floor = kind === 'stop' && wipe !== null ? wipe * (1 + GAP) : now * 0.02;
  return Math.min(now * (1 - GAP), Math.max(floor, want));
}

/** About what the whole trade makes if it closes at this price, after the closing fee. */
export function resultAt(p: Position, price: number, feeRate: number): { pnl: number; ret: number } {
  const v = p.quantity * price, gross = p.base === undefined ? v : Math.max(0, p.short ? p.base - v : v + p.base);
  const pnl = gross - Math.min(gross, v * feeRate) - p.costBasis;
  return { pnl, ret: p.costBasis ? pnl / p.costBasis : 0 };
}

/** Set or move an exit for the whole trade. The old order goes only once the new one stands. */
export function setExit(match: MatchView, symbol: string, kind: ExitKind, price: number): Outcome {
  const a = match.player.account, p = a.position(symbol), name = kind === 'target' ? 'Target' : 'Stop';
  if (!p) return { ok: false, text: `You have no ${symbol} trade.` };
  const now = a.closePrice(p);
  if (isAbove(kind, !!p.short) ? price <= now : price >= now) return { ok: false, text: `${symbol} is already past ${fmtPrice(price)}. Pick another price.` };
  const old = exitOf(match, symbol, kind);
  const r = match.submitOrder({ clientOrderId: newId(kind), symbol, side: a.closeSide(p), type: TYPE[kind], quantity: p.quantity, triggerPrice: price });
  if (!r.ok) return { ok: false, text: r.error };
  if (old) match.cancelOrder(old.id);
  return { ok: true, text: `${name} on ${symbol} at ${fmtPrice(price)}` };
}

export function clearExit(match: MatchView, symbol: string, kind: ExitKind): Outcome {
  const old = exitOf(match, symbol, kind);
  if (!old || !match.cancelOrder(old.id)) return { ok: false, text: 'That exit is already gone.' };
  return { ok: true, text: `${kind === 'target' ? 'Target' : 'Stop'} removed from ${symbol}` };
}

/** After adding to a trade, exits set on the chart grow with it, so they always close all of it. */
export function fitExits(match: MatchView, symbol: string): void {
  const p = match.player.account.position(symbol);
  if (!p) return;
  for (const kind of ['target', 'stop'] as const) {
    const o = exitOf(match, symbol, kind);
    if (o && !o.triggered && o.clientOrderId.startsWith(HAND) && o.quantity - o.filledQty < p.quantity * (1 - 1e-6)) setExit(match, symbol, kind, o.triggerPrice!);
  }
}

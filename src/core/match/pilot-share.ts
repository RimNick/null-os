import type { CompletedTrade, Fill, Order } from '../trading/types';

/** Order ids the Autopilot uses for a seat. Only the match itself places these. */
export const pilotOrderId = (seatId: string, n: number) => `${seatId}-ap${n}`;

/** The ids of the orders the Autopilot placed for a seat. */
export const pilotOrders = (seatId: string, orders: Order[]) => new Set(orders.filter((o) => o.clientOrderId.startsWith(`${seatId}-ap`)).map((o) => o.id));

/**
 * What the Autopilot earned: the net result of each finished trade, times the share of it the Autopilot opened. A trade
 * belongs to whoever opened it, so closing one yourself, or a stop closing it, does not change whose it was.
 * Fills are walked in order; the fill that empties a position is the one that finished its trade.
 */
export function pilotProfit(seatId: string, a: { fills: Fill[]; orders: Order[]; trades: CompletedTrade[] }): number {
  const mine = pilotOrders(seatId, a.orders);
  if (!mine.size) return 0;
  const open = new Map<string, { qty: number; bought: number; paid: number; byPilot: number }>();
  const left = [...a.trades];
  let sum = 0;
  for (const f of a.fills) {
    let p = open.get(f.symbol);
    if (f.side === (f.short ? 'sell' : 'buy')) {
      if (!p) open.set(f.symbol, (p = { qty: 0, bought: 0, paid: 0, byPilot: 0 }));
      p.qty += f.quantity;
      p.bought += f.quantity;
      p.paid += f.quantity * f.price;
      if (mine.has(f.orderId)) p.byPilot += f.quantity * f.price;
    } else if (p) {
      p.qty -= f.quantity;
      if (p.qty > p.bought * 1e-9) continue;
      const i = left.findIndex((t) => t.symbol === f.symbol && t.closedTick === f.tick);
      if (i >= 0) sum += left.splice(i, 1)[0].netPnl * (p.byPilot / p.paid);
      open.delete(f.symbol);
    }
  }
  return Math.round(sum * 100) / 100;
}

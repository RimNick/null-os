import { describe, expect, it } from 'vitest';
import { PaperAccount } from '../src/core/trading/account';
import { DEFAULT_EXECUTION } from '../src/core/config';
import { FakeMarket, cid } from './helpers';

const cfg = DEFAULT_EXECUTION;
const setup = () => {
  const m = new FakeMarket({ BTC: 50_000, ETH: 3000 });
  const a = new PaperAccount('p', 10_000, m, cfg);
  return { m, a };
};

describe('PaperAccount accounting', () => {
  it('market buy deducts notional, fee and slippage; equity marks to bid', () => {
    const { m, a } = setup();
    const r = a.submit({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const f = r.fills[0];
    expect(f.price).toBeGreaterThan(m.quote('BTC').ask); // impact on top of ask
    expect(f.fee).toBeCloseTo(f.price * 0.1 * cfg.takerFeeRate, 8);
    expect(a.cash).toBeCloseTo(10_000 - f.price * 0.1 - f.fee, 8);
    expect(a.equity()).toBeLessThan(10_000); // spread + fee + impact are real costs
    expect(a.checkInvariants()).toEqual([]);
  });

  it('round trip produces a completed trade whose P&L equals the change in cash', () => {
    const { m, a } = setup();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    m.advance();
    m.set('ETH', 3150);
    a.processTick();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'market', quantity: 1 });
    expect(a.trades).toHaveLength(1);
    const t = a.trades[0];
    expect(t.netPnl).toBeCloseTo(a.cash - 10_000, 8);
    expect(a.realizedPnl).toBeCloseTo(t.netPnl, 8);
    expect(t.netPnl).toBeGreaterThan(0);
    expect(a.openPositions()).toHaveLength(0);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('rejects orders that would make cash negative', () => {
    const { a } = setup();
    const r = a.submit({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.2 });
    expect(r.ok).toBe(false);
    expect(a.cash).toBe(10_000);
    expect(a.fills).toHaveLength(0);
  });

  it('maxBuyQuantity is affordable and leaves non-negative cash', () => {
    const { a } = setup();
    const q = a.maxBuyQuantity('BTC');
    const r = a.submit({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: q });
    expect(r.ok).toBe(true);
    expect(a.cash).toBeGreaterThanOrEqual(0);
    expect(a.cash).toBeLessThan(5);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('rejects duplicate client order ids (no duplicate fills)', () => {
    const { a } = setup();
    const id = cid();
    expect(a.submit({ clientOrderId: id, symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.5 }).ok).toBe(true);
    const dup = a.submit({ clientOrderId: id, symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.5 });
    expect(dup.ok).toBe(false);
    expect(a.fills).toHaveLength(1);
  });

  it('disallows short selling and selling more than held', () => {
    const { a } = setup();
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'market', quantity: 1 }).ok).toBe(false);
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'market', quantity: 1.5 }).ok).toBe(false);
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'stop_loss', quantity: 1, triggerPrice: 2900 }).ok).toBe(false);
  });

  it('limit buy reserves capital, fills as maker when crossed, and releases the unused reserve', () => {
    const { m, a } = setup();
    const r = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'limit', quantity: 1, limitPrice: 2900 });
    expect(r.ok).toBe(true);
    expect(a.reserved).toBeCloseTo(2900 * (1 + cfg.takerFeeRate), 8);
    expect(a.cash).toBeCloseTo(10_000 - a.reserved, 8);
    m.advance();
    m.set('ETH', 2850);
    a.processTick();
    expect(a.position('ETH')?.quantity).toBeCloseTo(1, 10);
    const fill = a.fills[0];
    expect(fill.liquidity).toBe('maker');
    expect(fill.price).toBe(2900);
    expect(a.reserved).toBeCloseTo(0, 8);
    expect(a.cash).toBeCloseTo(10_000 - 2900 * (1 + cfg.makerFeeRate), 6);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('cancelling a limit order returns the reserve', () => {
    const { a } = setup();
    const r = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'limit', quantity: 1, limitPrice: 2500 });
    if (!r.ok) throw new Error(r.error);
    expect(a.cancel(r.order.id)).toBe(true);
    expect(a.cash).toBeCloseTo(10_000, 8);
    expect(a.reserved).toBeCloseTo(0, 8);
    expect(a.cancel(r.order.id)).toBe(false);
  });

  it('resting limit orders partially fill when tick volume is limited', () => {
    const { m, a } = setup();
    m.tickVolume = 1000; // 20% participation = $200 per tick
    const r = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'limit', quantity: 1, limitPrice: 2900 });
    if (!r.ok) throw new Error(r.error);
    m.set('ETH', 2800);
    let ticks = 0;
    while (r.order.status === 'open' && ticks < 100) {
      m.advance();
      a.processTick();
      ticks++;
      expect(a.checkInvariants()).toEqual([]);
    }
    expect(ticks).toBeGreaterThan(10);
    expect(r.order.status).toBe('filled');
    expect(a.position('ETH')?.quantity).toBeCloseTo(1, 9);
  });

  it('market orders beyond simulated depth are partially filled with the remainder cancelled', () => {
    const { m, a } = setup();
    m.depth1Pct = 500; // thin market: max 8 * 500 = $4000
    const r = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 2 });
    if (!r.ok) throw new Error(r.error);
    expect(r.order.status).toBe('partially_filled');
    expect(r.order.filledQty).toBeLessThan(2);
    expect(r.order.filledQty * 3000).toBeLessThanOrEqual(4000 + 1e-6);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('stop-loss triggers on the bid, closes the position and cancels the sibling take-profit (OCO)', () => {
    const { m, a } = setup();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    const sl = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'stop_loss', quantity: 1, triggerPrice: 2850 });
    const tp = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'take_profit', quantity: 1, triggerPrice: 3300 });
    if (!sl.ok || !tp.ok) throw new Error('setup');
    m.advance(); m.set('ETH', 2900); a.processTick();
    expect(a.position('ETH')).toBeDefined();
    m.advance(); m.set('ETH', 2840); a.processTick();
    expect(a.position('ETH')).toBeUndefined();
    expect(sl.order.status).toBe('filled');
    expect(tp.order.status).toBe('cancelled');
    expect(a.trades[0].closedBy).toBe('stop_loss');
    expect(a.trades[0].usedProtectiveOrder).toBe(true);
    expect(a.trades[0].netPnl).toBeLessThan(0);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('take-profit closes at or above trigger', () => {
    const { m, a } = setup();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'take_profit', quantity: 1, triggerPrice: 3100 });
    m.advance(); m.set('ETH', 3120); a.processTick();
    expect(a.trades).toHaveLength(1);
    expect(a.trades[0].closedBy).toBe('take_profit');
    expect(a.trades[0].netPnl).toBeGreaterThan(0);
  });

  it('tracks maximum adverse excursion while a position is open', () => {
    const { m, a } = setup();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    for (const p of [2950, 2880, 2990, 3100]) { m.advance(); m.set('ETH', p); a.processTick(); }
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'market', quantity: 1 });
    const t = a.trades[0];
    expect(t.maxAdverse).toBeLessThan(-0.035);
    expect(t.maxFavourable).toBeGreaterThan(0.02);
  });

  it('settlement cancels orders, values positions deterministically and leaves only cash', () => {
    const { a } = setup();
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    a.submit({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'limit', quantity: 0.05, limitPrice: 40_000 });
    a.settle();
    expect(a.openPositions()).toHaveLength(0);
    expect(a.openOrders()).toHaveLength(0);
    expect(a.reserved).toBeCloseTo(0, 8);
    expect(a.equity()).toBeCloseTo(a.cash, 8);
    expect(a.trades[0].closedBy).toBe('settlement');
    expect(a.checkInvariants()).toEqual([]);
  });

  it('rejects invalid input', () => {
    const { a } = setup();
    expect(a.submit({ clientOrderId: cid(), symbol: 'NOPE', side: 'buy', type: 'market', quantity: 1 }).ok).toBe(false);
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: -1 }).ok).toBe(false);
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: NaN }).ok).toBe(false);
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'limit', quantity: 1 }).ok).toBe(false);
    expect(a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.0001 }).ok).toBe(false);
  });
});

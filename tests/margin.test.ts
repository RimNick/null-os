import { describe, expect, it } from 'vitest';
import { DEFAULT_EXECUTION, FULL_RULES, SPOT_RULES, tradeRulesFor } from '../src/core/config';
import { createRng } from '../src/core/rng';
import { PaperAccount } from '../src/core/trading/account';
import { isEntry, type OrderRequest } from '../src/core/trading/types';
import { cid, FakeMarket } from './helpers';

const setup = (rules = FULL_RULES) => {
  const m = new FakeMarket({ AAA: 100, BBB: 100 });
  m.depth1Pct = 1e12; // impact out of the way: these tests are about the accounting
  const a = new PaperAccount('p', 10_000, m, DEFAULT_EXECUTION, rules);
  const go = (r: Partial<OrderRequest>) => a.submit({ clientOrderId: cid(), symbol: 'AAA', side: 'buy', type: 'market', quantity: 1, ...r });
  const to = (px: number) => { m.set('AAA', px); m.advance(); a.processTick(); expect(a.checkInvariants()).toEqual([]); };
  return { m, a, go, to };
};
const near = (x: number, y: number, tol = 1.5) => expect(Math.abs(x - y), `${x} vs ${y}`).toBeLessThan(tol);

describe('Shorts and boosted trades (0.3.40)', () => {
  it('a short wins when the price falls and loses when it rises, by the same amount', () => {
    for (const [px, pnl] of [[70, 300], [130, -300]]) {
      const { a, go, to } = setup();
      expect(go({ side: 'sell', short: true, quantity: 10 }).ok).toBe(true);
      near(a.cash, 9000); near(a.equity(), 10_000, 3);
      to(px);
      near(a.unrealizedPnl(), pnl, 3);
      expect(go({ side: 'buy', quantity: 10 }).ok).toBe(true);
      near(a.equity(), 10_000 + pnl, 4);
      expect(a.openPositions()).toEqual([]);
      expect(a.trades[0]).toMatchObject({ short: true, closedBy: 'order' });
      near(a.trades[0].netReturn, pnl / 1000, 0.01);
      expect(a.fills.map(isEntry)).toEqual([true, false]);
    }
  });

  it('a boost multiplies the result on the stake, both ways', () => {
    for (const short of [false, true]) for (const boost of [2, 5, 10]) {
      const { a, go, to } = setup();
      expect(go({ side: short ? 'sell' : 'buy', ...(short ? { short: true as const } : {}), boost, quantity: boost }).ok).toBe(true); // $100 staked
      near(a.cash, 9900, 2);
      to(short ? 95 : 105);
      near(a.unrealizedPnl(), 5 * boost, 0.35 * boost);
    }
  });

  it('wipes a trade out when the stake is gone, and a gap never costs more than the stake', () => {
    for (const short of [false, true]) for (const px of short ? [111, 400] : [89, 1]) {
      const { a, go, to } = setup();
      go({ side: short ? 'sell' : 'buy', ...(short ? { short: true as const } : {}), boost: 10, quantity: 100 });
      const put = a.position('AAA')!.costBasis, cash = a.cash;
      const wipe = a.wipePrice(a.position('AAA')!)!;
      near(wipe, short ? 110 : 90, 0.2);
      go({ side: short ? 'buy' : 'sell', type: 'stop_loss', quantity: 100, triggerPrice: short ? 150 : 50 });
      to(px);
      expect(a.openPositions()).toEqual([]);
      expect(a.openOrders()).toEqual([]);
      expect(a.cash).toBe(cash);
      expect(a.trades[0].closedBy).toBe('wiped');
      near(a.trades[0].netPnl, -put, 1e-6);
      near(a.trades[0].netReturn, -1, 1e-9);
    }
  });

  it('caps the money in boosted trades and refuses unknown boosts', () => {
    const { a, go } = setup();
    expect(go({ boost: 10, quantity: 260 }).ok).toBe(false);
    expect(go({ boost: 10, quantity: 200 }).ok).toBe(true);
    expect(go({ symbol: 'BBB', boost: 2, quantity: 30 }).ok).toBe(false);
    expect(a.boostRoom()).toBeLessThan(500);
    expect(go({ symbol: 'BBB', boost: 3, quantity: 1 }).ok).toBe(false);
    expect(go({ symbol: 'BBB', boost: 100, quantity: 1 }).ok).toBe(false);
    expect(go({ symbol: 'BBB', quantity: 30 }).ok).toBe(true);
  });

  it('estimateOpen gives a size that fits, and the preview matches the fill', () => {
    const { m, a, go } = setup();
    m.depth1Pct = 200_000;
    for (const [symbol, short, boost] of [['AAA', true, 10], ['BBB', false, 5]] as const) {
      const e = a.estimateOpen(symbol, short, boost, a.boostRoom() / 2);
      const r = go({ symbol, side: short ? 'sell' : 'buy', ...(short ? { short: true as const } : {}), boost, quantity: e.fillableQty });
      expect(r.ok).toBe(true);
      near(a.position(symbol)!.costBasis, e.total, 1);
      near(a.wipePrice(a.position(symbol)!)!, e.wipePrice, 0.05);
      const p = a.position(symbol)!, back = a.estimateClose(p), before = a.cash;
      go({ symbol, side: a.closeSide(p), quantity: p.quantity });
      near(a.cash - before, back.total, 1e-6);
    }
  });

  it('keeps one direction and one boost per coin', () => {
    const { go } = setup();
    go({ quantity: 5 });
    expect(go({ side: 'sell', short: true, quantity: 1 }).ok).toBe(false);
    expect(go({ boost: 5, quantity: 1 }).ok).toBe(false);
    go({ symbol: 'BBB', side: 'sell', short: true, quantity: 5 });
    expect(go({ symbol: 'BBB', side: 'sell', quantity: 1 }).ok).toBe(false);
    expect(go({ symbol: 'BBB', side: 'buy', quantity: 9 }).ok).toBe(false);
    expect(go({ symbol: 'BBB', side: 'sell', short: true, quantity: 5 }).ok).toBe(true);
  });

  it('a waiting buy order cannot fill into a short', () => {
    const { go } = setup();
    expect(go({ type: 'limit', limitPrice: 90, quantity: 5 }).ok).toBe(true);
    expect(go({ side: 'sell', short: true, quantity: 5 }).ok).toBe(false);
  });

  it('stops, targets and limits close a short on the right side', () => {
    const stop = setup();
    stop.go({ side: 'sell', short: true, quantity: 5 });
    stop.go({ type: 'stop_loss', quantity: 5, triggerPrice: 105 });
    stop.go({ type: 'take_profit', quantity: 5, triggerPrice: 90 });
    stop.to(101); expect(stop.a.trades.length).toBe(0);
    stop.to(106); expect(stop.a.trades[0].closedBy).toBe('stop_loss');
    expect(stop.a.openOrders()).toEqual([]);
    const target = setup();
    target.go({ side: 'sell', short: true, quantity: 5 });
    target.go({ type: 'take_profit', quantity: 5, triggerPrice: 90 });
    target.to(89); expect(target.a.trades[0].closedBy).toBe('take_profit');
    const limit = setup();
    limit.go({ side: 'sell', short: true, quantity: 5 });
    expect(limit.go({ type: 'limit', limitPrice: 90, quantity: 5 }).ok).toBe(true);
    expect(limit.a.reserved).toBe(0);
    limit.to(88); expect(limit.a.trades.length).toBe(1);
  });

  it('a trailing stop follows the best price and never moves back', () => {
    const { a, go, to } = setup(SPOT_RULES); // offered in every mode
    go({ quantity: 10 });
    expect(go({ side: 'sell', type: 'trailing_stop', trailPct: 0.1, quantity: 10 }).ok).toBe(true);
    to(200); near(a.openOrders()[0].triggerPrice!, 180, 0.2);
    to(185); near(a.openOrders()[0].triggerPrice!, 180, 0.2);
    to(179);
    expect(a.trades[0]).toMatchObject({ closedBy: 'trailing_stop', usedProtectiveOrder: true });
    near(a.trades[0].netPnl, 790, 5);
    const s = setup();
    s.go({ side: 'sell', short: true, quantity: 10 });
    s.go({ type: 'trailing_stop', trailPct: 0.1, quantity: 10 });
    s.to(50); near(s.a.openOrders()[0].triggerPrice!, 55, 0.1);
    s.to(56); expect(s.a.trades[0].closedBy).toBe('trailing_stop');
    expect(s.a.trades[0].netPnl).toBeGreaterThan(400);
    expect(go({ quantity: 1 }).ok).toBe(true);
    expect(go({ side: 'sell', type: 'trailing_stop', quantity: 1 }).ok).toBe(false);
  });

  it('is off in Ranked and Boss Battles', () => {
    for (const mode of ['ranked', 'boss']) {
      const { go } = setup(tradeRulesFor(mode));
      expect(go({ side: 'sell', short: true }).ok).toBe(false);
      expect(go({ boost: 2 }).ok).toBe(false);
    }
    expect(tradeRulesFor('casual').short).toBe(true);
  });

  it('the books balance through thousands of random orders and violent prices, and survive export and import', () => {
    for (let seed = 0; seed < 20; seed++) {
      const rng = createRng(`margin:${seed}`);
      const { m, a } = setup();
      m.depth1Pct = 50_000;
      let copy = new PaperAccount('p', 10_000, m, DEFAULT_EXECUTION, FULL_RULES);
      for (let i = 0; i < 400; i++) {
        for (const s of ['AAA', 'BBB']) m.set(s, Math.min(1e5, Math.max(0.01, m.prices.get(s)! * Math.exp(rng.range(-0.08, 0.08) * (rng.next() < 0.05 ? 6 : 1)))));
        m.advance(); a.processTick();
        const symbol = rng.pick(['AAA', 'BBB']), pos = a.position(symbol), px = m.quote(symbol).mid;
        const type = rng.pick(['market', 'market', 'market', 'limit', 'stop_loss', 'take_profit', 'trailing_stop'] as const);
        const side = rng.pick(['buy', 'sell'] as const);
        a.submit({
          clientOrderId: cid(), symbol, side, type, quantity: pos && rng.next() < 0.5 ? pos.quantity * rng.pick([0.5, 1]) : rng.range(0, 6000) / px,
          ...(type === 'market' && side === 'sell' && rng.next() < 0.5 ? { short: true as const } : {}), ...(type === 'market' && rng.next() < 0.4 ? { boost: rng.pick([2, 5, 10]) } : {}),
          ...(type === 'limit' ? { limitPrice: px * rng.range(0.9, 1.1) } : type === 'trailing_stop' ? { trailPct: rng.range(0.01, 0.2) } : { triggerPrice: px * rng.range(0.8, 1.2) }),
        });
        expect(a.checkInvariants(), `seed ${seed} step ${i}`).toEqual([]);
        copy = new PaperAccount('p', 10_000, m, DEFAULT_EXECUTION, FULL_RULES);
        copy.importState(JSON.parse(JSON.stringify(a.exportState())));
        expect(copy.equity()).toBeCloseTo(a.equity(), 8);
      }
      a.settle();
      expect(a.checkInvariants()).toEqual([]);
      expect(a.trades.some((t) => t.short) && a.trades.some((t) => t.boost)).toBe(true);
    }
  });
});

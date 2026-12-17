/**
 * Engine guarantees (0.3.1): execution model properties, exact fee arithmetic,
 * randomised order fuzzing against the accounting invariants, and the
 * "no future data" guarantee for historical replay (bots and fills included).
 */
import { describe, expect, it } from 'vitest';
import { PaperAccount } from '../src/core/trading/account';
import { impactFraction, simulateTakerFill } from '../src/core/trading/execution';
import { DEFAULT_EXECUTION, HISTORICAL_FEES, historicalMatchConfigFor, type MatchConfig } from '../src/core/config';
import { createRng } from '../src/core/rng';
import { LocalMatch, type MatchFormat } from '../src/core/match/match';
import { HistoricalMarketSession } from '../src/core/market/historical';
import type { Quote } from '../src/core/market/types';
import type { OrderRequest } from '../src/core/trading/types';
import { FakeMarket, cid } from './helpers';
import { fixtureTape } from './fixtures/binance';

const cfg = DEFAULT_EXECUTION;
const q = (mid: number, halfSpreadBps = 5, depth1Pct = 500_000): Quote => ({
  symbol: 'X', mid, bid: mid * (1 - halfSpreadBps / 1e4), ask: mid * (1 + halfSpreadBps / 1e4), halfSpreadBps, tickVolume: 50_000, depth1Pct, time: 0,
});

describe('execution model', () => {
  it('impact is zero for nothing, grows with size, and is concave (square-root law)', () => {
    expect(impactFraction(0, 1e6)).toBe(0);
    const a = impactFraction(10_000, 1e6), b = impactFraction(40_000, 1e6);
    expect(b).toBeGreaterThan(a);
    expect(b / a).toBeCloseTo(2, 10); // 4x size -> 2x impact
  });

  it('random quotes: buys never beat the ask, sells never beat the bid, slippage equals distance from mid', () => {
    const rng = createRng('exec-fuzz');
    for (let i = 0; i < 3_000; i++) {
      const quote = q(0.0001 + rng.next() * 90_000, 0.5 + rng.next() * 150, 1_000 + rng.next() * 5e7);
      const side = rng.next() < 0.5 ? 'buy' : 'sell';
      const qty = (rng.next() * 50_000) / quote.mid;
      const f = simulateTakerFill(quote, side, qty, cfg);
      expect(f.quantity).toBeLessThanOrEqual(qty + 1e-12);
      expect(f.quantity * quote.ask).toBeLessThanOrEqual(quote.depth1Pct * cfg.maxDepthMultiple * (1 + 1e-9));
      if (side === 'buy') expect(f.price).toBeGreaterThanOrEqual(quote.ask);
      else expect(f.price).toBeLessThanOrEqual(quote.bid);
      expect(f.slippageCost).toBeGreaterThanOrEqual(0);
      expect(f.slippageCost).toBeCloseTo(Math.abs(f.price - quote.mid) * f.quantity, 6);
    }
  });

  it('a protective worst price is never passed on average', () => {
    const rng = createRng('worst-price');
    for (let i = 0; i < 1_000; i++) {
      const quote = q(100, 2 + rng.next() * 20, 10_000 + rng.next() * 1e6);
      const worst = quote.ask * (1 + rng.next() * 0.02);
      const f = simulateTakerFill(quote, 'buy', 10 + rng.next() * 5_000, cfg, { worstPrice: worst });
      if (f.quantity > 0) expect(f.price).toBeLessThanOrEqual(worst * (1 + 1e-9));
    }
  });
});

describe('fees', () => {
  it('taker buy and sell fees are exactly rate x notional', () => {
    const m = new FakeMarket({ ETH: 3000 });
    const a = new PaperAccount('p', 10_000, m, cfg);
    const b = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    if (!b.ok) throw new Error(b.error);
    m.advance();
    const s = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'sell', type: 'market', quantity: 1 });
    if (!s.ok) throw new Error(s.error);
    for (const f of [...b.fills, ...s.fills]) {
      expect(f.liquidity).toBe('taker');
      expect(f.fee).toBeCloseTo(f.price * f.quantity * cfg.takerFeeRate, 10);
    }
    const t = a.trades[0];
    expect(t.fees).toBeCloseTo(b.fills[0].fee + s.fills[0].fee, 10);
    expect(t.netPnl).toBeCloseTo(s.fills[0].price - b.fills[0].price - t.fees, 8);
  });

  it('resting limit fills are maker fills at the limit price with the maker fee', () => {
    const m = new FakeMarket({ ETH: 3000 });
    const a = new PaperAccount('p', 10_000, m, cfg);
    a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'limit', quantity: 1, limitPrice: 2900 });
    m.set('ETH', 2850); m.advance(); a.processTick();
    const f = a.fills[0];
    expect(f.liquidity).toBe('maker');
    expect(f.price).toBe(2900);
    expect(f.slippageCost).toBe(0);
    expect(f.fee).toBeCloseTo(2900 * cfg.makerFeeRate, 10);
  });

  it('historical matches use the Binance VIP 0 schedule (0.1% maker and taker)', () => {
    expect(HISTORICAL_FEES).toEqual({ takerFeeRate: 0.001, makerFeeRate: 0.001 });
    const hc = historicalMatchConfigFor('standard');
    expect(hc.execution.takerFeeRate).toBe(0.001);
    expect(hc.execution.makerFeeRate).toBe(0.001);
  });
});

describe('randomised order fuzzing', () => {
  it('2,000 ticks of random orders keep every invariant, and settled cash equals capital plus trade P&L', () => {
    const rng = createRng('account-fuzz');
    const syms = ['BTC', 'ETH', 'DOGE'];
    const m = new FakeMarket({ BTC: 60_000, ETH: 3000, DOGE: 0.15 });
    m.depth1Pct = 200_000;
    const a = new PaperAccount('p', 10_000, m, cfg);
    let rejected = 0;
    for (let t = 0; t < 2_000; t++) {
      for (const s of syms) m.set(s, m.prices.get(s)! * Math.exp((rng.next() - 0.5) * 0.01));
      m.advance();
      a.processTick();
      if (rng.next() < 0.4) {
        const symbol = syms[Math.floor(rng.next() * syms.length)];
        const quote = m.quote(symbol);
        const held = a.position(symbol)?.quantity ?? 0;
        const r = rng.next();
        let req: OrderRequest;
        if (r < 0.35) req = { clientOrderId: cid(), symbol, side: 'buy', type: 'market', quantity: a.maxBuyQuantity(symbol) * rng.next() };
        else if (r < 0.55 && held > 0) req = { clientOrderId: cid(), symbol, side: 'sell', type: 'market', quantity: held * (0.2 + rng.next() * 0.8) };
        else if (r < 0.7) req = { clientOrderId: cid(), symbol, side: 'buy', type: 'limit', quantity: (a.cash * 0.3 * rng.next()) / quote.mid, limitPrice: quote.mid * (0.98 + rng.next() * 0.03) };
        else if (r < 0.8 && held > 0) req = { clientOrderId: cid(), symbol, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: quote.bid * (0.97 + rng.next() * 0.02) };
        else if (r < 0.9 && held > 0) req = { clientOrderId: cid(), symbol, side: 'sell', type: 'take_profit', quantity: held, triggerPrice: quote.bid * (1.005 + rng.next() * 0.02) };
        else {
          const open = a.openOrders();
          if (open.length) a.cancel(open[Math.floor(rng.next() * open.length)].id);
          continue;
        }
        if (!a.submit(req).ok) rejected++;
      }
      expect(a.cash).toBeGreaterThanOrEqual(-1e-6);
      if (t % 50 === 0) expect(a.checkInvariants()).toEqual([]);
    }
    a.settle();
    expect(a.checkInvariants()).toEqual([]);
    expect(a.openPositions()).toEqual([]);
    expect(a.trades.length).toBeGreaterThan(20);
    const pnl = a.trades.reduce((s, t) => s + t.netPnl, 0);
    expect(a.cash).toBeCloseTo(10_000 + pnl, 4);
    expect(rejected).toBeLessThan(a.trades.length * 3);
  });
});

describe('no future data in historical replay', () => {
  const DIVERGE_AT = 900; // session seconds
  const cfgFor = (): MatchConfig => ({ ...historicalMatchConfigFor('standard'), matchSeconds: 1800 / 8, acceleration: 8, prepSeconds: 0 });
  const factory = (tape: ReturnType<typeof fixtureTape>) => (c: MatchConfig) => new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration);
  const runMatch = (format: MatchFormat, path: (i: number) => number) => {
    const m = new LocalMatch({ seed: 'nofuture', format, config: cfgFor(), playerName: 'You', marketSource: { kind: 'historical', packId: 'fixture1' }, marketFactory: factory(fixtureTape({ sessionPath: path })) });
    m.update(1); // leave prep
    while (m.phase !== 'settled') m.update(500);
    return m;
  };
  const calm = () => 1;
  const crash = (i: number) => (i < DIVERGE_AT ? 1 : 0.6);
  const pump = (i: number) => (i < DIVERGE_AT ? 1 : 1.5);

  for (const format of ['solo', 'five'] as MatchFormat[]) {
    it(`${format}: every bot decision and fill before the divergence is identical whatever happens later`, () => {
      const runs = [runMatch(format, calm), runMatch(format, crash), runMatch(format, pump)];
      const s0 = runs[0].market;
      const divergeTick = s0.historyTicks - 1 + DIVERGE_AT / s0.config.tickSeconds;
      const before = (m: LocalMatch) => m.competitors.map((c) => c.account.fills.filter((f) => f.tick < divergeTick).map((f) => [f.orderId, f.side, f.quantity, f.price, f.fee]));
      const equity = (m: LocalMatch) => m.competitors.map((c) => c.equityCurve.slice(0, DIVERGE_AT / s0.config.tickSeconds));
      expect(before(runs[0]).flat().length).toBeGreaterThan(0);
      expect(before(runs[1])).toEqual(before(runs[0]));
      expect(before(runs[2])).toEqual(before(runs[0]));
      expect(equity(runs[1])).toEqual(equity(runs[0]));
      expect(equity(runs[2])).toEqual(equity(runs[0]));
      // ...and the futures really were different.
      const finals = (m: LocalMatch) => m.result!.competitors.map((c) => c.metrics.finalEquity);
      expect(finals(runs[1])).not.toEqual(finals(runs[2]));
    });
  }

  it('fills are priced from the quote at the moment of the order, never a later one', () => {
    const tape = fixtureTape({ sessionPath: (i) => 1 + i / 1800 });
    const c = cfgFor();
    const s = new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration);
    const a = new PaperAccount('p', 10_000, s, c.execution);
    for (let i = 0; i < 40; i++) s.advance();
    const quote = s.quote('ETH');
    const r = a.submit({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.5 });
    if (!r.ok) throw new Error(r.error);
    expect(r.fills[0].tick).toBe(s.tickIndex);
    expect(r.fills[0].time).toBe(quote.time);
    const fresh = simulateTakerFill(quote, 'buy', 0.5, c.execution);
    expect(r.fills[0].price).toBeCloseTo(fresh.price, 10);
  });
});

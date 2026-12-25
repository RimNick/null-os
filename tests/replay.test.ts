import { describe, expect, it } from 'vitest';
import { beats, buildClip, clipsOf, KEEP, playhead, pnlAt, priceAt, rankClips, samples, type ReplayClip } from '../src/core/scoring/replay';
import { customHistoricalMatchConfig, DEFAULT_CUSTOM_RULES, matchConfigFor, type MatchConfig } from '../src/core/config';
import { LocalMatch, type MatchMode } from '../src/core/match/match';
import { pilotOrderId } from '../src/core/match/pilot-share';
import { HistoricalMarketSession } from '../src/core/market/historical';
import { heldFor, honesty } from '../src/client/replay/draw';
import { postText } from '../src/client/replay/share';
import { fixtureTape } from './fixtures/binance';
import { cid } from './helpers';

const AT = '2026-12-24T06:00:00.000Z';
const start = (mode: MatchMode = 'casual', seed = 'replay') => { const m = new LocalMatch({ seed, format: 'solo', config: matchConfigFor('quick'), playerName: 'P', mode, twist: null }); m.skipPrep(); m.update(2000); return m; };
const real = () => {
  const config = customHistoricalMatchConfig({ ...DEFAULT_CUSTOM_RULES, minutes: 4, marketHours: 1, prepSeconds: 0 }), tape = fixtureTape({ seconds: 1800 + 3600 });
  const m = new LocalMatch({ seed: 'replay-real', format: 'solo', mode: 'custom', config, playerName: 'P', marketSource: { kind: 'historical', packId: 'f' }, marketFactory: (c: MatchConfig) => new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration) });
  m.skipPrep(); m.update(2000); return m;
};
type Req = Partial<Parameters<LocalMatch['submitOrder']>[0]>;
const go = (m: LocalMatch, o: Req) => expect(m.submitOrder({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.4, ...o } as never).ok).toBe(true);
const finish = (m: LocalMatch) => { while (m.phase !== 'settled') m.update(5000); return m.settle(); };

/** Every trade of a match as a clip, checked against the market it came from. */
function check(m: LocalMatch) {
  const r = finish(m), clips = r.player.trades.map((t) => buildClip(m, r, t, AT)!);
  expect(clips.length).toBeGreaterThan(0);
  clips.forEach((c, i) => {
    const t = r.player.trades[i], sell = c.fills[c.fills.length - 1].u;
    expect(c).toBeTruthy();
    expect(samples(c)).toBeLessThan(700);
    // The price in the clip is the market's price at the moments you bought and sold, within the spread.
    for (const f of c.fills) if (Number.isInteger(f.u)) expect(Math.abs(priceAt(c, f.u) / f.price - 1)).toBeLessThan(0.02);
    expect(pnlAt(c, sell)).toBeCloseTo(t.netPnl, 1);
    // Just before the sale it already stood close to that: no jump at the end but the spread and the fee.
    expect(Math.abs(pnlAt(c, sell - 1e-6) - t.netPnl)).toBeLessThan(0.03 * c.cost * (t.boost ?? 1) + 0.01);
    expect(c.fills[0].open).toBe(true); expect(c.fills[c.fills.length - 1].open).toBe(false);
  });
  return { r, clips };
}

describe('trade replays (0.3.57)', () => {
  it('cuts out plain, short and boosted trades, bought and sold in parts', () => {
    const m = start();
    go(m, {}); m.update(4000); go(m, { quantity: 0.2 }); m.update(4000); go(m, { side: 'sell', quantity: 0.3 }); m.update(4000); go(m, { side: 'sell', quantity: 0.3 });
    go(m, { side: 'sell', short: true, quantity: 0.5 }); m.update(9000); go(m, { side: 'buy', quantity: 0.5 });
    go(m, { symbol: 'BTC', quantity: 0.05, boost: 5 }); m.update(9000); go(m, { symbol: 'BTC', side: 'sell', quantity: 0.05 });
    const { clips } = check(m);
    expect(clips.map((c) => [c.short, c.boost, c.fills.length])).toEqual([[undefined, undefined, 4], [true, undefined, 2], [undefined, 5, 2]]);
  });

  it('works on real history, where candles are stamped a tick earlier', () => {
    const m = real();
    go(m, { quantity: 1 }); m.update(30_000); go(m, { quantity: 1, side: 'sell' }); m.update(5000); go(m, { quantity: 1 });
    const { clips } = check(m);
    for (const c of clips) {
      expect(c.market).toBe('historical');
      expect(honesty(c)).toMatch(/no real money.*estimated/i);
      expect(Math.abs(priceAt(c, c.fills[0].u) / c.fills[0].price - 1)).toBeLessThan(0.004);
    }
  });

  it('plays forwards only, through the buy and the sale', () => {
    const m = start(); go(m, {}); m.update(20_000); go(m, { side: 'sell' });
    const [c] = check(m).clips, b = beats(c);
    let was = -1;
    for (let t = 0; t <= b.end; t += 1 / 60) { const u = playhead(c, t); expect(u).toBeGreaterThanOrEqual(was - 1e-9); was = u; }
    expect(playhead(c, b.buy)).toBeCloseTo(c.fills[0].u, 6);
    expect(playhead(c, b.sell)).toBeCloseTo(c.fills[c.fills.length - 1].u, 6);
    expect(playhead(c, b.end)).toBeLessThanOrEqual(samples(c) - 1);
    expect(b.end).toBeLessThan(14);
  });

  it('keeps every winner, of a match you left too, and marks what the Autopilot opened', () => {
    const m = start('casual', 'replay-win'); ['BTC', 'ETH', 'SOL', 'DOGE'].forEach((symbol, i) => go(m, { symbol, quantity: 1000 / m.market.quote(symbol).ask, ...(i % 2 ? { side: 'sell' as const, short: true as const } : {}) }));
    const r = finish(m), won = r.player.trades.filter((t) => t.netPnl > 0);
    expect(won.length).toBeGreaterThan(0);
    expect(clipsOf(m, { ...r, autopilot: ['X'], forfeited: true }, AT)).toHaveLength(won.length);
    expect(clipsOf(m, r, AT).some((c) => c.pilot)).toBe(false);
    const { symbol } = won[0], order = m.player.account.orders.find((o) => o.symbol === symbol)!;
    order.clientOrderId = pilotOrderId(m.player.id, 1);
    const clips = clipsOf(m, r, AT);
    expect(clips.filter((c) => c.pilot).map((c) => c.symbol)).toEqual([symbol]);
    for (const c of clips) expect(/Autopilot/.test(postText(c))).toBe(!!c.pilot);
  });

  it('ranks by share of the starting money, once each, and stays small', () => {
    const c = (id: string, pnl: number, capital = 10_000) => ({ id, pnl, capital, at: AT }) as ReplayClip;
    expect(rankClips([c('million', 5000, 1_000_000), c('a', 300), c('b', 900), c('a', 300)]).map((x) => x.id)).toEqual(['b', 'a', 'million']);
    expect(rankClips(Array.from({ length: 40 }, (_, i) => c(`c${i}`, i)))).toHaveLength(KEEP);
    const m = start(); go(m, {}); const [clip] = check(m).clips;
    expect(JSON.stringify(clip).length * KEEP).toBeLessThan(400_000);
  });

  it('says it is paper money wherever it goes', () => {
    const c = { pnl: 412.5, ret: 0.0825, symbol: 'SOL', market: 'synthetic', heldMs: 2_000_000, speed: 8 } as ReplayClip;
    expect(postText(c)).toBe('+$412.50 (+8.3%) on SOL in NULL. Paper trading, no real money.');
    expect(honesty(c)).toBe('Paper trading, no real money. Simulated market.');
    expect(heldFor(c)).toBe('4:10 minutes');
  });
});

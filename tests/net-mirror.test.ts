import { describe, expect, it } from 'vitest';
import { HistoricalMarketSession } from '../src/core/market/historical';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse } from '../src/core/market/assets';
import { historicalMatchConfigFor, matchConfigFor, type MatchConfig } from '../src/core/config';
import { MirrorMarketSession } from '../src/core/net/mirror';
import { encodeBars, encodeFrame } from '../src/core/net/frames';
import { packFrame, unpackFrame } from '../src/core/net/protocol';
import { b64ToF32, type MarketInit } from '../src/core/net/protocol';
import type { MarketSession } from '../src/core/market/marketSession';
import { PaperAccount } from '../src/core/trading/account';
import { fixtureTape } from './fixtures/binance';

const initOf = (m: MarketSession): MarketInit => ({ kind: m.kind, provenance: m.provenance, assets: m.assets, historyTicks: m.historyTicks, sessionTicks: m.sessionTicks, totalTicks: m.totalTicks, sessionOpenTime: m.sessionOpenTime, marketConfig: m.config });

function check(server: MarketSession, steps: number) {
  const first = encodeBars(server, 0);
  const mirror = new MirrorMarketSession(JSON.parse(JSON.stringify(initOf(server))), server.tickIndex, unpackFrame(packFrame(encodeFrame(server))));
  mirror.applyBars(first.barsFrom, b64ToF32(first.bars));
  for (let k = 0; k < steps; k++) {
    server.advance();
    mirror.applyFrame(server.tickIndex, unpackFrame(packFrame(encodeFrame(server))));
  }
  expect(mirror.tickIndex).toBe(server.tickIndex);
  expect(mirror.now).toBe(server.now);
  for (const a of server.assets.slice(0, 12)) {
    const q = server.quote(a.symbol), mq = mirror.quote(a.symbol);
    expect(mq.bid).toBe(q.bid); expect(mq.ask).toBe(q.ask); expect(mq.tickVolume).toBe(q.tickVolume); expect(mq.depth1Pct).toBe(q.depth1Pct);
    const ms = mirror.stats(a.symbol), ss = server.stats(a.symbol);
    expect(ms.price).toBe(ss.price);
    for (const k of ['changeSession', 'change1h', 'volatility1h'] as const) expect(ms[k]).toBeCloseTo(ss[k], 6);
    for (const k of ['volume24h', 'marketCap', 'halfSpreadBps'] as const) expect(ss[k] === 0 ? ms[k] : ms[k] / ss[k]).toBeCloseTo(ss[k] === 0 ? 0 : 1, 6);
    for (const tf of [server.config.tickSeconds, 60, 300, 900]) {
      const sc = server.candles(a.symbol, tf, 50), mc = mirror.candles(a.symbol, tf, 50);
      expect(mc.length).toBe(sc.length);
      mc.forEach((c, i) => {
        expect(c.time).toBe(sc[i].time);
        expect(c.close / sc[i].close).toBeCloseTo(1, 6);
        expect(c.high / sc[i].high).toBeCloseTo(1, 5);
        expect(c.low / sc[i].low).toBeCloseTo(1, 5);
      });
    }
    const rp = server.recentPrices(a.symbol, 30), mp = mirror.recentPrices(a.symbol, 30);
    expect(mp.length).toBe(rp.length);
  }
  return mirror;
}

describe('MirrorMarketSession (online client market)', () => {
  it('reproduces a synthetic session from streamed frames', () => {
    const cfg = matchConfigFor('quick');
    const s = new SimulatedMarketSession('mirror-test', buildUniverse(), cfg.market, cfg.execution);
    check(s, 400);
  });

  it('reproduces a historical session from streamed frames', () => {
    const base = historicalMatchConfigFor('standard');
    const cfg: MatchConfig = { ...base, matchSeconds: 1800 / 8, acceleration: 8 };
    const s = new HistoricalMarketSession(fixtureTape(), cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration);
    check(s, 200);
  });

  it('asks for older history once and accepts it', () => {
    const cfg = matchConfigFor('quick');
    const s = new SimulatedMarketSession('mirror-hist', buildUniverse(), cfg.market, cfg.execution);
    const mirror = new MirrorMarketSession(initOf(s), s.tickIndex, unpackFrame(packFrame(encodeFrame(s))));
    const asked: string[] = [];
    mirror.onNeedHistory = (sym) => asked.push(sym);
    mirror.candles('BTC', 60, 100);
    mirror.candles('BTC', 60, 100);
    expect(asked).toEqual(['BTC']);
    const h = encodeBars(s, 0, ['BTC']);
    mirror.applyBars(h.barsFrom, b64ToF32(h.bars), ['BTC']);
    expect(mirror.candles('BTC', 60, 100).length).toBe(s.candles('BTC', 60, 100).length);
  });

  it('a mirrored account previews market orders exactly like the server account', () => {
    const cfg = matchConfigFor('quick');
    const s = new SimulatedMarketSession('mirror-acct', buildUniverse(), cfg.market, cfg.execution);
    for (let i = 0; i < 5; i++) s.advance();
    const server = new PaperAccount('p', 10_000, s, cfg.execution);
    const mirror = new MirrorMarketSession(initOf(s), s.tickIndex, unpackFrame(packFrame(encodeFrame(s))));
    const client = new PaperAccount('p', 10_000, mirror, cfg.execution);
    const req = { clientOrderId: 'a1', symbol: 'ETH', side: 'buy' as const, type: 'market' as const, quantity: 1 };
    const predicted = client.submit(req);
    const actual = server.submit(req);
    expect(predicted).toEqual(actual);
    client.importState(JSON.parse(JSON.stringify(server.exportState())));
    expect(client.equity()).toBe(server.equity());
    expect(client.checkInvariants()).toEqual([]);
    expect(client.submit(req).ok).toBe(false); // duplicate protection survives the import
  });
});

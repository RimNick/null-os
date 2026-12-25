import { describe, expect, it } from 'vitest';
import { Room } from '../server/room';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import type { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { buildClip, clipsOf, pnlAt, priceAt, samples } from '../src/core/scoring/replay';
import { fixtureTape } from './fixtures/binance';
import { cid } from './helpers';

const AT = '2026-12-25T06:00:00.000Z';
type Said = { t: string; req?: unknown; symbol?: string; choice?: unknown };

/** An online match between a real room and the client's view of it. Everything crosses as JSON, and answers come late, as on a real line. */
function online(mode: 'casual' | 'ranked', seed: string, real = false) {
  const on = new Map<string, Array<(m: ServerMsg) => void>>(), late: Array<() => void> = [];
  let remote: RemoteMatch | null = null;
  const tell = (msg: ServerMsg) => { for (const f of on.get(msg.t) ?? []) f(msg); };
  const room = new Room({ id: seed, format: 'solo', preset: 'quick', seed, ...(real ? { historical: { packId: 'f', tape: fixtureTape({ seconds: 4 * 3600 }) } } : {}), loopMs: 50, mode, humans: [{ playerId: 'a', name: 'A', seasonBank: 0 }],
    onSettled: (_r, [r]) => tell(JSON.parse(JSON.stringify({ t: 'result', result: r.result, curves: r.curves, bank: { seasonId: 's', net: 0 }, profit: r.profit }))) });
  const net = {
    name: 'A', online: true, onStatus: () => () => {},
    on: (t: string, f: (m: ServerMsg) => void) => { on.set(t, [...(on.get(t) ?? []), f]); return () => {}; },
    send: (c: Said) => {
      if (c.t === 'order') { const r = room.order('a', JSON.parse(JSON.stringify(c.req))); expect(r.error ?? 'ok').toBe('ok'); }
      else if (c.t === 'history') late.push(() => room.history('a', c.symbol));
      else if (c.t === 'autopilot') expect(room.autopilot('a', c.choice)).toBeNull();
    },
  } as unknown as NetClient;
  const connect = () => room.attach('a', (raw) => { const msg = JSON.parse(JSON.stringify(raw)) as ServerMsg; if (msg.t === 'matchStart' && !remote) remote = new RemoteMatch(net, msg); else tell(msg); });
  connect(); room.ready('a');
  const run = (loops: number) => { for (let i = 0; i < loops && remote!.phase !== 'settled'; i++) { room.loop(1000); for (const f of late.splice(0)) f(); } };
  run(6);
  const m = remote! as RemoteMatch;
  return { m, run, connect, drop: () => room.detach('a') };
}
const order = (m: RemoteMatch, symbol: string, o: object = {}) => expect(m.submitOrder({ clientOrderId: cid(), symbol, side: 'buy', type: 'market', quantity: 700 / m.market.quote(symbol).ask, ...o }).ok).toBe(true);
function check(m: RemoteMatch) {
  const r = m.settle(), clips = r.player.trades.map((t) => ({ t, c: buildClip(m, r, t, AT)! }));
  for (const { t, c } of clips) {
    expect(c, `${t.symbol} closed by ${t.closedBy}`).toBeTruthy();
    const sell = c.fills[c.fills.length - 1];
    expect(sell.open).toBe(false);
    expect(sell.price / priceAt(c, sell.u)).toBeCloseTo(1, 1);
    expect(sell.u).toBeLessThanOrEqual(samples(c));
    expect(Math.abs(pnlAt(c, sell.u - 1e-6) - t.netPnl)).toBeLessThan(0.05 * c.cost * (t.boost ?? 1) + 0.01);
  }
  expect(clipsOf(m, r, AT)).toHaveLength(Math.min(5, r.player.trades.filter((t) => t.netPnl > 0).length));
  return { r, clips: clips.map((x) => x.c) };
}

describe('replays of online matches', () => {
  it.each(['casual', 'ranked'] as const)('%s: trades you sold and trades still open at the end', (mode) => {
    const { m, run } = online(mode, `replay-${mode}`);
    for (const s of ['BTC', 'ETH', 'SOL']) order(m, s);
    if (mode === 'casual') { order(m, 'XRP', { side: 'sell', short: true }); order(m, 'ADA', { boost: 5 }); }
    run(30);
    order(m, 'BTC', { side: 'sell', quantity: m.player.account.position('BTC')!.quantity });
    order(m, 'ETH', { side: 'sell', quantity: m.player.account.position('ETH')!.quantity / 2 });
    run(5000);
    const { r } = check(m);
    expect(r.player.trades.filter((t) => t.closedBy === 'settlement').length).toBeGreaterThan(1);
    expect(r.player.trades).toHaveLength(mode === 'casual' ? 5 : 3);
  }, 60_000);

  it('real price history, as the official server plays it', () => {
    const { m, run } = online('casual', 'replay-real', true);
    const [a, b] = m.market.assets.map((x) => x.symbol);
    order(m, a); order(m, b); run(30);
    order(m, a, { side: 'sell', quantity: m.player.account.position(a)!.quantity });
    run(5000);
    const { clips } = check(m);
    expect(clips.map((c) => c.market)).toEqual(['historical', 'historical']);
  }, 60_000);

  it('Casual with the Autopilot: its trades are marked, yours are not', () => {
    const { m, run } = online('casual', 'replay-pilot');
    order(m, 'BTC');
    m.setAutopilot('speculative');
    run(5000);
    const { r, clips } = check(m);
    expect(r.autopilot).toHaveLength(1);
    expect(clips.some((c) => c.pilot)).toBe(true);
    expect(clips.some((c) => c.symbol === 'BTC' && !c.pilot)).toBe(true);
  }, 60_000);

  it('a lost connection late in the match does not cost the earlier trades', () => {
    const { m, run, connect, drop } = online('casual', 'replay-drop');
    order(m, 'ETH'); run(20); order(m, 'ETH', { side: 'sell', quantity: m.player.account.position('ETH')!.quantity });
    while (m.market.sessionTick < 1100) run(1);
    drop(); const at = m.market.tickIndex; for (let i = 0; i < 5; i++) run(1); expect(m.market.tickIndex).toBe(at); connect();
    run(5000);
    expect(check(m).clips).toHaveLength(1);
  }, 60_000);
});

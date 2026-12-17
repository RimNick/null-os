import { describe, expect, it } from 'vitest';
import { Room, checkOrderShape, humanSeatOrder } from '../server/room';
import { subsetTape } from '../server/markets';
import { b64ToF32, BAR_STRIDE, type ServerMsg } from '../src/core/net/protocol';
import { fixtureTape } from './fixtures/binance';
import type { MatchResult } from '../src/core/match/match';
import { historicalMatchConfigFor } from '../src/core/config';

type Out = { msgs: ServerMsg[] };
function run(room: Room, players: string[]) {
  const outs = new Map<string, Out>();
  for (const p of players) { const o: Out = { msgs: [] }; outs.set(p, o); room.attach(p, (m) => o.msgs.push(m)); }
  return outs;
}

describe('server room (authoritative match)', () => {
  it('seats humans on different teams first, fills the rest with bots, and gives teammates the same team result', () => {
    expect(humanSeatOrder('duo').slice(0, 4)).toEqual(['player', 'c1-0', 'c2-0', 'c3-0']);
    let settled: Array<{ playerId: string; result: MatchResult; profit: number }> = [];
    const humans = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ playerId: id, name: id.toUpperCase(), seasonBank: 0 }));
    const room = new Room({ id: 't1', format: 'duo', preset: 'quick', humans, seed: 'room-duo', loopMs: 50, onSettled: (_r, res) => { settled = res; } });
    const outs = run(room, humans.map((h) => h.playerId));
    const comps = room.match.competitors;
    expect(comps.filter((c) => !c.isBot).length).toBe(5);
    expect(comps.filter((c) => c.isBot).length).toBe(3);
    expect(new Set(comps.map((c) => c.name)).size).toBe(8);
    // Everyone is ready -> prep ends; then trade and run to settlement fast.
    for (const h of humans) room.ready(h.playerId);
    expect(room.match.phase).toBe('live');
    room.loop(2000);
    const r1 = room.order('a', { clientOrderId: 'x1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 });
    expect(r1.ok).toBe(true);
    expect(room.order('b', { clientOrderId: 'x2', symbol: 'BTC', side: 'sell', type: 'market', quantity: 1 }).ok).toBe(false);
    expect(room.order('zzz', { clientOrderId: 'x3', symbol: 'BTC', side: 'buy', type: 'market', quantity: 1 }).ok).toBe(false);
    for (let i = 0; i < 200 && !room.finished; i++) room.loop(1000);
    expect(room.finished).toBe(true);
    expect(settled.length).toBe(5);
    // 'a' (team 0) and 'e' (team 0, second slot) share a team placement.
    const ra = settled.find((s) => s.playerId === 'a')!.result, re = settled.find((s) => s.playerId === 'e')!.result;
    expect(ra.player.teamPlacement).toBe(re.player.teamPlacement);
    expect(ra.victory).toBe(re.victory);
    // Each client got ticks, its own account, and never a tick beyond the server's clock.
    for (const [, o] of outs) {
      const ticks = o.msgs.filter((m) => m.t === 'tick') as Array<Extract<ServerMsg, { t: 'tick' }>>;
      expect(ticks.length).toBeGreaterThan(100);
      for (let i = 1; i < ticks.length; i++) expect(ticks[i].tickIndex).toBe(ticks[i - 1].tickIndex + 1);
    }
    const aAccounts = outs.get('a')!.msgs.filter((m) => m.t === 'accountDelta') as Array<Extract<ServerMsg, { t: 'accountDelta' }>>;
    expect(aAccounts.some((m) => m.delta.fills.length > 0)).toBe(true);
    // Account messages only ever carry the owner's account ('b' never traded successfully).
    expect(outs.get('b')!.msgs.filter((m) => m.t === 'accountDelta').every((m) => (m as Extract<ServerMsg, { t: 'accountDelta' }>).delta.fills.length === 0)).toBe(true);
  });

  it('runs an online 1v1 between two humans: one winner, no bots', () => {
    let settled: Array<{ playerId: string; result: MatchResult; profit: number }> = [];
    const humans = [{ playerId: 'p', name: 'P', seasonBank: 0 }, { playerId: 'q', name: 'Q', seasonBank: 0 }];
    const room = new Room({ id: 't-duel', format: 'duel', preset: 'quick', humans, seed: 'room-duel', loopMs: 50, onSettled: (_r, res) => { settled = res; } });
    run(room, ['p', 'q']);
    expect(room.match.competitors.length).toBe(2);
    expect(room.match.competitors.every((c) => !c.isBot)).toBe(true);
    room.ready('p'); room.ready('q');
    room.loop(2000);
    expect(room.order('p', { clientOrderId: 'd1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.02 }).ok).toBe(true);
    for (let i = 0; i < 200 && !room.finished; i++) room.loop(1000);
    expect(settled.length).toBe(2);
    expect(settled.filter((s) => s.result.victory).length).toBe(1);
    expect(settled.map((s) => s.result.player.placement).sort()).toEqual([1, 2]);
  });

  it('runs an online historical match from a pack and never sends bars past the revealed tick', () => {
    const tape = fixtureTape();
    // The fixture tape covers 30 market minutes; shorten the match to fit it.
    const config = { ...historicalMatchConfigFor('standard'), matchSeconds: 1800 / 8, prepSeconds: 5 };
    const room = new Room({ id: 't2', format: 'solo', preset: 'standard', humans: [{ playerId: 'h', name: 'H', seasonBank: 0 }], seed: 'room-hist', historical: { packId: 'fixture', tape }, config, loopMs: 50, onSettled: () => {} });
    const out = run(room, ['h']).get('h')!;
    const start = out.msgs.find((m) => m.t === 'matchStart') as Extract<ServerMsg, { t: 'matchStart' }>;
    expect(start.market.kind).toBe('historical');
    const n = b64ToF32(start.bars).length / BAR_STRIDE / start.market.assets.length;
    expect(start.barsFrom + n - 1).toBe(start.tickIndex);
    expect(start.tickIndex).toBe(start.market.historyTicks - 1);
    // Nothing from the sealed provenance (real date) is in the start message.
    expect(JSON.stringify(start)).not.toMatch(/"dates"|"window"/);
    room.ready('h');
    room.loop(5000);
    room.history('h', 'BTC');
    const hist = out.msgs.find((m) => m.t === 'history') as Extract<ServerMsg, { t: 'history' }>;
    const hn = b64ToF32(hist.bars).length / BAR_STRIDE;
    expect(hist.barsFrom + hn - 1).toBe(room.match.market.tickIndex);
  });

  it('keeps only the most traded assets by pre-session volume', () => {
    const tape = fixtureTape();
    const sub = subsetTape(tape, 2);
    expect(sub.header.assets.length).toBe(2);
    expect(sub.header.assets.some((a) => a.symbol === 'BTC')).toBe(true);
  });

  it('rejects malformed orders before they reach the engine', () => {
    expect(checkOrderShape(null)).toBeTruthy();
    expect(checkOrderShape({ clientOrderId: 'a', symbol: 'BTC', side: 'buy', type: 'market', quantity: Infinity })).toBeTruthy();
    expect(checkOrderShape({ clientOrderId: 'a', symbol: 'BTC', side: 'short', type: 'market', quantity: 1 })).toBeTruthy();
    expect(checkOrderShape({ clientOrderId: 'a', symbol: 'BTC', side: 'buy', type: 'market', quantity: 1, leverage: 10 })).toBeTruthy();
    expect(checkOrderShape({ clientOrderId: 'a', symbol: 'BTC', side: 'buy', type: 'limit', quantity: 1, limitPrice: 10 })).toBeNull();
  });
});

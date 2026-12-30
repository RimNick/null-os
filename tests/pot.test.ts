import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { matchConfigFor, withModeRules } from '../src/core/config';
import { bankedProfit, LocalMatch } from '../src/core/match/match';
import { canStake, POT_RULES, potOf, STAKES } from '../src/core/match/pot';
import type { ServerMsg } from '../src/core/net/protocol';
import { NetClient } from '../src/client/net/connection';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import { startServer } from '../server/index';
import { Room, type SeatResult } from '../server/room';
import { PlayerStore } from '../server/store';

const config = () => withModeRules(matchConfigFor('winner'), 'winner');
const start = (seed: string, stake = 1_000) => { const m = new LocalMatch({ seed, format: 'solo', mode: 'winner', stake, config: config(), playerName: 'Me' }); m.skipPrep(); return m; };
const buy = (m: LocalMatch, id: string, symbol: string, quantity = 0.01) => m.submitOrder({ clientOrderId: id, symbol, side: 'buy', type: 'market', quantity });

describe('the pot', () => {
  it('counts players in full and bots at a quarter', () => {
    expect(potOf(1_000, 8, 0)).toEqual({ stake: 1_000, size: 8_000 });
    expect(potOf(1_000, 1, 7)).toEqual({ stake: 1_000, size: 2_750 });
    expect(canStake(999.99, 1_000)).toBe(false);
    expect(canStake(1_000, 1_000)).toBe(true);
  });

  it('the winner keeps their money and takes all the other money; the others lose the stake', () => {
    for (let i = 0; i < 6; i++) {
      const m = start(`pot-${i}`);
      buy(m, 'a', 'BTC'); buy(m, 'b', 'ETH'); buy(m, 'c', 'SOL', 1);
      m.update(1e9);
      const all = m.competitors.map((c) => m.resultFor(c.id));
      expect(all.filter((r) => r.victory)).toHaveLength(1);
      for (const r of all) {
        const others = r.competitors.filter((c) => c.id !== r.player.id).reduce((a, c) => a + c.metrics.finalEquity * (c.isBot ? 0.25 : 1), 0);
        const own = r.player.metrics.finalEquity * (r.player.isBot ? 0.25 : 1);
        if (r.player.placement === 1) expect(bankedProfit(r)).toBeCloseTo(own + others - 1_000, 1); else expect(bankedProfit(r)).toBe(-1_000);
        expect(r.victory).toBe(r.player.placement === 1);
        expect(r.player.lp.total).toBe(0);
      }
    }
  });

  it('sitting in cash cannot win, even with the most money', () => {
    const m = start('idle');
    for (const c of m.competitors) if (c.isBot) c.strategy = undefined;
    const active = m.competitors[3];
    for (const [i, s] of ['BTC', 'ETH', 'SOL'].entries()) active.account.submit({ clientOrderId: `x${i}`, symbol: s, side: 'buy', type: 'market', quantity: s === 'SOL' ? 1 : 0.01 }); // SOL is cheap: 0.01 is under the smallest order
    active.account.cash -= 500; // clearly behind on money
    m.update(1e9);
    const r = m.result!;
    expect(r.competitors.find((c) => c.placement === 1)!.id).toBe(active.id);
    expect(r.pot!.net).toBe(-1_000);
  });

  it('leaving loses the stake, and no Autopilot is allowed', () => {
    const m = start('leave');
    expect(m.setAutopilot('null_alpha' as never)).toBe(false);
    expect(m.rules.boosts).toContain(20);
    const r = m.forfeit();
    expect(r.pot!.net).toBe(-1_000);
    expect(r.victory).toBe(false);
  });

  it('everyone trades with the stake', () => {
    for (const stake of STAKES) {
      const m = start('money', stake);
      expect(m.competitors.map((c) => c.account.cash)).toEqual(Array(8).fill(stake));
      m.update(1e9);
      expect(m.result!.player.metrics).toMatchObject({ startingCapital: stake, finalEquity: stake });
      for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
    }
  });

  it('a room pays exactly one player, whoever left included in the pot', () => {
    let settled: SeatResult[] = [];
    const humans = ['a', 'b', 'c'].map((id) => ({ playerId: id, name: id.toUpperCase(), seasonBank: 5_000 }));
    const room = new Room({ id: 'p', format: 'solo', preset: 'winner', mode: 'winner', stake: 5_000, humans, seed: 'room-pot', loopMs: 50, onSettled: (_r, res) => { settled = res; } });
    const got: ServerMsg[] = [];
    room.attach('a', (m) => got.push(m));
    const pot = { stake: 5_000, size: 5_000 * 3 + 5 * 1_250 };
    expect(got.find((m) => m.t === 'matchStart')).toMatchObject({ mode: 'winner', pot, config: { startingCapital: 5_000 } });
    expect(room.autopilot('a', null)).toMatch(/Winner Takes All/);
    room.loop(31_000);
    const gone = room.leave('c')!;
    expect(gone.profit).toBe(-5_000);
    expect(room.leavers).toEqual(['c']);
    room.loop(1e9);
    expect(settled.map((s) => s.playerId)).toEqual(['a', 'b']);
    for (const s of settled) expect(s.profit).toBe(s.result.player.placement === 1 ? s.result.pot!.size - 5_000 : -5_000);
    // All of it was in cash for the humans; what the one who left had is still in the pot.
    expect(settled[0].result.pot!.size).toBeCloseTo(15_000 + settled[0].result.competitors.filter((c) => c.isBot).reduce((a, c) => a + c.metrics.finalEquity / 4, 0), 1);
  });
});

const dirs: string[] = [];
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'null-pot-')); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

it('the same two players meet for a pot a few times a day at most', () => {
  const s = new PlayerStore(dir(), 's0');
  const [a, b, c] = ['A', 'B', 'C'].map((n) => s.create(n).player.id);
  for (let i = 0; i < POT_RULES.sameRivalPerDay; i++) { expect(s.mayMeetForPot(a, b, 1_000)).toBe(true); s.metForPot([a, b], 1_000); }
  expect(s.mayMeetForPot(a, b, 2_000)).toBe(false);
  expect(s.mayMeetForPot(b, a, 2_000)).toBe(false);
  expect(s.mayMeetForPot(a, c, 2_000)).toBe(true);
  expect(s.mayMeetForPot(a, b, 1_000 + 86_400_000)).toBe(true);
  s.flush();
});

describe('on the server', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const start = (speed: string) => startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir(), QUEUE_WAIT_SECONDS: '0.5', ACCEPT_SECONDS: '5', TIME_SCALE: speed, ACCOUNTS: 'optional' }, () => {});
  beforeAll(async () => { srv = await start('60'); });
  afterAll(async () => { await srv?.close(); });
  const until = async (ok: () => boolean, what: string) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > 25_000) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 20)); } };
  type C = { net: NetClient; found: Array<Extract<ServerMsg, { t: 'matchFound' }>>; result: Extract<ServerMsg, { t: 'result' }> | null; match: RemoteMatch | null; reason: string; id: string };
  const client = async (name: string, bank: number): Promise<C> => {
    const c: C = { net: new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name, rank: 'Silver' }), found: [], result: null, match: null, reason: '', id: '' };
    c.net.on('matchFound', (m) => { c.found.push(m); c.net.send({ t: 'accept', matchId: m.matchId }); });
    c.net.on('matchStart', (m) => { if (c.match?.matchId !== m.matchId) c.match = new RemoteMatch(c.net, m); c.match!.skipPrep(); });
    c.net.on('result', (m) => { c.result = m; });
    c.net.on('queue', (m) => { if (m.state === 'idle' && m.reason) c.reason = m.reason; });
    c.net.connect();
    await until(() => c.net.online, 'welcome');
    c.id = srv.hub.store.all().find((p) => p.name === name)!.id;
    if (bank) srv.hub.store.adjustBank(c.id, bank, 'test');
    return c;
  };
  const enter = (c: C, stake: number = STAKES[0]) => c.net.send({ t: 'queue', format: 'solo', preset: 'winner', mode: 'winner', stake });
  const bankOf = (c: C) => srv.hub.store.get(c.id)!.season.bank;

  it('refuses a stake the bank cannot cover, and made-up stakes', async () => {
    const poor = await client('Poor', 500);
    enter(poor); await until(() => /You need \$1,000/.test(poor.reason), 'refusal');
    srv.hub.store.adjustBank(poor.id, 9_000, 'test');
    poor.net.send({ t: 'queue', format: 'solo', preset: 'winner', mode: 'winner', stake: 1 });
    await until(() => /Pick one/.test(poor.reason), 'made-up stake');
    poor.net.disconnect();
  });

  it('two players: the banks move by the pot, there is no rematch, and a player who drops still pays', async () => {
    const a = await client('Ann', 2_000), b = await client('Bo', 2_000);
    enter(a); enter(b);
    await until(() => !!a.match && !!b.match, 'match');
    expect(a.found[0].pot).toEqual(potOf(1_000, 2, 6));
    expect(a.match!.pot).toMatchObject({ stake: 1_000 });
    expect(a.match!.pot!.size).toBeGreaterThan(2_000);
    expect(a.match!.autopilotAllowed).toBe(false);
    b.net.disconnect();
    await until(() => !!a.result, 'result');
    expect(a.result!.rematch).toBeUndefined();
    const size = a.result!.result.pot!.size;
    expect(a.result!.profit).toBe(a.result!.result.player.placement === 1 ? size - 1_000 : -1_000);
    expect(bankOf(a)).toBe(2_000 + a.result!.profit);
    expect([1_000, 1_000 + size]).toContain(bankOf(b));
    expect(srv.hub.store.get(a.id)!.history![0]).toMatchObject({ mode: 'winner', profit: a.result!.profit });
    expect(srv.hub.store.mayMeetForPot(a.id, b.id)).toBe(true);
    a.net.disconnect();
  }, 40_000);

  it('rivals over the daily limit get separate matches, and a called-off match returns a leaver their stake', async () => {
    // At 60 times speed a match is over in 10 seconds, and on a busy computer that can be before this test calls it off.
    await srv.close(); srv = await start('1');
    const a = await client('Cy', 5_000), b = await client('Di', 5_000);
    for (let i = 0; i < POT_RULES.sameRivalPerDay; i++) srv.hub.store.metForPot([a.id, b.id]);
    enter(a); enter(b);
    await until(() => !!a.match && !!b.match, 'both matches');
    expect(a.match!.matchId).not.toBe(b.match!.matchId);
    a.net.send({ t: 'leave' });
    await until(() => !!a.result, 'left');
    expect(bankOf(a)).toBe(4_000);
    b.net.disconnect();
    // Two in one room, one leaves, then the match is called off.
    const c = await client('Ed', 3_000), d = await client('Flo', 3_000);
    enter(c); enter(d);
    await until(() => !!c.match && !!d.match, 'shared match');
    c.net.send({ t: 'leave' });
    await until(() => !!c.result, 'c left');
    expect(bankOf(c)).toBe(2_000);
    expect(srv.hub.endRoom(d.match!.matchId, 'cancel', 'test')).toBe(true);
    expect([bankOf(c), bankOf(d)]).toEqual([3_000, 3_000]);
    c.net.disconnect(); d.net.disconnect(); a.net.disconnect();
  }, 40_000);
});

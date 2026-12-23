import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import { LocalMatch } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import type { MatchStart, QueueMode, ServerMsg } from '../src/core/net/protocol';

let srv: Awaited<ReturnType<typeof startServer>>;
async function until(cond: () => boolean, what: string, ms = 15_000) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 20)); }
}
beforeAll(async () => {
  srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-rematch-')), QUEUE_WAIT_SECONDS: '0.5', ACCEPT_SECONDS: '3', SEASON_ID: 's0', ACCOUNTS: 'optional' }, () => {});
});
afterAll(async () => { await srv?.close(); });

async function player(name: string) {
  const net = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name });
  const s = { net, starts: [] as MatchStart[], results: [] as Array<Extract<ServerMsg, { t: 'result' }>>, offers: [] as Array<Extract<ServerMsg, { t: 'rematch' }>>, searching: 0 };
  net.on('matchFound', (m) => { net.send({ t: 'accept', matchId: m.matchId }); });
  net.on('matchStart', (m) => { s.starts.push(m); });
  net.on('result', (m) => { s.results.push(m); });
  net.on('rematch', (m) => { s.offers.push(m); });
  net.on('queue', (m) => { if (m.state === 'searching') s.searching++; });
  net.connect();
  await until(() => net.online, 'welcome');
  return s;
}
type P = Awaited<ReturnType<typeof player>>;
/** Everyone queues, the match starts and is ended at once by the server; returns its id. */
async function playOne(ps: P[], mode: QueueMode) {
  for (const p of ps) p.net.send({ t: 'queue', format: 'solo', preset: 'quick', mode });
  await until(() => ps.every((p) => p.starts.length === 1), 'match start');
  expect(new Set(ps.map((p) => p.starts[0].matchId)).size).toBe(1);
  const id = ps[0].starts[0].matchId;
  srv.hub.endRoom(id, 'settle', '');
  await until(() => ps.every((p) => p.results.length === 1), 'result');
  return id;
}
const bots = (m: MatchStart) => m.seats.filter((x) => x.isBot).map((x) => x.name).sort();

describe('Rematch', () => {
  it('online: alone in Casual, it starts at once against the same bots on a new market', async () => {
    const a = await player('Ann');
    const id = await playOne([a], 'casual');
    expect(a.results[0].rematch).toEqual({ matchId: id, others: 0 });
    const searches = a.searching;
    a.net.send({ t: 'rematch', matchId: id, want: true });
    await until(() => a.starts.length === 2, 'rematch');
    expect(a.searching).toBe(searches);
    expect(a.starts[1].seed).not.toBe(a.starts[0].seed);
    expect(a.starts[1].mode).toBe('casual');
    expect(a.starts[1].seatId).toBe(a.starts[0].seatId);
    expect(bots(a.starts[1])).toEqual(bots(a.starts[0]));
    a.net.disconnect();
  });
  it('online: two players in Ranked meet again once both want it, without a queue', async () => {
    const [a, b] = [await player('Abe'), await player('Bea')];
    const id = await playOne([a, b], 'ranked');
    expect(a.results[0].rematch!.others).toBe(1);
    a.net.send({ t: 'rematch', matchId: id, want: true });
    await until(() => b.offers.length === 1, 'offer');
    expect(b.offers[0]).toMatchObject({ state: 'open', ready: ['Abe'] });
    expect(a.starts.length).toBe(1);
    b.net.send({ t: 'rematch', matchId: id, want: true });
    await until(() => a.starts.length === 2 && b.starts.length === 2, 'rematch');
    expect(a.starts[1].matchId).toBe(b.starts[1].matchId);
    expect(a.starts[1].seats.filter((x) => x.human).map((x) => x.name).sort()).toEqual(['Abe', 'Bea']);
    a.net.disconnect(); b.net.disconnect();
  });
  it('online: in Ranked, if the other player leaves you go back to the queue', async () => {
    const [a, b] = [await player('Cal'), await player('Dee')];
    const id = await playOne([a, b], 'ranked');
    a.net.send({ t: 'rematch', matchId: id, want: true });
    const searches = a.searching;
    b.net.send({ t: 'rematch', matchId: id, want: false });
    await until(() => a.searching > searches, 'search');
    b.net.send({ t: 'rematch', matchId: id, want: true });
    await until(() => b.offers.some((o) => o.state === 'closed'), 'closed offer');
    a.net.disconnect(); b.net.disconnect();
  });
  it('online: a player who was not in the match cannot use its offer', async () => {
    const [a, x] = [await player('Eve'), await player('Xan')];
    const id = await playOne([a], 'casual');
    x.net.send({ t: 'rematch', matchId: id, want: true });
    await until(() => x.offers.length === 1, 'refusal');
    expect(x.offers[0].state).toBe('closed');
    expect(x.starts.length).toBe(0);
    a.net.disconnect(); x.net.disconnect();
  });
  it('on this device: the same opponents return on a new market', () => {
    const setup = { seed: 'one', format: 'duo' as const, mode: 'bots' as const, config: matchConfigFor('quick'), playerName: 'P' };
    const one = new LocalMatch(setup), two = new LocalMatch({ ...setup, seed: 'two', rosterSeed: 'one' });
    const who = (m: LocalMatch) => m.competitors.map((c) => [c.id, c.name, c.strategy?.key]);
    expect(who(two)).toEqual(who(one));
    one.skipPrep(); two.skipPrep(); one.update(5000); two.update(5000);
    expect(two.market.quote('BTC').bid).not.toBe(one.market.quote('BTC').bid);
  });
});

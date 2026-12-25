import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import { seatPlan } from '../server/room';
import { takeGroups } from '../server/hub';
import type { LobbyPlayer, ServerMsg } from '../src/core/net/protocol';

type Srv = Awaited<ReturnType<typeof startServer>>;
let srv: Srv;
const dataDir = mkdtempSync(join(tmpdir(), 'null-server-'));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 20_000, what = 'condition') {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await wait(25); }
}

beforeAll(async () => {
  srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, QUEUE_WAIT_SECONDS: '0.6', ACCEPT_SECONDS: '3', TIME_SCALE: '8', SEASON_ID: 's0', ACCOUNTS: 'optional' }, () => {});
});
afterAll(async () => { await srv?.close(); });

/** A scripted player: joins the queue, accepts, readies, trades through RemoteMatch like the app does. */
function bot(name: string) {
  const net = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name, rank: 'Silver' });
  const s = { net, match: null as RemoteMatch | null, lobby: [] as LobbyPlayer[], result: null as Extract<ServerMsg, { t: 'result' }> | null, starts: 0, notices: [] as string[], trades: 0, maxTickSeen: 0 };
  net.on('lobby', (m) => { s.lobby = m.players; });
  net.on('matchFound', (m) => { net.send({ t: 'accept', matchId: m.matchId }); });
  net.on('matchStart', (m) => {
    s.starts++;
    if (!s.match) {
      s.match = new RemoteMatch(net, m);
      s.match.onNotice = (t) => s.notices.push(t);
      s.match.player.account.onTradeCompleted = () => { s.trades++; };
      s.match.skipPrep();
    }
  });
  net.on('tick', (m) => { s.maxTickSeen = Math.max(s.maxTickSeen, m.tickIndex); });
  net.on('result', (m) => { s.result = m; });
  return s;
}

describe('online match server with simulated clients', () => {
  it('plays a full solo match: matchmaking, bots in empty seats, server fills, reconnect, results and Seasonal Bank', async () => {
    const players = [bot('Alice'), bot('Bob'), bot('Cara')];
    for (const p of players) p.net.connect();
    await until(() => players.every((p) => p.net.online), 5000, 'welcome');
    for (const p of players) p.net.send({ t: 'queue', format: 'solo', preset: 'quick' });
    await until(() => players.every((p) => p.match), 8000, 'match start');
    const [a, b, c] = players;
    // Same match, same seats, bots fill the rest, everyone sees the same market.
    expect(new Set(players.map((p) => p.match!.matchId)).size).toBe(1);
    expect(a.match!.competitors.length).toBe(8);
    expect(a.match!.competitors.filter((x) => x.human).map((x) => x.name).sort()).toEqual(['Alice', 'Bob', 'Cara']);
    expect(a.match!.competitors.filter((x) => x.isBot).length).toBe(5);
    expect(new Set(players.map((p) => p.match!.player.id)).size).toBe(3);

    // All humans pressed Ready, so preparation ends early.
    await until(() => a.match!.phase === 'live' && a.match!.market.sessionTick > 3, 8000, 'live');
    const m = a.match!;
    // Trade: an instant preview equals the server fill.
    const pre = m.submitOrder({ clientOrderId: 'a-1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.05 });
    expect(pre.ok).toBe(true);
    await until(() => (srv.hub.rooms.get(m.matchId)?.match.competitors.find((x) => x.id === m.player.id)?.account.fills.length ?? 0) > 0, 3000, 'server fill');
    // An order the server must reject (selling what you do not hold).
    b.net.send({ t: 'order', req: { clientOrderId: 'b-x', symbol: 'ETH', side: 'sell', type: 'market', quantity: 5 } });
    // Malformed order never reaches the engine.
    b.net.send({ t: 'order', req: { clientOrderId: 'b-y', symbol: 'ETH', side: 'buy', type: 'market', quantity: -1, extra: 1 } as never });
    c.match!.submitOrder({ clientOrderId: 'c-1', symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.5 });

    // Same prices on every client at the same tick.
    // Same prices on every client at the same tick.
    const seen = new Map<number, string>();
    let mismatches = 0, compared = 0;
    for (const p of players) p.net.on('tick', () => { const k = p.match!.market.tickIndex; const q = JSON.stringify(p.match!.market.quote('BTC')); const prev = seen.get(k); if (prev === undefined) seen.set(k, q); else { compared++; if (prev !== q) mismatches++; } });
    await until(() => compared > 30, 5000, 'tick comparisons');
    expect(mismatches).toBe(0);

    // Bob's connection drops mid-match; he comes back to the same seat.
    const bobSeat = b.match!.player.id;
    b.net.simulateDrop();
    await until(() => b.starts >= 2 && b.net.online, 10_000, 'reconnect');
    expect(b.match!.player.id).toBe(bobSeat);

    // Sell to complete a round trip (trade callback fires from the server's account state).
    await wait(300);
    const held = m.player.account.position('BTC')!.quantity;
    m.submitOrder({ clientOrderId: 'a-2', symbol: 'BTC', side: 'sell', type: 'market', quantity: held });
    await until(() => a.trades >= 1, 3000, 'trade completed');

    // Live leaderboard: other seats' equity comes from the server each tick.
    const room = srv.hub.rooms.get(m.matchId)!;
    const t1 = a.match!.market.tickIndex;
    await until(() => a.match!.market.tickIndex > t1 + 5, 5000, 'ticks keep arriving');

    // Nobody got future data: no client ever saw a tick the server had not revealed.
    for (const p of players) expect(p.maxTickSeen).toBeLessThanOrEqual(room.match.market.tickIndex);

    await until(() => players.every((p) => p.result), 30_000, 'results');
    for (const p of players) {
      const r = p.result!;
      expect(r.result.player.name).toBe(p.net.name);
      expect(r.bank.net).toBeCloseTo(Math.round(r.profit * 100) / 100, 2);
      expect(p.match!.phase).toBe('settled');
      expect(p.match!.settle().player.lp).toBeDefined();
    }
    // Placements are consistent across all three perspectives.
    const places = players.map((p) => p.result!.result.player.placement);
    expect(new Set(places).size).toBe(3);
    expect(players[0].result!.result.competitors.map((x) => x.placement)).toEqual(players[1].result!.result.competitors.map((x) => x.placement));

    // Seasonal Bank shows in everyone's lobby, and persists.
    await until(() => a.lobby.length === 3 && a.lobby.every((x) => x.status === 'idle'), 3000, 'lobby');
    const bobBank = a.lobby.find((x) => x.name === 'Bob')!.seasonBank;
    expect(bobBank).toBeCloseTo(b.result!.bank.net, 2);
    srv.hub.store.flush();
    for (const p of players) p.net.disconnect();
  }, 60_000);

  it('keeps the Seasonal Bank across sessions and adds the next match', async () => {
    const before = [...srv.hub['store']['byId'].values()].find((p) => p.name === 'Alice')!;
    expect(before.season.matches).toBe(1);
    // 0.3.10: the match is in the player's online history.
    expect(before.history?.length).toBe(1);
    expect(before.history![0]).toMatchObject({ format: 'solo', preset: 'quick', of: 8 });
  });
  it('Casual queue (0.3.18): separate from ranked, Autopilot runs on the server, Seasonal Bank counts, LP is 0', async () => {
    const dex = bot('Dex'), finn = bot('Finn');
    for (const p of [dex, finn]) p.net.connect();
    await until(() => dex.net.online && finn.net.online, 5000, 'welcome');
    dex.net.send({ t: 'queue', format: 'duel', preset: 'quick', mode: 'casual' });
    finn.net.send({ t: 'queue', format: 'duel', preset: 'quick' }); // ranked: must not land in Dex's match
    await until(() => !!dex.match, 8000, 'casual start');
    expect(dex.match!.mode).toBe('casual');
    expect(dex.match!.competitors.filter((x) => x.human).map((x) => x.name)).toEqual(['Dex']);
    expect(dex.match!.autopilotAllowed).toBe(true);
    expect(dex.match!.setAutopilot('balanced')).toBe(true);
    await until(() => dex.match!.autopilot?.model.label === 'Balanced', 5000, 'autopilot on');
    await until(() => dex.match!.thoughts.length > 2, 20_000, 'thoughts');
    await until(() => !!dex.result, 40_000, 'casual result');
    expect(dex.result!.result.mode).toBe('casual');
    expect(dex.result!.result.player.lp.total).toBe(0);
    expect(dex.result!.result.autopilot).toEqual(['Balanced']);
    const rec = [...srv.hub['store']['byId'].values()].find((p) => p.name === 'Dex')!;
    expect(rec.season.bank).toBeCloseTo(dex.result!.profit, 2);
    expect(rec.history![0]).toMatchObject({ mode: 'casual', format: 'duel' });
    if (finn.match) expect(finn.match.mode).toBe('ranked');
    for (const p of [dex, finn]) p.net.disconnect();
  }, 60_000);

  it('leaving (0.3.30): the leaver gets the result at once, is freed to queue again, and the opponent plays on', async () => {
    const gil = bot('Gil'), hana = bot('Hana');
    for (const p of [gil, hana]) p.net.connect();
    await until(() => gil.net.online && hana.net.online, 5000, 'welcome');
    for (const p of [gil, hana]) p.net.send({ t: 'queue', format: 'duel', preset: 'quick' });
    await until(() => !!gil.match && !!hana.match && gil.match.phase === 'live', 10_000, 'start');
    const id = gil.match!.matchId;
    expect(hana.match!.matchId).toBe(id);
    gil.match!.leave();
    await until(() => !!gil.result, 3000, 'leave result');
    expect(gil.match!.phase).toBe('settled');
    expect(gil.match!.settle()).toMatchObject({ forfeited: true, victory: false });
    expect(gil.result!.result.player.lp.total).toBe(-16);
    await until(() => hana.match!.lastStanding, 3000, 'opponent told');
    expect(hana.notices.some((n) => /Gil left the match/.test(n))).toBe(true);
    expect(hana.result).toBeNull();
    const rec = [...srv.hub['store']['byId'].values()].find((p) => p.name === 'Gil')!;
    expect(rec.season.matches).toBe(0);
    expect(rec.history![0]).toMatchObject({ left: true });
    // Free to play again while the first match still runs.
    gil.match = null;
    gil.net.send({ t: 'queue', format: 'duel', preset: 'quick', mode: 'casual' });
    await until(() => !!gil.match, 8000, 'second match');
    expect(gil.match!.matchId).not.toBe(id);
    gil.match!.leave();
    // Alone now: ending the match is a win for Hana.
    hana.match!.leave();
    await until(() => !!hana.result, 3000, 'winner result');
    expect(hana.result!.result.victory).toBe(true);
    expect(hana.result!.result.forfeited).toBeUndefined();
    for (const p of [gil, hana]) p.net.disconnect();
  }, 60_000);

  it('lets a lobby player watch a live match read-only and ends with standings', async () => {
    const p1 = bot('Dana');
    p1.net.connect();
    await until(() => p1.net.online, 5000, 'welcome');
    p1.net.send({ t: 'queue', format: 'solo', preset: 'quick' });
    await until(() => !!p1.match, 8000, 'match start');
    const watcherNet = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: 'Eve' });
    let live: Array<{ matchId: string; humans: string[] }> = [];
    let watched: RemoteMatch | null = null;
    let end: Extract<ServerMsg, { t: 'spectateEnd' }> | null = null;
    let gotResult = false;
    watcherNet.on('lobby', (m) => { live = m.live ?? []; });
    const followed: string[] = [];
    watcherNet.on('matchStart', (m) => { followed.push(m.seatId); if (!watched) watched = new RemoteMatch(watcherNet, m); });
    watcherNet.on('spectateEnd', (m) => { end = m; });
    watcherNet.on('result', () => { gotResult = true; });
    watcherNet.connect();
    await until(() => live.some((l) => l.matchId === p1.match!.matchId), 5000, 'live list');
    expect(live.find((l) => l.matchId === p1.match!.matchId)!.humans).toEqual(['Dana']);
    watcherNet.send({ t: 'spectate', matchId: p1.match!.matchId });
    await until(() => !!watched, 5000, 'spectator start');
    const w = watched as unknown as RemoteMatch;
    expect(w.spectating).toBe(true);
    expect(w.player.name).toBe('Dana');
    // The watcher cannot trade, locally or through the server.
    await until(() => w.phase === 'live', 8000, 'live');
    expect(w.submitOrder({ clientOrderId: 'e-1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 }).ok).toBe(false);
    let ack: { ok: boolean } | null = null;
    watcherNet.on('orderAck', (m) => { ack = m; });
    watcherNet.send({ t: 'order', req: { clientOrderId: 'e-2', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 } });
    await until(() => !!ack, 3000, 'order ack');
    expect(ack!.ok).toBe(false);
    // Following another seat sends a fresh start for that seat.
    const botSeat = w.competitors.find((c) => c.isBot)!.id;
    watcherNet.send({ t: 'spectate', matchId: w.matchId, seatId: botSeat });
    await until(() => followed.length === 2, 3000, 'follow seat');
    expect(followed[1]).toBe(botSeat);
    watcherNet.send({ t: 'spectate', matchId: w.matchId, seatId: w.player.id });
    await until(() => followed.length === 3, 3000, 'follow back');
    // The watcher sees the player's own trades and the same prices.
    p1.match!.submitOrder({ clientOrderId: 'd-1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.05 });
    await until(() => w.player.account.fills.length > 0, 5000, 'watcher sees the fill');
    await until(() => !!end, 40_000, 'spectate end');
    expect(end!.standings.length).toBe(8);
    expect(gotResult).toBe(false);
    // Watching never touches the watcher's Seasonal Bank.
    const eve = [...srv.hub['store']['byId'].values()].find((p) => p.name === 'Eve')!;
    expect(eve.season.matches).toBe(0);
    p1.net.disconnect(); watcherNet.disconnect();
  }, 60_000);
  it('seats a party on one team and keeps parties whole when matching (0.3.11)', () => {
    const plan = seatPlan('twos', [['a', 'b'], ['c']]);
    const team = (id: string) => (id === 'player' ? 0 : Number(id.slice(1).split('-')[0]));
    expect(team(plan.get('a')!)).toBe(team(plan.get('b')!));
    expect(team(plan.get('c')!)).not.toBe(team(plan.get('a')!));
    expect(new Set(plan.values()).size).toBe(3);
    const trio = seatPlan('trio', [['x'], ['p1', 'p2', 'p3']]);
    expect(new Set(['p1', 'p2', 'p3'].map((p) => team(trio.get(p)!))).size).toBe(1);
    expect(team(trio.get('x')!)).not.toBe(team(trio.get('p1')!));
    // A party that does not fit waits; the next player still gets in.
    const q = [{ playerId: 's1' }, { playerId: 'p1', party: 'P' }, { playerId: 'p2', party: 'P' }, { playerId: 's2' }];
    expect(takeGroups(q, 2).map((e) => e.playerId)).toEqual(['s1', 's2']);
    expect(takeGroups(q, 3).map((e) => e.playerId)).toEqual(['s1', 'p1', 'p2']);
  });

  it('party: invite, accept, the leader queues for both, same team in 2v2 (0.3.11)', async () => {
    const [ann, ben] = [bot('Ann'), bot('Ben')];
    let party: any = null, invite: any = null;
    ann.net.on('party', (m) => { party = m.party; });
    ben.net.on('partyInvite', (m) => { invite = m; });
    ann.net.connect(); ben.net.connect();
    await until(() => ann.net.online && ben.net.online, 5000, 'welcome');
    ann.net.send({ t: 'partyInvite', name: 'ben' });
    await until(() => !!invite, 3000, 'invite');
    expect(invite.from).toBe('Ann');
    ben.net.send({ t: 'partyAccept', partyId: invite.partyId });
    await until(() => party?.members.length === 2, 3000, 'party of two');
    expect(party.leader).toBe('Ann');
    // 0.3.56: a rank badge in place of the avatar reaches the party, only a yes or no counts, and older games that send nothing change nothing.
    const ben2 = () => party.members.find((m: any) => m.name === 'Ben');
    expect(ben2().badge).toBeUndefined();
    ben.net.send({ t: 'avatar', badge: 'yes' as never }); ben.net.send({ t: 'avatar', badge: true }); ben.net.send({ t: 'avatar', earned: [] });
    await until(() => ben2().badge === true, 3000, 'badge shown');
    ben.net.send({ t: 'avatar', badge: false });
    await until(() => !ben2().badge, 3000, 'badge off');
    // Only the leader can start the search.
    let benIdle = '';
    ben.net.on('queue', (m) => { if (m.state === 'idle' && m.reason) benIdle = m.reason; });
    ben.net.send({ t: 'queue', format: 'twos', preset: 'quick' });
    await until(() => !!benIdle, 3000, 'leader only');
    ann.net.send({ t: 'queue', format: 'twos', preset: 'quick' });
    await until(() => !!ann.match && !!ben.match, 10_000, 'party match');
    expect(ann.match!.matchId).toBe(ben.match!.matchId);
    expect(ann.match!.player.teamId).toBe(ben.match!.player.teamId);
    ann.net.disconnect(); ben.net.disconnect();
  }, 30_000);

  it('party: a change in the party ends a running search, and everyone who was searching hears it', async () => {
    const [cat, dan] = [bot('Cat'), bot('Dan')];
    let party: any = null, invite: any = null;
    const searching: Record<string, boolean> = {}, why: Record<string, string> = {};
    cat.net.on('party', (m) => { party = m.party; });
    dan.net.on('partyInvite', (m) => { invite = m; });
    for (const [n, b] of [['cat', cat], ['dan', dan]] as const) b.net.on('queue', (m) => { searching[n] = m.state === 'searching'; if (m.state === 'idle') why[n] = m.reason ?? ''; });
    cat.net.connect(); dan.net.connect();
    await until(() => cat.net.online && dan.net.online, 5000, 'welcome');
    cat.net.send({ t: 'partyInvite', name: 'dan' });
    await until(() => !!invite, 3000, 'invite');
    cat.net.send({ t: 'queue', format: 'five', preset: 'quick' });
    await until(() => searching.cat, 3000, 'cat searching');
    dan.net.send({ t: 'partyAccept', partyId: invite.partyId });
    await until(() => party?.members.length === 2 && searching.cat === false, 3000, 'joining ends the search');
    expect(why.cat).toBe('Dan joined the party, so the search stopped.');
    cat.net.send({ t: 'queue', format: 'five', preset: 'quick' });
    await until(() => searching.cat && searching.dan, 3000, 'both searching');
    dan.net.send({ t: 'partyLeave' });
    await until(() => !searching.cat && !searching.dan, 3000, 'leaving ends the search');
    expect(why.cat).toBe('Dan left the party, so the search stopped.');
    cat.net.disconnect(); dan.net.disconnect();
  }, 30_000);
});

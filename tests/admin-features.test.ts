import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { DEFAULT_AVATAR, decodeAvatar, PARTS } from '../src/core/avatar/avatar';
import { bountyFor, matchConfigFor, withModeRules } from '../src/core/config';
import { tuneConfig, tuneRules, tuneKeysFor } from '../src/core/match/tuning';
import { drawTwist, TWISTS } from '../src/core/match/twists';
import { LocalMatch } from '../src/core/match/match';
import { FULL_RULES } from '../src/core/config';
import { SimulatedMarketSession } from '../src/core/market/session';
import { checkOp, cleanSnapshot, opNeeds, versionAtLeast, type RemoteOp } from '../src/core/remote/remote';
import { applyOp, snapshotOf, type LocalState } from '../src/client/state/remote';
import { DEFAULT_PROFILE } from '../src/client/state/profile';
import { DEFAULT_ACADEMY } from '../src/client/state/academy';
import { current } from '../src/client/state/challenges';

const ADMIN = 'admin-secret-for-tests';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => unknown, ms = 5000) { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('timed out'); await wait(25); } }

describe('match tuning (0.3.54)', () => {
  const casual = withModeRules(matchConfigFor('standard'), 'casual'), standing = withModeRules(matchConfigFor('standing'), 'standing');
  it('changes nothing at the normal values', () => {
    for (const c of [casual, standing, withModeRules(matchConfigFor('winner'), 'winner')]) expect(tuneConfig(c, {})).toEqual({ knockout: undefined, bounty: undefined, ...c });
    expect(tuneRules(FULL_RULES, {})).toEqual(FULL_RULES);
  });
  it('scales prices, news, fees and the bounty', () => {
    const t = tuneConfig(casual, { numbers: { volatility: 200, bigMoves: 0, news: 50, fees: 0, bounty: 300 } });
    expect(t.market.intradayVolBoost).toBeCloseTo(casual.market.intradayVolBoost * 2);
    expect(t.market.bigMoves).toBe(0); expect(t.market.expectedEvents).toBe(Math.round(casual.market.expectedEvents / 2));
    expect(t.execution.takerFeeRate).toBe(0); expect(t.bounty!.worth[0]).toBeCloseTo(bountyFor(900).worth[0] * 3);
    expect(tuneConfig(casual, { noBounty: true }).bounty).toBeUndefined();
    expect(tuneRules(FULL_RULES, { noShorts: true, noBoosts: true })).toMatchObject({ short: false, boosts: [] });
  });
  it('ends Last Trader Standing exactly when one trader is left', () => {
    const c = tuneConfig(standing, { numbers: { firstSeconds: 60, everySeconds: 20 } });
    expect(c.matchSeconds).toBe(180);
    const m = new LocalMatch({ seed: 'ko', format: 'solo', mode: 'standing', config: c, playerName: 'P' });
    m.update(c.prepSeconds * 1000 + 61_000); expect(m.outs).toHaveLength(1);
    m.update(200_000); expect(m.outs).toHaveLength(7); expect(m.phase).toBe('settled');
  });
  it('draws scenarios as before when none is off, and never one that is', () => {
    const off = TWISTS.filter((t) => t.rarity === 'common').map((t) => t.id);
    for (let i = 0; i < 300; i++) { expect(drawTwist(`s${i}`, [])!.id).toBe(drawTwist(`s${i}`).id); expect(off).not.toContain(drawTwist(`s${i}`, off)!.id); }
    expect(drawTwist('x', TWISTS.map((t) => t.id))).toBeNull();
    expect(tuneKeysFor('winner')).not.toContain('bounty'); expect(tuneKeysFor('casual')).not.toContain('everySeconds');
  });
  it('publishes a headline without moving the price', () => {
    const make = () => { const m = new LocalMatch({ seed: 'inject', format: 'solo', mode: 'casual', twist: null, config: matchConfigFor('quick'), playerName: 'P' }); m.update(11_000); return m.market as SimulatedMarketSession; };
    const a = make(), b = make(), coin = a.assets.find((x) => x.sector !== 'Major' && x.tier >= 3)!.symbol;
    const before = a.quote(coin).mid;
    b.inject({ at: 0, span: 0, move: 0, target: { kind: 'symbol', symbol: coin }, headline: { title: 'Hello', body: '' } });
    const n = b.headlines().length;
    for (let i = 0; i < 20; i++) { a.advance(); b.advance(); }
    expect(b.headlines().slice(n)[0]).toMatchObject({ title: 'Hello', fictional: true, symbols: [coin] });
    expect(b.quote(coin).mid / a.quote(coin).mid).toBeCloseTo(1, 1);
    expect(before).toBeGreaterThan(0);
  });
});

describe('changes to a player, newer than some games (0.3.54)', () => {
  const now = new Date('2026-12-24T10:00:00');
  const base = (): LocalState => ({ profile: { ...DEFAULT_PROFILE }, challenges: current(null, now), academy: DEFAULT_ACADEMY, bosses: {}, clan: null });
  const run = (s: LocalState, o: unknown) => applyOp(s, checkOp(o) as RemoteOp, [], now);
  it('sets avatar pieces and nested statistics', () => {
    const hat = PARTS.hat[2].id;
    let s = run(base(), { op: 'avatar', look: { hat } });
    expect(decodeAvatar(s.profile.avatar)).toEqual({ ...DEFAULT_AVATAR, hat });
    s = run(s, { op: 'avatar', code: 'default' }); expect(decodeAvatar(s.profile.avatar)).toEqual(DEFAULT_AVATAR);
    s = run(s, { op: 'stat', field: 'lifetime.tierCounts.gold', value: 5 }); expect(s.profile.lifetime.tierCounts).toEqual({ gold: 5 });
    s = run(s, { op: 'stat', field: 'stats.formatWins.duel', value: 3 }); expect(s.profile.stats!.formatWins).toEqual({ duel: 3 });
    const snap = snapshotOf(s, { version: '0.3.54', strategies: 0, personalSessions: 0 });
    expect(snap.stats['lifetime.tierCounts.gold']).toBe(5); expect(cleanSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap);
    for (const o of [{ op: 'avatar' }, { op: 'avatar', look: { hat: 'nope' } }, { op: 'avatar', look: { constructor: 'x' } }, { op: 'avatar', code: 'junk' }]) expect(() => checkOp(o)).toThrow();
    const same = base(); expect(applyOp(same, { op: 'from-the-future' } as never, [], now)).toBe(same);
  });
  it('compares versions', () => {
    expect([undefined, '', '0.3.9', '0.3.53'].some((v) => versionAtLeast(v, '0.3.54'))).toBe(false);
    expect(['0.3.54', '0.3.60', '0.4.0', '1.0.0'].every((v) => versionAtLeast(v, '0.3.54'))).toBe(true);
    expect(opNeeds({ op: 'xp', xp: 1 })).toBe('0.3.32'); expect(opNeeds({ op: 'stat', field: 'stats.formatWins.duel', value: 1 })).toBe('0.3.54');
  });
});

describe('admin panel: every feature (0.3.54)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const clients: NetClient[] = [];
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-features-')), ADMIN_TOKEN: ADMIN, QUEUE_WAIT_SECONDS: '60' }, () => {}); });
  afterAll(async () => { clients.forEach((c) => c.disconnect()); await srv?.close(); });
  const req = async (path: string, body?: unknown, key: string | null = ADMIN) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(key ? { 'x-admin-token': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() as any };
  };
  const player = async (callsign: string) => {
    const up = await req('auth/signup', { email: `${callsign}@example.com`, callsign, password: 'correct-horse' }, null);
    const c = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: callsign, session: up.json.token });
    clients.push(c);
    const got: ServerMsg[] = [];
    for (const t of ['cosmetics', 'remote', 'switches', 'loot', 'matchStart', 'queue', 'result', 'tick', 'phase', 'emote', 'autopilot', 'matchCancelled'] as const) c.on(t, (m) => got.push(m));
    const last = <T extends ServerMsg['t']>(t: T) => got.filter((m) => m.t === t).at(-1) as Extract<ServerMsg, { t: T }> | undefined;
    c.connect(); await until(() => c.online && last('cosmetics'));
    return { id: up.json.account.playerId as string, c, got, last };
  };
  const cancel = async (id: string) => { expect((await req('admin/match/end', { id, how: 'cancel' })).status).toBe(200); };

  it('every new route needs the key', async () => {
    expect((await req('admin/season', undefined, null)).status).toBe(404);
    for (const p of ['player/loot', 'player/milestone', 'player/flag', 'player/clear-rivals', 'match/news', 'match/move', 'match/open', 'match/stop-autopilot']) expect((await req(`admin/${p}`, { all: true, confirm: 'EVERYONE' }, 'wrong-secret-for-test')).status).toBe(404);
  });

  it('chests, shards, wheel and daily chest', async () => {
    const p = await player('Loot1');
    expect((await req('admin/player/loot', { playerId: p.id, chests: { epic: 2, common: 1 }, shards: 50, grown: 4, reason: 'thanks' })).status).toBe(200);
    await until(() => p.last('loot')?.book.chests.epic === 2);
    await req('admin/player/loot', { playerId: p.id, chests: { common: -5 }, shards: -999 });
    expect(srv.hub.store.lootOf(p.id)).toMatchObject({ chests: { common: 0, epic: 2 }, shards: 0, grown: 4 });
    p.c.send({ t: 'lootDaily' }); await until(() => p.last('loot')?.daily);
    expect((await req(`admin/player?id=${p.id}`)).json.daily.ready).toBe(false);
    await req('admin/player/loot', { playerId: p.id, dailyReady: true });
    const d = (await req(`admin/player?id=${p.id}`)).json;
    expect(d.daily).toMatchObject({ ready: true, step: 2 }); expect(d.lootGiven[1]).toMatchObject({ give: { epic: 2, common: 1 }, shards: 50, why: 'thanks' });
    for (const bad of [{ chests: { mythic: 1 } }, { chests: { epic: 1.5 } }, { shards: 'x' }, { grown: 99 }, {}]) expect((await req('admin/player/loot', { playerId: p.id, ...bad })).status).toBe(400);
    expect((await req('admin/player/loot', { all: true, chests: { rare: 1 } })).status).toBe(400);
    expect((await req('admin/player/loot', { all: true, confirm: 'EVERYONE', chests: { rare: -1 } })).status).toBe(400);
    expect((await req('admin/player/loot', { all: true, confirm: 'EVERYONE', chests: { rare: 1 } })).status).toBe(200);
    expect(srv.hub.store.lootOf(p.id).chests.rare).toBe(1);
    await req('admin/settings/update', { off: ['loot'] });
    p.c.send({ t: 'lootOpen', chest: 'epic' }); await until(() => /switched off/.test(p.last('loot')?.error ?? ''));
    expect(srv.hub.store.lootOf(p.id).chests.epic).toBe(2);
    await req('admin/settings/update', { off: [] });
  });

  it('milestones and the leaderboard', async () => {
    const p = await player('Season1'), q = await player('Season2');
    for (const [x, n] of [[p, 9000], [q, 4000]] as const) { await req('admin/player/season-matches', { playerId: x.id, matches: 12 }); srv.hub.store.adjustBank(x.id, n, 'test'); }
    expect((await req('admin/season')).json.rows.map((r: any) => [r.place, r.name, r.prize.length > 0])).toEqual([[1, 'Season1', true], [2, 'Season2', true]]);
    await req('admin/player/flag', { playerId: p.id, flag: 'hidden', on: true });
    const s = (await req('admin/season')).json;
    expect(s.rows.map((r: any) => r.name)).toEqual(['Season2']); expect(s.hidden[0].name).toBe('Season1');
    expect((await req('season', undefined, null)).json.top).toHaveLength(1);
    expect((await req('admin/player/milestone', { playerId: q.id, at: 50_000, on: true })).status).toBe(200);
    expect(srv.hub.store.lootOf(q.id).chests.epic).toBe(1);
    expect((await req('admin/player/milestone', { playerId: q.id, at: 50_000, on: true })).status).toBe(409);
    expect((await req('admin/player/milestone', { playerId: q.id, at: 50_000 })).status).toBe(200);
    expect((await req('admin/player/milestone', { playerId: q.id, at: 1_000 })).status).toBe(400); // their bank is above it
    await req('admin/settings/update', { off: ['leaderboard'] });
    expect((await req('season', undefined, null)).status).toBe(503);
    await req('admin/settings/update', { off: [] });
  });

  it('keeps a change back until the game is new enough', async () => {
    const p = await player('OldGame');
    const report = (version: string) => p.c.send({ t: 'profile', profile: { version, rank: { tier: 'Iron', division: 0, lp: 0 } } as never });
    report('0.3.51'); await until(() => srv.hub.store.get(p.id)!.game);
    await req('admin/player/change', { playerId: p.id, change: { op: 'avatar', code: 'default' } });
    await req('admin/player/change', { playerId: p.id, change: { op: 'xp', xp: 300 } });
    await until(() => p.last('remote'));
    expect(p.got.flatMap((m) => (m.t === 'remote' ? m.ops : [])).map((o) => o.change.op)).toEqual(['xp']);
    report('0.3.54'); await until(() => p.last('remote')!.ops.some((o) => o.change.op === 'avatar'));
  });

  it('match rules reach new matches, never ranked, and are checked', async () => {
    const p = await player('Rules1');
    const start = async (o: object) => { const r = await req('admin/match/start', { players: [p.id], format: 'solo', preset: 'quick', market: 'synthetic', ...o }); expect(r.status).toBe(200); await until(() => p.last('matchStart')?.matchId === r.json.match); return p.last('matchStart')!; };
    const bad = [{ tune: { ranked: { fees: 0 } } }, { tune: { casual: { everySeconds: 20 } } }, { tune: { casual: { fees: 501 } } }, { tune: { casual: { fees: '' } } }, { scenarios: { force: 'nope', off: [] } }, { pot: { stakesOff: [7], sameRivalPerDay: 3 } }, { pot: { stakesOff: [], sameRivalPerDay: 0 } }];
    for (const b of bad) expect((await req('admin/settings/update', b)).status).toBe(400);
    expect((await req('admin/settings/update', { off: ['shorts', 'boosts', 'bounties'], tune: { casual: { fees: 0, news: 100 }, standing: { firstSeconds: 40, everySeconds: 20 } }, scenarios: { force: 'popcorn', off: ['popcorn'] }, pot: { stakesOff: [25_000], sameRivalPerDay: 1 } })).status).toBe(200);
    expect((await req('admin/settings')).json.tune).toEqual({ casual: { fees: 0 }, standing: { firstSeconds: 40, everySeconds: 20 } });
    let m = await start({ mode: 'casual' });
    expect(m).toMatchObject({ twist: 'popcorn', rules: { short: false, boosts: [] }, config: { execution: { takerFeeRate: 0 } } }); expect(m.config.bounty).toBeUndefined();
    await cancel(m.matchId);
    m = await start({ mode: 'casual', scenario: 'none' }); expect(m.twist).toBeUndefined(); await cancel(m.matchId);
    m = await start({ mode: 'standing' }); expect(m.config).toMatchObject({ matchSeconds: 160, knockout: { firstSeconds: 40, everySeconds: 20 } }); await cancel(m.matchId);
    m = await start({ mode: 'ranked' }); expect(m.config).toEqual(expect.objectContaining({ execution: matchConfigFor('quick').execution })); expect(m.twist).toBeUndefined(); await cancel(m.matchId);
    // Winner Takes All: the stake must be in the bank, and one that is off cannot be queued for.
    expect((await req('admin/match/start', { players: [p.id], format: 'solo', preset: 'quick', mode: 'winner', stake: 1_000 })).status).toBe(409);
    await req('admin/player/bank', { playerId: p.id, set: 30_000, reason: 'test' });
    expect((await req('admin/match/start', { players: [p.id], format: 'solo', preset: 'quick', mode: 'winner', stake: 2 })).status).toBe(400);
    m = await start({ mode: 'winner', stake: 5_000 }); expect(m).toMatchObject({ preset: 'winner', pot: { stake: 5_000 } }); await cancel(m.matchId);
    p.c.send({ t: 'queue', format: 'solo', preset: 'winner', mode: 'winner', stake: 25_000 }); await until(() => { const x = p.last('queue'); return x?.state === 'idle' && /25,000 stake is switched off/.test(x.reason ?? ''); });
    await req('admin/settings/update', { off: [], tune: {}, scenarios: { force: null, off: [] }, pot: { stakesOff: [], sameRivalPerDay: 3 } });
    expect(srv.hub.live.tuningFor('ranked')).toBeUndefined();
  });

  it('news, price moves, Autopilot and emotes inside a running match', async () => {
    const p = await player('Inside1'), q = await player('Inside2');
    const go = async (mode: string) => { const r = await req('admin/match/start', { players: [p.id, q.id], format: 'duel', preset: 'quick', market: 'synthetic', mode, scenario: mode === 'casual' ? 'none' : '' }); await until(() => p.last('matchStart')?.matchId === r.json.match); return r.json.match as string; };
    const id = await go('casual');
    expect((await req('admin/match/news', { id, title: 'Too early' })).status).toBe(409);
    expect((await req('admin/match/open', { id })).status).toBe(200); expect((await req('admin/match/open', { id })).status).toBe(409);
    await until(() => p.last('phase')?.phase === 'live');
    const room = srv.hub.rooms.get(id)!, coin = room.match.market.assets.find((a) => a.sector !== 'Major')!.symbol, before = room.match.market.quote(coin).mid;
    expect((await req('admin/match/news', { id, title: 'The admin says hello', symbol: coin })).status).toBe(200);
    expect((await req('admin/match/move', { id, symbol: coin, percent: 100, seconds: 2 })).status).toBe(200);
    await until(() => p.got.some((m) => m.t === 'tick' && m.headlines?.some((h) => h.title === 'The admin says hello' && h.fictional)));
    for (const b of [{ percent: 0, seconds: 5 }, { percent: -95, seconds: 5 }, { percent: 10, seconds: 1 }]) expect((await req('admin/match/move', { id, symbol: coin, ...b })).status).toBe(400);
    expect((await req('admin/match/move', { id, symbol: 'NOPE', percent: 5, seconds: 5 })).status).toBe(409);
    await until(() => room.match.market.quote(coin).mid / before > 1.6, 8000);
    expect(room.match.market.quote(coin).mid / before).toBeLessThan(2.6);
    const pilot = Object.keys((await import('../src/core/match/autopilot')).AUTOPILOT_MODELS)[0];
    room.autopilot(p.id, pilot); expect(room.match.autopilotOf(room.byPlayer.get(p.id)!.seatId)).not.toBeNull();
    expect((await req('admin/match/stop-autopilot', { id, playerId: p.id })).status).toBe(200);
    expect(room.match.autopilotOf(room.byPlayer.get(p.id)!.seatId)).toBeNull();
    await req('admin/player/flag', { playerId: p.id, flag: 'muted', on: true });
    const emote = (await import('../src/core/match/emotes')).EMOTES[0].id, mine = room.byPlayer.get(p.id)!.seatId;
    p.c.send({ t: 'emote', emote }); await wait(300); expect(q.got.some((m) => m.t === 'emote' && m.seatId === mine)).toBe(false);
    await req('admin/player/flag', { playerId: p.id, flag: 'muted' });
    p.c.send({ t: 'emote', emote }); await until(() => q.got.some((m) => m.t === 'emote' && m.seatId === mine));
    await cancel(id);
    const r = await go('ranked'); await req('admin/match/open', { id: r });
    expect((await req('admin/match/move', { id: r, percent: 5, seconds: 5 })).status).toBe(409); expect((await req('admin/match/news', { id: r, title: 'Not in ranked' })).status).toBe(409);
    await cancel(r);
  }, 20_000);
});

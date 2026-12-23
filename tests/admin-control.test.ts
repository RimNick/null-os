import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { checkOp, cleanSnapshot, type RemoteOp } from '../src/core/remote/remote';
import { ownsItem } from '../src/core/cosmetics/ownership';
import { applyOp, freshOps, snapshotOf, type LocalState } from '../src/client/state/remote';
import { DEFAULT_PROFILE } from '../src/client/state/profile';
import { DEFAULT_ACADEMY } from '../src/client/state/academy';
import { claimable, current } from '../src/client/state/challenges';
import { trustedServer } from '../src/client/net/online';

const ADMIN = 'admin-secret-for-tests';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => unknown, ms = 5000) { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('timed out'); await wait(25); } }

describe('admin panel: full control (0.3.32)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const dataDir = mkdtempSync(join(tmpdir(), 'null-control-'));
  const clients: NetClient[] = [];
  const env = { PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, ADMIN_TOKEN: ADMIN, QUEUE_WAIT_SECONDS: '60' };
  beforeAll(async () => { srv = await startServer(env, () => {}); });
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
    for (const t of ['cosmetics', 'remote', 'switches', 'bank', 'name', 'matchStart', 'matchCancelled', 'queue', 'result', 'party'] as const) c.on(t, (m) => got.push(m));
    const last = <T extends ServerMsg['t']>(t: T) => got.filter((m) => m.t === t).at(-1) as Extract<ServerMsg, { t: T }> | undefined;
    return { id: up.json.account.playerId as string, c, got, last, online: async () => { c.connect(); await until(() => c.online && last('cosmetics')); } };
  };

  it('every new route needs the key', async () => {
    for (const p of ['catalog', 'live', 'settings']) expect((await req(`admin/${p}`, undefined, null)).status).toBe(404);
    for (const p of ['player/items', 'player/change', 'match/start', 'match/end', 'settings/update', 'season/reset-banks']) expect((await req(`admin/${p}`, { all: true, confirm: 'EVERYONE' }, 'wrong-secret-for-test')).status).toBe(404);
  });

  it('unlocks one item, everything, takes away, and tells the game at once', async () => {
    const a = await player('ItemsA'); await a.online();
    expect((await req('admin/player/items', { playerId: a.id, change: 'grant', items: ['banner:ember'] })).status).toBe(200);
    await until(() => a.last('cosmetics')!.cosmetics.granted.includes('banner:ember'));
    expect((await req(`admin/player?id=${a.id}`)).json.items).toMatchObject({ 'banner:ember': 'given', 'banner:aurora': 'locked', 'banner:verdant': 'own' });
    await req('admin/player/items', { playerId: a.id, change: 'grant', items: 'all' });
    await req('admin/player/items', { playerId: a.id, change: 'block', items: ['title:duelist'] });
    await until(() => a.last('cosmetics')!.cosmetics.blocked.length === 1);
    expect(ownsItem('banner:aurora', a.last('cosmetics')!.cosmetics)).toBe(true);
    expect(ownsItem('title:duelist', a.last('cosmetics')!.cosmetics, true)).toBe(false);
    expect((await req('admin/player/items', { playerId: a.id, change: 'grant', items: ['banner:nope'] })).status).toBe(400);
    expect((await req('admin/player/items', { all: true, change: 'grant', items: 'all' })).status).toBe(400); // needs EVERYONE
    const b = await player('ItemsB');
    expect((await req('admin/player/items', { all: true, confirm: 'EVERYONE', change: 'grant', items: ['title:*'] })).json.players).toBeGreaterThanOrEqual(2);
    expect(ownsItem('title:unbeaten', srv.hub.store.cosmeticsOf(b.id))).toBe(true);
  });

  it('queues progress changes for an offline player, delivers them on connect and drops them once confirmed', async () => {
    const p = await player('Offline1');
    expect((await req('admin/player/change', { playerId: p.id, change: { op: 'rank', tier: 'Gold', division: 2, lp: 40 } })).json.live).toBe(0);
    await req('admin/player/change', { playerId: p.id, change: { op: 'xp', xp: 900 } });
    expect((await req('admin/player/change', { playerId: p.id, change: { op: 'rank', tier: 'Wood', division: 0, lp: 0 } })).status).toBe(400);
    await p.online(); await until(() => p.last('remote'));
    const ops = p.last('remote')!.ops;
    expect(ops.map((o) => o.change.op)).toEqual(['rank', 'xp']);
    p.c.send({ t: 'remoteAck', ids: [ops[0].id] });
    await until(() => srv.hub.store.get(p.id)!.remote!.length === 1);
    const d = (await req(`admin/player?id=${p.id}`)).json;
    expect(d.waiting).toHaveLength(1);
    expect((await req('admin/player/withdraw', { playerId: p.id, id: d.waiting[0].id })).status).toBe(200);
    // The game's report shows up in the panel, cleaned.
    p.c.send({ t: 'profile', profile: { rank: { tier: 'Gold', division: 2, lp: 40 }, xp: 900, achievements: ['victory', '<b>x</b>'], evil: 'x'.repeat(100) } as never });
    await until(() => srv.hub.store.get(p.id)!.game);
    const g = (await req(`admin/player?id=${p.id}`)).json;
    expect(g.game.achievements).toEqual(['victory']); expect(g.game.evil).toBeUndefined(); expect(g.rank).toBe('Gold II');
  });

  it('bank, name, trophies, friends, email and sign-out', async () => {
    const p = await player('Money1'); await p.online(); await player('Friend1');
    await req('admin/player/bank', { playerId: p.id, set: 1234.5, reason: 'test' });
    await until(() => p.last('bank')?.bank.net === 1234.5);
    await req('admin/player/rename', { playerId: p.id, callsign: 'Money2' });
    await until(() => p.last('name')?.name === 'Money2');
    await req('admin/player/trophy', { playerId: p.id, place: 1, cup: 'Launch party' });
    await req('admin/player/friend', { playerId: p.id, callsign: 'Friend1' });
    expect((await req('admin/player/email', { playerId: p.id, email: 'Friend1@example.com' })).status).toBe(409);
    expect((await req('admin/player/email', { playerId: p.id, email: 'new@example.com' })).status).toBe(200);
    const d = (await req(`admin/player?id=${p.id}`)).json;
    expect(d.trophies[0]).toMatchObject({ trophy: 'gold', cup: 'Launch party' }); expect(d.friendList).toEqual(['Friend1']); expect(d.email).toBe('new@example.com');
    expect((await req('admin/player/trophy', { playerId: p.id, remove: d.trophies[0].cupId })).status).toBe(200);
    await req('admin/player/sign-out', { playerId: p.id });
    expect(srv.hub.isOnline(p.id)).toBe(false);
  });

  it('starts a match for chosen players, calls one off, ends one with results, and removes a player', async () => {
    const a = await player('MatchA'), b = await player('MatchB'); await a.online(); await b.online();
    const start = () => req('admin/match/start', { players: [a.id, b.id], format: 'duel', preset: 'quick', mode: 'casual', market: 'synthetic' });
    const m1 = await start(); expect(m1.status).toBe(200);
    await until(() => a.last('matchStart') && b.last('matchStart'));
    expect((await start()).status).toBe(409); // already in a match
    expect((await req('admin/live')).json.matches[0].seats.map((s: any) => s.name).sort()).toEqual(['MatchA', 'MatchB']);
    await req('admin/match/end', { id: m1.json.match, how: 'cancel' });
    await until(() => a.last('matchCancelled')?.matchId === m1.json.match);
    expect(a.last('result')).toBeUndefined(); expect(srv.hub.store.get(a.id)!.matches).toBe(0);
    const m2 = await start(); expect(m2.status).toBe(200);
    await req('admin/match/end', { id: m2.json.match, how: 'settle' });
    await until(() => a.last('result') && b.last('result'));
    expect(srv.hub.store.get(a.id)!.matches).toBe(1);
    const n = a.got.filter((m) => m.t === 'result').length;
    expect((await start()).status).toBe(200);
    await req('admin/match/remove-player', { playerId: a.id });
    await until(() => a.got.filter((m) => m.t === 'result').length === n + 1);
    expect(srv.hub.roomOf(a.id)).toBeUndefined();
    expect((await req('admin/match/remove-player', { playerId: a.id })).status).toBe(409);
  });

  it('maintenance, switches and settings apply at once and survive a restart', async () => {
    const p = await player('Queue1'); await p.online();
    p.c.send({ t: 'queue', format: 'solo', preset: 'standard', mode: 'ranked' });
    await until(() => p.last('queue')?.state === 'searching');
    expect((await req('admin/live')).json.queues[0].players[0].name).toBe('Queue1');
    await req('admin/settings/update', { maintenance: 'Back at 9' });
    await until(() => { const q = p.last('queue'); return q?.state === 'idle' && q.reason === 'Back at 9'; });
    await req('admin/settings/update', { maintenance: null, off: ['ranked', 'signups', 'bosses'], set: { queueWaitSeconds: 5, name: 'My server' } });
    await until(() => p.last('switches')?.off.includes('bosses'));
    p.c.send({ t: 'queue', format: 'solo', preset: 'standard', mode: 'ranked' });
    await until(() => { const q = p.last('queue'); return q?.state === 'idle' && /switched off/.test(q.reason ?? ''); });
    expect((await req('auth/signup', { email: 'x@example.com', callsign: 'Nope1', password: 'correct-horse' }, null)).status).toBe(403);
    expect((await req('admin/settings/update', { set: { queueWaitSeconds: -1 } })).status).toBe(400);
    expect((await req('admin/settings/update', { set: { adminToken: 'x' } })).status).toBe(400);
    clients.forEach((c) => c.disconnect()); await srv.close();
    srv = await startServer(env, () => {});
    expect(srv.cfg.queueWaitSeconds).toBe(5); expect(srv.cfg.name).toBe('My server');
    await req('admin/settings/update', { off: [], set: { queueWaitSeconds: null, name: null } });
    expect(srv.cfg.queueWaitSeconds).toBe(60);
  });

  it('resets every bank only with the typed word, keeping a copy', async () => {
    expect((await req('admin/season/reset-banks', { reason: 'new start' })).status).toBe(400);
    const j = (await req('admin/season/reset-banks', { reason: 'new start', confirm: 'RESET' })).json;
    expect(existsSync(join(dataDir, j.copy))).toBe(true); expect(readFileSync(join(dataDir, j.copy), 'utf8')).toContain('1234.5');
    expect(srv.hub.store.all().every((p) => p.season.bank === 0)).toBe(true);
    const log = (await req('admin/audit')).json.audit;
    for (const a of ['items-grant', 'items-block', 'change', 'trophy-add', 'match-start', 'match-cancel', 'match-end', 'settings', 'season-reset-banks']) expect(log.some((e: any) => e.action === a)).toBe(true);
    expect(log.find((e: any) => e.action === 'trophy-add').name).toBe('Money2');
  });
});

describe('changes applied by the game (0.3.32)', () => {
  const now = new Date('2026-12-23T10:00:00');
  const base = (): LocalState => ({ profile: { ...DEFAULT_PROFILE }, challenges: current(null, now), academy: DEFAULT_ACADEMY, bosses: {}, clan: null });
  const run = (s: LocalState, o: unknown) => applyOp(s, checkOp(o) as RemoteOp, ['l1', 'l2'], now);
  it('applies every kind of change', () => {
    let s = run(base(), { op: 'rank', tier: 'Master', lp: 120 });
    expect(s.profile.rank).toEqual({ tier: 'Master', division: null, lp: 120 }); expect(s.profile.highestRank.tier).toBe('Master');
    s = run(s, { op: 'rank', tier: 'Silver', division: 1, lp: 90 }); expect(s.profile.highestRank.tier).toBe('Master');
    s = run(s, { op: 'lp', delta: 20 }); expect(s.profile.rank).toEqual({ tier: 'Silver', division: 2, lp: 10 });
    s = run(s, { op: 'xp', xp: 3000 }); expect(s.profile.season.xp).toBe(3000);
    s = run(s, { op: 'achievement', id: 'all', on: true }); expect(Object.keys(s.profile.achievements)).toHaveLength(16);
    s = run({ ...s, profile: { ...s.profile, featured: ['victory'] } }, { op: 'achievement', id: 'victory', on: false }); expect(s.profile.featured).toEqual([]);
    s = run(s, { op: 'equip', key: 'banner:ember' }); expect(s.profile.banner).toBe('ember');
    s = run(s, { op: 'stat', field: 'stats.bestStreak', value: 7 }); expect(s.profile.stats!.bestStreak).toBe(7);
    s = run(s, { op: 'stat', field: 'lifetime.trades', value: 9 }); expect(s.profile.lifetime.trades).toBe(9);
    s = run(s, { op: 'challenges', period: 'both', done: true }); expect(claimable(s.challenges, s.academy)).toBe(6);
    s = run(s, { op: 'academy', done: true }); expect(Object.keys(s.academy.lessons)).toEqual(['l1', 'l2']);
    s = run(s, { op: 'boss', id: 'all', won: true }); expect(Object.values(s.bosses).every((b) => b.wins === 1)).toBe(true);
    s = run(s, { op: 'clan', clan: { name: 'Null Crew', tag: 'nc' } }); expect(s.clan).toMatchObject({ name: 'Null Crew', tag: 'NC' });
    const snap = snapshotOf(s, { version: '0.3.32', strategies: 0, personalSessions: 0 });
    expect(cleanSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap);
    expect(JSON.stringify({ t: 'profile', profile: snap }).length).toBeLessThan(12_000);
    s = run({ ...s, profile: { ...s.profile, season: { ...s.profile.season, bank: 50 } } }, { op: 'reset', what: 'everything' });
    expect(s.profile.achievements).toEqual({}); expect(s.profile.season.bank).toBe(50);
  });
  it('refuses unknown or out-of-range changes, and applies a repeated change once', () => {
    for (const o of [null, {}, { op: 'x' }, { op: 'xp', xp: -1 }, { op: 'xp', xp: 1.5 }, { op: 'stat', field: '__proto__', value: 1 }, { op: 'stat', field: 'season.bank', value: 1 }, { op: 'equip', key: 'badge:s0_lvl10' }, { op: 'clan', clan: { name: 'ab', tag: 'x' } }]) expect(() => checkOp(o)).toThrow();
    const q = [{ id: 'op_1', at: '', change: { op: 'xp', xp: 1 } as RemoteOp }, { id: 'op_2', at: '', change: { op: 'xp', xp: 2 } as RemoteOp }];
    expect(freshOps(q, ['op_1']).map((x) => x.id)).toEqual(['op_2']);
  });
  it('only the official server or this PC may change a profile', () => {
    expect(trustedServer('wss://null-server-8t37.onrender.com/ws')).toBe(true); expect(trustedServer('ws://localhost:8787/ws')).toBe(true);
    for (const u of ['ws://192.168.1.20:8787/ws', 'wss://null-server-8t37.onrender.com.evil.example/ws', 'nonsense']) expect(trustedServer(u)).toBe(false);
  });
});

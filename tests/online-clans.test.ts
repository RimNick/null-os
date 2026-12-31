import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClanStore } from '../server/clans';
import { startServer } from '../server/index';
import { CLAN_RULES, type ClanView } from '../src/core/clans/online';

const dir = () => mkdtempSync(join(tmpdir(), 'null-clans-'));
const who = (id: string) => ({ callsign: id, online: false, rank: null });
const look = (tag: string, more = {}) => ({ name: `Clan ${tag}`, tag, ...more });
const match = (profit: number, victory = false, lp = 0) => ({ victory, lp, profit, placement: victory ? 1 : 3, of: 8, format: 'solo' });

describe('online clans: the rules', () => {
  let now = Date.parse('2026-12-30T12:00:00Z');
  const make = (d = dir(), season = 's0') => new ClanStore(d, season, () => now);

  it('founds a clan, one per player, with its own name and tag', () => {
    const s = make(); s.create('a', look('AA'));
    expect(s.of('a')!.members[0].role).toBe('founder');
    expect(() => s.create('a', look('BB'))).toThrow(/Leave your clan first/);
    expect(() => s.create('b', { name: 'Other', tag: 'aa' })).toThrow(/taken/);
    expect(() => s.create('b', { name: 'clan aa', tag: 'ZZ' })).toThrow(/already exists/);
    expect(() => s.create('b', { name: '<>', tag: 'ZZ' })).toThrow(/Clan name/);
    const c = s.create('b', look('BB', { color: 'red', shape: 'toString', symbol: 'x', motto: '<b>Hi</b>  there' }));
    expect(c).toMatchObject({ color: '#baff86', shape: 'hex', symbol: 'slash', motto: 'bHib there' });
  });
  it('lets players into open clans, and into closed ones only with the code', () => {
    const s = make(), c = s.create('a', look('AA', { open: false }));
    expect(() => s.join('b', { id: c.id })).toThrow(/invite only/);
    expect(() => s.join('b', { code: 'WRONG' })).toThrow(/No clan has/);
    s.join('b', { code: ` ${c.code.toLowerCase().slice(0, 4)}-${c.code.slice(4)}` });
    expect(() => s.join('b', { code: c.code })).toThrow(/Leave your clan/);
    const old = c.code; s.edit('a', { newCode: true, open: true });
    expect(() => s.join('c', { code: old })).toThrow(/No clan has/);
    for (let i = c.members.length; i < CLAN_RULES.maxMembers; i++) s.join(`p${i}`, { id: c.id });
    expect(() => s.join('late', { id: c.id })).toThrow(/full/);
  });
  it('passes the clan on when the founder leaves, and ends it with the last member', () => {
    const s = make(), c = s.create('a', look('AA'));
    now += 1000; s.join('b', { id: c.id }); now += 1000; s.join('c', { id: c.id });
    s.role('a', 'c', 'officer'); s.record('a', match(500, true));
    s.leave('a');
    expect(s.of('a')).toBeUndefined();
    expect(c.members.find((m) => m.playerId === 'c')!.role).toBe('founder');
    expect(c.totals.profit).toBe(500); // what was earned stays
    s.leave('c'); expect(c.members[0]).toMatchObject({ playerId: 'b', role: 'founder' });
    s.leave('b'); expect(s.size).toBe(0);
    expect(() => s.leave('b')).toThrow(/not in a clan/);
    s.create('z', look('AA')); // the tag is free again
  });
  it('gives founders and officers their powers, and nobody else', () => {
    const s = make(), c = s.create('a', look('AA'));
    for (const p of ['b', 'c', 'd']) s.join(p, { id: c.id });
    expect(() => s.kick('b', 'c')).toThrow(/Only the founder and officers/);
    expect(() => s.edit('b', { motto: 'x' })).toThrow(/Only the founder/);
    s.role('a', 'b', 'officer'); s.role('a', 'c', 'officer');
    expect(() => s.kick('b', 'c')).toThrow(); expect(() => s.kick('b', 'a')).toThrow(); expect(() => s.role('b', 'd', 'officer')).toThrow(/Only the founder/);
    s.kick('b', 'd'); expect(s.of('d')).toBeUndefined();
    expect(() => s.kick('a', 'd')).toThrow(/not in your clan/); expect(() => s.kick('a', undefined)).toThrow(/not in your clan/);
    s.role('a', 'b', 'founder');
    expect(c.members.map((m) => `${m.playerId}:${m.role}`)).toEqual(['a:officer', 'b:founder', 'c:officer']);
  });
  it('counts matches from the day you join, and starts weeks and seasons again', () => {
    const d = dir(), s = make(d), a = s.create('a', look('AA')), b = s.create('b', look('BB'));
    s.record('nobody', match(9999)); s.record('a', match(300, true, 20)); s.record('a', match(-100)); s.record('b', match(150));
    expect(a.totals).toEqual({ matches: 2, wins: 1, profit: 200, xp: 400 });
    expect(s.list('b', 'week').clans.map((c) => [c.tag, c.place, c.week])).toEqual([['AA', 1, 200], ['BB', 2, 150]]);
    expect(s.list('b', 'week').mine).toMatchObject({ tag: 'BB', place: 2 });
    expect(s.list(null, 'season', 'bb').clans.map((c) => [c.tag, c.place])).toEqual([['BB', 2]]);
    now += 7 * 86_400_000; s.record('b', match(10));
    expect(s.list(null, 'week').clans.map((c) => [c.tag, c.week, c.season])).toEqual([['BB', 10, 160], ['AA', 0, 200]]);
    s.flush();
    const next = make(d, 's1');
    expect(next.of('a')!.id).toBe(a.id);
    expect(next.list(null, 'season').clans.map((c) => c.season)).toEqual([0, 0]);
    expect(next.view(b.id, who, 'b').totals.profit).toBe(160);
  });
  it('keeps the code and the log for members, and says who is next in the race', () => {
    const s = make(), a = s.create('a', look('AA')), b = s.create('b', look('BB'));
    s.record('a', match(1200, true));
    const own = s.view(a.id, who, 'a'), seen = s.view(a.id, who, 'b');
    expect(own.code).toBe(a.code); expect(own.race!.tag).toBe('BB'); expect(s.view(b.id, who, 'b').race!.tag).toBe('AA');
    expect(own.log!.map((e) => e.kind)).toEqual(['medal', 'match', 'founded']);
    expect(seen.code).toBeUndefined(); expect(seen.log).toBeUndefined(); expect(JSON.stringify(seen)).not.toContain(a.code);
    s.forget('a'); expect(s.size).toBe(1);
  });
});

describe('online clans: over the API', () => {
  let srv: Awaited<ReturnType<typeof startServer>>, base = '';
  const tok: Record<string, string> = {};
  const call = async (path: string, by?: string, body?: unknown, admin = false) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(by ? { authorization: `Bearer ${tok[by]}` } : {}), ...(admin ? { 'x-admin-token': 'secret-admin' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, j: await r.json() };
  };
  beforeAll(async () => {
    srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir(), ADMIN_TOKEN: 'secret-admin', ACCOUNTS: 'optional' }, () => {});
    base = `http://127.0.0.1:${srv.port}`;
    for (const cs of ['Vega', 'Orbit', 'Mako']) tok[cs] = (await call('/api/auth/signup', undefined, { email: `${cs}@test.invalid`, callsign: cs, password: 'test-password' })).j.token;
  });
  afterAll(async () => { await srv.close(); });

  it('runs a clan from founding to leaving', async () => {
    expect((await call('/api/clans/create', undefined, look('SIG'))).status).toBe(401);
    expect((await call('/api/clans/mine', 'Vega')).j).toEqual({ clan: null });
    const made = (await call('/api/clans/create', 'Vega', look('SIG', { open: false }))).j.clan as ClanView;
    expect(made).toMatchObject({ tag: 'SIG', myRole: 'founder', place: 1, of: 1, members: 1 });
    expect((await call('/api/clans/join', 'Orbit', { id: made.id })).status).toBe(403);
    const joined = (await call('/api/clans/join', 'Orbit', { code: made.code })).j.clan as ClanView;
    expect(joined.people.map((p) => p.callsign).sort()).toEqual(['Orbit', 'Vega']);
    expect((await call('/api/clans/role', 'Vega', { callsign: 'Orbit', role: 'officer' })).j.clan.people.find((p: { callsign: string }) => p.callsign === 'Orbit').role).toBe('officer');
    const top = await call('/api/clans?sort=week');
    expect(top.j).toMatchObject({ total: 1, mine: null }); expect(JSON.stringify(top.j)).not.toContain(made.code);
    const seen = await call(`/api/clans/view?id=${made.id}`, 'Mako');
    expect(seen.j.clan.code).toBeUndefined(); expect(JSON.stringify(seen.j)).not.toMatch(/p_[0-9a-f]{12}|@test/);
    expect((await call('/api/clans/leave', 'Vega', {})).j).toEqual({ clan: null });
    expect((await call('/api/clans/mine', 'Orbit')).j.clan.myRole).toBe('founder');
  });
  it('drops a deleted account, and lets the admin panel remove a clan', async () => {
    const c = (await call('/api/clans/create', 'Mako', look('MOE'))).j.clan as ClanView;
    await call('/api/clans/leave', 'Orbit', {}); await call('/api/clans/join', 'Orbit', { id: c.id });
    await call('/api/auth/delete', 'Mako', {});
    const v = (await call('/api/clans/mine', 'Orbit')).j.clan as ClanView;
    expect(v.people.map((p) => p.callsign)).toEqual(['Orbit']); expect(JSON.stringify(v.log)).not.toContain('Mako');
    expect((await call('/api/admin/clan/remove', undefined, { clanId: c.id })).status).toBe(404);
    expect((await call('/api/admin/clan/remove', undefined, { clanId: c.id }, true)).status).toBe(200);
    expect((await call('/api/clans/mine', 'Orbit')).j).toEqual({ clan: null });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advanceCup, clanScore, cupAwards, recordCupMatch, seedBracket, CUP_RULES, type Cup, type CupEntry } from '../src/core/clans/cup';
import { startServer } from '../server/index';

const H = 3_600_000;
const t0 = '2026-12-20T00:00:00.000Z';
const at = (h: number) => new Date(Date.parse(t0) + h * H).toISOString();
const entry = (tag: string, members: string[]): CupEntry => ({ tag, name: `Clan ${tag}`, color: '#baff86', members, enteredAt: t0 });
const cup = (entries: CupEntry[], size: 4 | 8 = 4): Cup => ({ id: 'c1', name: 'Test Cup', hostId: 'p', hostName: 'Host', size, seed: 'seed-1', createdAt: t0, startsAt: t0, status: 'open', entries, rounds: [] });

describe('Clan Cups rules (0.3.12)', () => {
  it('seeds deterministically and spreads byes', () => {
    const c = cup([entry('AA', ['a']), entry('BB', ['b']), entry('CC', ['c'])]);
    const p1 = seedBracket(c), p2 = seedBracket(c);
    expect(p1).toEqual(p2);
    expect(p1).toHaveLength(2);
    expect(p1.filter((p) => !p.a || !p.b)).toHaveLength(1);
    expect(p1.flatMap((p) => [p.a, p.b]).filter(Boolean).sort()).toEqual(['AA', 'BB', 'CC']);
  });

  it('scores the best members who played enough', () => {
    const e = entry('AA', ['a', 'b', 'c', 'd', 'e']);
    const s = clanScore(e, { a: { matches: 2, profit: 300 }, b: { matches: 1, profit: -50 }, c: { matches: 1, profit: 120 }, d: { matches: 1, profit: 80 }, e: { matches: 0, profit: 999 } });
    expect(s.score).toBe(500); // 300 + 120 + 80, best three; e did not play
    expect(s.matches).toBe(5);
  });

  it('runs a 4-clan cup to a champion and awards every member', () => {
    const c = cup([entry('AA', ['a1', 'a2']), entry('BB', ['b1']), entry('CC', ['c1']), entry('DD', ['d1'])]);
    expect(advanceCup(c, at(-1)).changed).toBe(false);
    advanceCup(c, at(0));
    expect(c.status).toBe('running');
    expect(c.rounds[0].pairings).toHaveLength(2);
    // Before the round: matches don't count. During: they do. Eliminated clans' matches never count.
    expect(recordCupMatch(c, 'a1', at(-0.5), 1000)).toBe(false);
    const profit: Record<string, number> = { a1: 400, a2: 100, b1: 200, c1: -100, d1: 50 };
    for (const [pid, p] of Object.entries(profit)) expect(recordCupMatch(c, pid, at(2), p)).toBe(true);
    advanceCup(c, at(CUP_RULES.roundHours));
    expect(c.rounds[0].settled).toBe(true);
    expect(c.rounds).toHaveLength(2);
    const finalists = [c.rounds[1].pairings[0].a, c.rounds[1].pairings[0].b];
    const semiWinners = c.rounds[0].pairings.map((p) => p.winner);
    expect(finalists).toEqual(semiWinners);
    const [x, y] = finalists as string[];
    const mem = (tag: string) => c.entries.find((e) => e.tag === tag)!.members[0];
    recordCupMatch(c, mem(x), at(CUP_RULES.roundHours + 1), 10);
    recordCupMatch(c, mem(y), at(CUP_RULES.roundHours + 1), 20);
    const r = advanceCup(c, at(CUP_RULES.roundHours * 2));
    expect(r.finished).toBe(true);
    expect(c.status).toBe('done');
    expect(c.placements!.find((p) => p.place === 1)!.tag).toBe(y);
    expect(c.placements!.filter((p) => p.place === 3)).toHaveLength(2);
    const awards = cupAwards(c);
    const champs = awards.filter((a) => a.prize.place === 1);
    expect(champs.map((a) => a.playerId)).toEqual(c.entries.find((e) => e.tag === y)!.members);
    expect(awards).toHaveLength(5); // every member of all four clans places 1st, 2nd or 3rd
    expect(awards.every((a) => 'title' in a.prize && !('cash' in a.prize))).toBe(true);
  });

  it('breaks ties on matches played, then seed; cancels a cup with too few clans', () => {
    const c = cup([entry('AA', ['a']), entry('BB', ['b'])]);
    advanceCup(c, at(0));
    recordCupMatch(c, 'a', at(1), 0); recordCupMatch(c, 'b', at(1), 0); recordCupMatch(c, 'b', at(2), 0);
    advanceCup(c, at(CUP_RULES.roundHours));
    expect(c.status).toBe('done');
    expect(c.placements![0].tag).toBe('BB');
    const lonely = cup([entry('AA', ['a'])]);
    advanceCup(lonely, at(0));
    expect(lonely.status).toBe('cancelled');
  });
});

describe('Clan Cups server (0.3.12)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const dataDir = mkdtempSync(join(tmpdir(), 'null-cups-'));
  const req = async (path: string, body?: unknown, token?: string, admin?: string) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(admin ? { 'x-admin-token': admin } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (await r.json()) as any };
  };
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, SEASON_ID: 's0', ADMIN_TOKEN: 'test-admin-secret' }, () => {}); });
  afterAll(async () => { await srv?.close(); });

  it('only Supporters host and enter; the admin grant is secret-protected; prizes land on the player', async () => {
    const sign = async (cs: string) => (await req('/api/auth/signup', { email: `${cs}@example.com`, callsign: cs, password: 'correct-horse' })).json.token as string;
    const host = await sign('HostOne'), free = await sign('FreeTwo'), sup2 = await sign('SupThree');
    const startsAt = new Date(Date.now() + 60 * 60_000).toISOString();
    expect((await req('/api/cups/create', { name: 'Friday Cup', size: 4, startsAt }, host)).status).toBe(403);
    expect((await req('/api/admin/supporter', { callsign: 'HostOne', days: 30 }, undefined, 'wrong-secret-xx')).status).toBe(404);
    const g = await req('/api/admin/supporter', { callsign: 'HostOne', days: 30 }, undefined, 'test-admin-secret');
    expect(g.status).toBe(200);
    expect(g.json.supporter.active).toBe(true);
    await req('/api/admin/supporter', { callsign: 'SupThree', days: 30 }, undefined, 'test-admin-secret');
    expect((await req('/api/auth/me', undefined, host)).json.account.supporter.active).toBe(true);
    const made = await req('/api/cups/create', { name: 'Friday Cup', size: 4, startsAt }, host);
    expect(made.status).toBe(201);
    const cupId = made.json.cup.id;
    expect((await req('/api/cups/enter', { cupId, tag: 'SIG', clanName: 'Signal Room' }, free)).status).toBe(403);
    expect((await req('/api/cups/enter', { cupId, tag: 'SIG', clanName: 'Signal Room', color: '#edca77' }, host)).status).toBe(200);
    expect((await req('/api/cups/enter', { cupId, tag: 'WIR', clanName: 'Wire Tap' }, sup2)).status).toBe(200);
    const list = await req('/api/cups');
    expect(list.json.billing).toBe(false);
    const pub = list.json.cups.find((c: any) => c.id === cupId);
    expect(pub.seed).toBeUndefined();
    expect(pub.entries.map((e: any) => e.members[0])).toEqual(['HostOne', 'SupThree']);
    // Run it: start, a match each, end of round -> champion gets a trophy.
    const hub = srv.hub;
    const cup = hub.cups.get(cupId)!;
    hub.tickCups(cup.startsAt);
    expect(cup.status).toBe('running');
    const pid = (cs: string) => hub.accounts.byPlayer(hub.cups.get(cupId)!.entries.find((e) => e.tag === cs)!.members[0])!.playerId;
    const mid = new Date(Date.parse(cup.startsAt) + 60_000).toISOString();
    hub.cups.recordMatch(pid('SIG'), mid, 250);
    hub.cups.recordMatch(pid('WIR'), mid, 100);
    const live = (await req('/api/cups')).json.cups.find((c: any) => c.id === cupId);
    expect(live.rounds[0].tally).toBeUndefined();
    const lr = live.rounds[live.rounds.length - 1];
    expect(lr.tally).toBeUndefined();
    expect([lr.pairings[0].scoreA, lr.pairings[0].scoreB].sort((x: number, y: number) => x - y)).toEqual([100, 250]);
    hub.tickCups(cup.rounds[cup.rounds.length - 1].endsAt);
    expect(cup.status).toBe('done');
    const me = await req('/api/auth/me', undefined, host);
    expect(me.json.trophies[0]).toMatchObject({ place: 1, trophy: 'gold', title: 'Cup Champion', tag: 'SIG' });
  });

  it('monthly championship: admin-only, free entry route, 18+ and terms, payout recorded then marked paid', async () => {
    const sign = async (cs: string) => (await req('/api/auth/signup', { email: `${cs}@example.com`, callsign: cs, password: 'correct-horse' })).json.token as string;
    const sup = await sign('ChampSup'), grinder = await sign('Grinder'), newbie = await sign('Newbie');
    await req('/api/admin/supporter', { callsign: 'ChampSup', days: 30 }, undefined, 'test-admin-secret');
    const startsAt = new Date(Date.now() + 60 * 60_000).toISOString();
    const terms = 'Prize paid by the operator within 30 days to the winning clan players, split equally. 18+ only.';
    expect((await req('/api/admin/championship', { size: 4, startsAt, amount: 500, currency: 'AUD', terms }, sup)).status).toBe(404);
    const made = await req('/api/admin/championship', { size: 4, startsAt, amount: 500, currency: 'AUD', terms }, undefined, 'test-admin-secret');
    expect(made.status).toBe(201);
    expect(made.json.cup.official.prize.label).toBe('A$500');
    const cupId = made.json.cup.id;
    const ok = { cupId, confirmAge: true, acceptTerms: true };
    expect((await req('/api/cups/enter', { ...ok, tag: 'NEW', clanName: 'New Clan' }, newbie)).status).toBe(403);
    expect((await req('/api/cups/enter', { cupId, tag: 'SUP', clanName: 'Sup Clan', acceptTerms: true }, sup)).status).toBe(400);
    expect((await req('/api/cups/enter', { ...ok, tag: 'SUP', clanName: 'Sup Clan' }, sup)).status).toBe(200);
    const hub = srv.hub;
    const gp = hub.store.get(hub.accounts.session(grinder)!.playerId)!;
    gp.season.matches = 10; // free entry: enough online ranked matches this season
    expect((await req('/api/cups/enter', { ...ok, tag: 'GRD', clanName: 'Grinders' }, grinder)).status).toBe(200);
    const cup = hub.cups.get(cupId)!;
    hub.tickCups(cup.startsAt);
    const last = () => cup.rounds[cup.rounds.length - 1];
    hub.cups.recordMatch(gp.id, new Date(Date.parse(last().startsAt) + 60_000).toISOString(), 900);
    hub.tickCups(last().endsAt);
    expect(cup.status).toBe('done');
    const pub = (await req('/api/cups')).json.cups.find((c: any) => c.id === cupId);
    expect(pub.official.payouts).toEqual([expect.objectContaining({ tag: 'GRD', place: 1, amount: 500, perPlayer: 500, members: ['Grinder'], status: 'pending' })]);
    expect((await req('/api/admin/payout', { cupId, tag: 'GRD' }, undefined, 'test-admin-secret')).json.cup.official.payouts[0].status).toBe('paid');
  });
});

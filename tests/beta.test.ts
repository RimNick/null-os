import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { ADMIN_PAGE } from '../server/admin-page';
import { BETA_CLOSED, BETA_OPEN_MESSAGE } from '../server/beta';

const ADMIN = 'admin-secret-for-tests';
type Srv = Awaited<ReturnType<typeof startServer>>;
async function until(f: () => unknown, ms = 5000) { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)); } }

describe('closed beta', () => {
  let srv: Srv | undefined;
  const clients: NetClient[] = [];
  afterEach(async () => { clients.splice(0).forEach((c) => c.disconnect()); await srv?.close(); srv = undefined; });
  const boot = async (env: Record<string, string> = {}) => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-beta-')), ADMIN_TOKEN: ADMIN, BETA_TESTERS: '3', TRUST_PROXY: '1', QUEUE_WAIT_SECONDS: '60', ...env }, () => {}); };
  const req = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(`http://127.0.0.1:${srv!.port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN, ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (await r.json()) as any };
  };
  let visitor = 0;
  const signup = (n: number, headers: Record<string, string> = { 'x-forwarded-for': `10.1.0.${++visitor}` }) => req('/api/auth/signup', { email: `p${n}@example.com`, callsign: `Player${n}`, password: 'correct-horse' }, headers);
  const join1 = async (token: string) => {
    const c = new NetClient(`ws://127.0.0.1:${srv!.port}/ws`, { name: 'x', session: token });
    const queue: Extract<ServerMsg, { t: 'queue' }>[] = [], told: string[] = [];
    c.on('queue', (m) => queue.push(m)); c.on('announce', (m) => told.push(m.text));
    let up = false; c.on('welcome', () => { up = true; });
    clients.push(c); c.connect(); await until(() => up);
    return { queue, told, find: (mode: 'ranked' | 'casual' | 'standing') => c.send({ t: 'queue', format: 'solo', preset: 'standard', market: 'synthetic', mode }) };
  };

  it('takes the first players only, and the website sees numbers but no names', async () => {
    await boot();
    for (let i = 1; i <= 3; i++) expect((await signup(i)).status).toBe(201);
    const no = await signup(4);
    expect([no.status, no.json.error]).toEqual([403, expect.stringContaining('all 3 spots are taken')]);
    const pub = (await req('/api/beta')).json;
    expect(pub).toEqual({ spots: 3, taken: 3, left: 0, signups: false, live: false, download: null });
    // Players who are in can still sign in.
    expect((await req('/api/auth/login', { id: 'Player1', password: 'correct-horse' })).status).toBe(200);
    // The panel lists them, newest first; more spots let more in; a deleted player frees a spot.
    const list = (await req('/api/admin/beta')).json;
    expect(list.testers.map((t: any) => [t.n, t.callsign])).toEqual([[3, 'Player3'], [2, 'Player2'], [1, 'Player1']]);
    await req('/api/admin/player/delete', { playerId: list.testers[0].playerId, confirm: 'Player3' });
    expect((await signup(4)).status).toBe(201);
    expect((await signup(5)).status).toBe(403);
    expect((await req('/api/admin/beta/spots', { spots: 0 })).status).toBe(400);
    expect((await req('/api/admin/beta/spots', { spots: 4 })).json.left).toBe(1);
    expect((await signup(5)).status).toBe(201);
  });

  it('keeps the owner out of the count', async () => {
    await boot({ DEVELOPER_ACCOUNTS: 'P1@example.com' });
    await signup(1); await signup(2);
    let b = (await req('/api/admin/beta')).json;
    expect([b.taken, b.team[0].callsign]).toEqual([1, 'Player1']);
    await req('/api/admin/player/flag', { playerId: b.testers[0].playerId, flag: 'team', on: true });
    b = (await req('/api/admin/beta')).json;
    expect([b.taken, b.team.length]).toEqual([0, 2]);
  });

  it('refuses every online queue until the button is pressed, then lets everyone in, and survives a restart', async () => {
    const DATA_DIR = mkdtempSync(join(tmpdir(), 'null-beta-'));
    await boot({ DATA_DIR });
    const token = (await signup(1)).json.token as string;
    const a = await join1(token);
    for (const mode of ['ranked', 'casual', 'standing'] as const) {
      a.queue.length = 0; a.find(mode); await until(() => a.queue.length);
      expect(a.queue[0]).toMatchObject({ state: 'idle', reason: BETA_CLOSED });
    }
    expect((await req('/api/admin/beta/open', { open: true }, { 'x-admin-token': 'wrong' })).status).toBe(404);
    expect((await req('/api/admin/beta/open', { open: true })).json.live).toBe(1);
    expect((await req('/api/admin/beta/open', { open: true })).status).toBe(409);
    await until(() => a.told.includes(BETA_OPEN_MESSAGE));
    a.queue.length = 0; a.find('casual'); await until(() => a.queue.some((m) => m.state === 'searching'));
    expect((await req('/api/beta')).json.live).toBe(true);
    // Closing again empties the queue.
    a.queue.length = 0; await req('/api/admin/beta/open', { open: false });
    await until(() => a.queue.some((m) => m.state === 'idle' && m.reason === BETA_CLOSED));
    await req('/api/admin/beta/open', { open: true });
    clients.splice(0).forEach((c) => c.disconnect()); await srv!.close();
    await boot({ DATA_DIR });
    expect((await req('/api/beta')).json).toMatchObject({ taken: 1, live: true });
  });

  it('does nothing on a server without a beta', async () => {
    await boot({ BETA_TESTERS: '' });
    expect((await req('/api/beta')).status).toBe(404);
    expect((await req('/api/admin/beta/open', { open: true })).status).toBe(409);
    for (let i = 1; i <= 4; i++) expect((await signup(i)).status).toBe(201);
    const a = await join1((await signup(5)).json.token);
    a.find('casual'); await until(() => a.queue.some((m) => m.state === 'searching'));
  });

  it('counts sign-up attempts per visitor behind a proxy', async () => {
    await boot({ BETA_TESTERS: '50' });
    for (let i = 1; i <= 15; i++) expect((await signup(i, { 'x-forwarded-for': `10.0.0.${i}, 1.2.3.4` })).status).toBe(201);
    let last = 0;
    for (let i = 0; i < 13; i++) last = (await req('/api/auth/login', { id: 'x', password: 'x' }, { 'x-forwarded-for': '9.9.9.9' })).status;
    expect(last).toBe(429);
  });

  it('the panel page still parses', () => {
    const js = /<script>([\s\S]*)<\/script>/.exec(ADMIN_PAGE)![1];
    expect(() => new Function(js)).not.toThrow();
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';

type Srv = Awaited<ReturnType<typeof startServer>>;
let srv: Srv;
const dataDir = mkdtempSync(join(tmpdir(), 'null-acc-'));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const api = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(`http://127.0.0.1:${srv.port}/api/auth/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json()) as any, cors: r.headers.get('access-control-allow-origin') };
};

beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, SEASON_ID: 's0' }, () => {}); });
afterAll(async () => { await srv?.close(); });

describe('player accounts (0.3.9)', () => {
  it('sign up, sign in, me, wrong password, duplicates, change password, delete', async () => {
    const up = await api('signup', { email: 'ana@example.com', callsign: 'Ana_1', password: 'correct-horse' });
    expect(up.status).toBe(201);
    expect(up.cors).toBe('*');
    expect(up.json.account.callsign).toBe('Ana_1');
    expect(up.json.account.hash).toBeUndefined();
    expect((await api('signup', { email: 'ANA@example.com', callsign: 'Other', password: 'correct-horse' })).status).toBe(409);
    expect((await api('signup', { email: 'b@example.com', callsign: 'ana_1', password: 'correct-horse' })).status).toBe(409);
    expect((await api('signup', { email: 'c@example.com', callsign: 'Cee', password: 'short' })).status).toBe(400);
    expect((await api('login', { id: 'ana_1', password: 'nope-nope' })).status).toBe(401);
    const li = await api('login', { id: 'ANA@example.com', password: 'correct-horse' });
    expect(li.status).toBe(200);
    const me = await api('me', undefined, li.json.token);
    expect(me.json.account.email).toBe('ana@example.com');
    expect(me.json.bank.net).toBe(0);
    expect((await api('password', { old: 'wrong', password: 'new-password-1' }, li.json.token)).status).toBe(401);
    expect((await api('password', { old: 'correct-horse', password: 'new-password-1' }, li.json.token)).status).toBe(200);
    expect((await api('login', { id: 'Ana_1', password: 'new-password-1' })).status).toBe(200);
    // Stored file has no plaintext password.
    srv.hub.accounts.flush();
    const raw = readFileSync(join(dataDir, 'accounts.json'), 'utf8');
    expect(raw).not.toContain('new-password-1');
    expect(raw).not.toContain(li.json.token);
    expect((await api('delete', {}, li.json.token)).status).toBe(200);
    expect((await api('me', undefined, li.json.token)).status).toBe(401);
    expect((await api('login', { id: 'Ana_1', password: 'new-password-1' })).status).toBe(401);
  });

  it('requires an account to play online; a signed-in client plays under its callsign', async () => {
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const guest = new NetClient(url, { name: 'Guest' });
    guest.connect();
    const t0 = Date.now();
    while (guest.status !== 'error' && Date.now() - t0 < 5000) await wait(25);
    expect(guest.status).toBe('error');
    expect(guest.lastError).toMatch(/Sign in/);
    const up = await api('signup', { email: 'zed@example.com', callsign: 'Zed', password: 'zed-password' });
    const c = new NetClient(url, { name: 'whatever', session: up.json.token });
    c.connect();
    const t1 = Date.now();
    while (!c.online && Date.now() - t1 < 5000) await wait(25);
    expect(c.online).toBe(true);
    expect(c.name).toBe('Zed');
    expect(c.playerId).toBe(up.json.account.playerId);
    c.disconnect();
  });
  it('friends: add by callsign, live presence, no emails, remove (0.3.10)', async () => {
    const f1 = await api('signup', { email: 'fay@example.com', callsign: 'Fay', password: 'friend-pass-1' });
    const f2 = await api('signup', { email: 'gus@example.com', callsign: 'Gus', password: 'friend-pass-2' });
    expect((await api('friends', { callsign: 'nobody_here' }, f1.json.token)).status).toBe(404);
    expect((await api('friends', { callsign: 'Fay' }, f1.json.token)).status).toBe(400);
    expect((await api('friends', { callsign: 'Gus' })).status).toBe(401);
    let r = await api('friends', { callsign: 'gus' }, f1.json.token);
    expect(r.status).toBe(200);
    expect(r.json.friends).toEqual([{ callsign: 'Gus', online: false, status: 'offline', rank: null, seasonBank: 0 }]);
    expect(JSON.stringify(r.json)).not.toContain('@');
    // Gus connects: Fay sees him online.
    const net = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: 'x', rank: 'Silver I', session: f2.json.token });
    net.connect();
    for (let i = 0; i < 100 && !net.online; i++) await wait(30);
    r = await api('friends', undefined, f1.json.token);
    expect(r.json.friends[0]).toMatchObject({ callsign: 'Gus', online: true, status: 'idle', rank: 'Silver I' });
    net.disconnect();
    r = await api('friends/remove', { callsign: 'Gus' }, f1.json.token);
    expect(r.json.friends).toEqual([]);
  });
});

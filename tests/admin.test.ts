import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';

const ADMIN = 'admin-secret-for-tests';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('developer panel (0.3.14)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const dataDir = mkdtempSync(join(tmpdir(), 'null-admin-'));
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, ADMIN_TOKEN: ADMIN }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  const req = async (path: string, body?: unknown, admin = true, token?: string) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(admin ? { 'x-admin-token': ADMIN } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, json: (() => { try { return JSON.parse(text); } catch { return text; } })() as any, type: r.headers.get('content-type') };
  };

  it('serves the panel page and refuses the API without the key', async () => {
    const page = await req('/admin', undefined, false);
    expect(page.status).toBe(200);
    expect(page.type).toContain('text/html');
    expect(String(page.json)).toContain('NULL developer panel');
    expect((await req('/api/admin/overview', undefined, false)).status).toBe(404);
    expect((await req('/api/admin/overview')).status).toBe(200);
  });

  it('search, money, supporter, message (live + inbox), kick, ban, password reset, rename, delete, cups, audit', async () => {
    const up = await req('/api/auth/signup', { email: 'dev@example.com', callsign: 'DevTarget', password: 'correct-horse' }, false);
    const token = up.json.token as string;
    const found = await req('/api/admin/players?q=devtar');
    expect(found.json.total).toBe(1);
    const pid = found.json.players[0].playerId as string;
    // Money: needs a reason; applied and recorded.
    expect((await req('/api/admin/player/bank', { playerId: pid, delta: 500 })).status).toBe(400);
    expect((await req('/api/admin/player/bank', { playerId: pid, delta: 500, reason: 'tournament compensation' })).json.bank.net).toBe(500);
    expect((await req('/api/admin/player/bank', { playerId: pid, delta: -120.5, reason: 'correction' })).json.bank.net).toBe(379.5);
    expect((await req('/api/admin/player/supporter', { playerId: pid, days: 7 })).json.supporter.active).toBe(true);
    // Message while offline lands in the inbox; delivered on connect.
    expect((await req('/api/admin/message', { playerId: pid, text: 'Welcome to the beta!' })).json.live).toBe(0);
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const c = new NetClient(url, { name: 'x', session: token });
    const got: string[] = [];
    c.on('announce', (m) => got.push(m.text));
    c.connect();
    await wait(400);
    expect(got).toEqual(['Welcome to the beta!']);
    expect((await req('/api/admin/message', { all: true, text: 'Maintenance at 9 PM' })).json.live).toBe(1);
    await wait(200);
    expect(got).toEqual(['Welcome to the beta!', 'Maintenance at 9 PM']);
    const detail = await req(`/api/admin/player?id=${pid}`);
    expect(detail.json.online).toBe(true);
    expect(detail.json.adjustments).toHaveLength(2);
    expect(detail.json.inbox.every((m: any) => m.delivered)).toBe(true);
    // Kick, then ban: sign-in refused while banned; unban restores it.
    expect((await req('/api/admin/player/kick', { playerId: pid })).json.kicked).toBe(true);
    c.disconnect();
    expect((await req('/api/admin/player/ban', { playerId: pid })).status).toBe(400);
    await req('/api/admin/player/ban', { playerId: pid, reason: 'testing', days: 1 });
    expect((await req('/api/auth/login', { id: 'DevTarget', password: 'correct-horse' }, false)).status).toBe(403);
    expect((await req('/api/auth/me', undefined, false, token)).status).toBe(401); // sessions revoked
    await req('/api/admin/player/unban', { playerId: pid });
    expect((await req('/api/auth/login', { id: 'DevTarget', password: 'correct-horse' }, false)).status).toBe(200);
    // Password reset returns a temporary password that works once given.
    const temp = (await req('/api/admin/player/password', { playerId: pid })).json.temporaryPassword as string;
    expect((await req('/api/auth/login', { id: 'DevTarget', password: 'correct-horse' }, false)).status).toBe(401);
    expect((await req('/api/auth/login', { id: 'DevTarget', password: temp }, false)).status).toBe(200);
    expect((await req('/api/admin/player/rename', { playerId: pid, callsign: 'Renamed_1' })).json.callsign).toBe('Renamed_1');
    // Cups: create, change date and size, remove a clan, cancel.
    const startsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const cup = (await req('/api/admin/cup/create', { name: 'Admin Cup', size: 8, startsAt })).json.cup as string;
    const later = new Date(Date.now() + 5 * 86_400_000).toISOString();
    expect((await req('/api/admin/cup/update', { cupId: cup, startsAt: later, size: 4, name: 'Admin Cup II' })).status).toBe(200);
    let cups = (await req('/api/admin/cups')).json.cups;
    expect(cups.find((x: any) => x.id === cup)).toMatchObject({ name: 'Admin Cup II', size: 4, startsAt: later });
    expect((await req('/api/cups', undefined, false)).json.cups.find((x: any) => x.id === cup).startsAt).toBe(later); // players see it at once
    srv.hub.cups.enter(pid, { cupId: cup, tag: 'DEV', clanName: 'Dev Clan' });
    expect((await req('/api/admin/cup/remove-entry', { cupId: cup, tag: 'DEV' })).status).toBe(200);
    expect((await req('/api/admin/cup/cancel', { cupId: cup })).status).toBe(200);
    cups = (await req('/api/admin/cups')).json.cups;
    expect(cups.find((x: any) => x.id === cup).status).toBe('cancelled');
    // Delete needs the exact callsign.
    expect((await req('/api/admin/player/delete', { playerId: pid, confirm: 'nope' })).status).toBe(400);
    expect((await req('/api/admin/player/delete', { playerId: pid, confirm: 'Renamed_1' })).status).toBe(200);
    expect((await req('/api/admin/players?q=renamed')).json.total).toBe(0);
    // Every action is in the audit log, on disk too.
    const log = (await req('/api/admin/audit')).json.audit.map((e: any) => e.action);
    for (const a of ['bank', 'supporter', 'message', 'broadcast', 'kick', 'ban', 'unban', 'password-reset', 'rename', 'cup-create', 'cup-update', 'cup-remove-entry', 'cup-cancel', 'delete']) expect(log).toContain(a);
    expect(readFileSync(join(dataDir, 'admin-log.jsonl'), 'utf8')).toContain('tournament compensation');
  });
});

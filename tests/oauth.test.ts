import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { PROVIDERS } from '../server/oauth';

describe('Continue with Google / Discord / Microsoft (0.3.14)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  let mock: Server;
  let user: Record<string, unknown> = {};
  const tokenCalls: URLSearchParams[] = [];
  beforeAll(async () => {
    mock = createServer((req, res) => {
      let b = ''; req.on('data', (c) => { b += c; });
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        if (req.url === '/token') { tokenCalls.push(new URLSearchParams(b)); res.end(JSON.stringify({ access_token: 'at_1' })); }
        else res.end(JSON.stringify(req.headers.authorization === 'Bearer at_1' ? user : {}));
      });
    });
    await new Promise<void>((r) => mock.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(mock.address() as { port: number }).port}`;
    for (const p of [PROVIDERS.google, PROVIDERS.discord]) { p.token = `${base}/token`; p.user = `${base}/user`; }
    srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-oauth-')), SERVER_URL: 'https://api.null.example', PUBLIC_URL: 'https://null.example', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', DISCORD_CLIENT_ID: 'did', DISCORD_CLIENT_SECRET: 'dsec' }, () => {});
  });
  afterAll(async () => { await srv?.close(); await new Promise<void>((r) => mock.close(() => r())); });
  const http = (path: string, body?: unknown) => fetch(`http://127.0.0.1:${srv.port}${path}`, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

  it('lists only providers with keys', async () => {
    const j = await (await http('/api/oauth/providers')).json();
    expect(j.providers.map((p: any) => p.id)).toEqual(['google', 'discord']);
    expect((await http('/api/oauth/microsoft/start?poll=' + 'x'.repeat(40))).status).toBe(404);
  });

  it('program flow: browser sign-in, program polls and gets a session; PKCE and redirect are right', async () => {
    const poll = 'p'.repeat(48);
    const start = await http(`/api/oauth/google/start?poll=${poll}`);
    expect(start.status).toBe(302);
    const loc = new URL(start.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(loc.searchParams.get('redirect_uri')).toBe('https://api.null.example/api/oauth/google/callback');
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    expect((await (await http('/api/oauth/poll', { poll })).json()).pending).toBe(true);
    user = { sub: 'g-123', email: 'newbie@gmail.com', email_verified: true, given_name: 'Ava Lee' };
    const cb = await http(`/api/oauth/google/callback?code=abc&state=${loc.searchParams.get('state')}`);
    expect(cb.status).toBe(200);
    expect(await cb.text()).toContain('Signed in to NULL as AvaLee');
    expect(tokenCalls.at(-1)!.get('code_verifier')).toBeTruthy();
    const got = await (await http('/api/oauth/poll', { poll })).json();
    expect(got.account.callsign).toBe('AvaLee');
    expect(got.token).toBeTruthy();
    const me = await (await fetch(`http://127.0.0.1:${srv.port}/api/auth/me`, { headers: { authorization: `Bearer ${got.token}` } })).json();
    expect(me.account.email).toBe('newbie@gmail.com');
    // A used state cannot be replayed.
    expect((await http(`/api/oauth/google/callback?code=abc&state=${loc.searchParams.get('state')}`)).status).toBe(400);
  });

  it('website flow: one-time code in the fragment, redeemed once; foreign return URLs refused; verified email links', async () => {
    const sign = await (await http('/api/auth/signup', { email: 'existing@example.com', callsign: 'Existing', password: 'correct-horse' })).json();
    expect((await http('/api/oauth/discord/start?return=https://evil.example/')).status).toBe(400);
    const start = await http('/api/oauth/discord/start?return=' + encodeURIComponent('https://null.example/#account'));
    const state = new URL(start.headers.get('location')!).searchParams.get('state');
    user = { id: 'd-9', email: 'existing@example.com', verified: true, username: 'exist' };
    const cb = await http(`/api/oauth/discord/callback?code=x&state=${state}`);
    expect(cb.status).toBe(302);
    const back = cb.headers.get('location')!;
    expect(back.startsWith('https://null.example/#oauth=')).toBe(true);
    const code = back.split('#oauth=')[1];
    const r = await (await http('/api/oauth/redeem', { code })).json();
    expect(r.account.id).toBe(sign.account.id); // linked to the existing account by verified email
    expect((await http('/api/oauth/redeem', { code })).status).toBe(401); // single use
  });
});

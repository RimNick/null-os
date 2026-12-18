/**
 * Screenshot helper (0.3.12): starts a local server and fills it with demo Clan Cups so the UI has something to show.
 * Demo accounts and clans only, on a throwaway data folder. Never run against a real server's data.
 *   npx vite-node scripts/demo-cups-server.ts
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';

const dir = mkdtempSync(join(tmpdir(), 'null-cups-demo-'));
const srv = await startServer({ PORT: '8787', HOST: '127.0.0.1', DATA_DIR: dir, ADMIN_TOKEN: 'demo-admin', ACCOUNTS: 'optional', SERVER_URL: 'http://127.0.0.1:8787', PUBLIC_URL: 'http://localhost:4173', GOOGLE_CLIENT_ID: 'demo', GOOGLE_CLIENT_SECRET: 'demo', DISCORD_CLIENT_ID: 'demo', DISCORD_CLIENT_SECRET: 'demo', MICROSOFT_CLIENT_ID: 'demo', MICROSOFT_CLIENT_SECRET: 'demo' }, () => {});
const base = `http://127.0.0.1:${srv.port}`;
const post = async (path: string, body: unknown, token?: string, admin = false) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(admin ? { 'x-admin-token': 'demo-admin' } : {}) }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(`${path}: ${j.error}`); return j;
};
const users: Record<string, string> = {};
for (const cs of ['Nick', 'Vega', 'Orbit', 'Kestrel', 'Mako', 'Juno', 'Rook', 'Tally']) {
  users[cs] = (await post('/api/auth/signup', { email: `${cs.toLowerCase()}@demo.invalid`, callsign: cs, password: 'demo-password' })).token;
  await post('/api/admin/supporter', { callsign: cs, days: 30 }, undefined, true);
}
const hub = srv.hub;
const soon = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const terms = 'Prize paid by the NULL team by bank transfer within 30 days of the final, split equally between the winning clan\'s players. Entrants must be 18 or older. Free entry with 10 online ranked matches this season. Demo terms for screenshots.';
const champ = await post('/api/admin/championship', { name: 'January Clan Championship', size: 8, startsAt: soon(24 * 6), amount: 500, currency: 'AUD', terms }, undefined, true);
const clans = [['SIG', 'Signal Room', '#baff86'], ['GEX', 'Grand Exchange', '#edca77'], ['CULT', 'Candle Cult', '#b48cff'], ['MOE', 'Margin of Error', '#6fc3ff'], ['NOX', 'Noxus Capital', '#ff8a7a']];
const who = ['Vega', 'Orbit', 'Kestrel', 'Mako', 'Juno'];
for (let i = 0; i < clans.length; i++) await post('/api/cups/enter', { cupId: champ.cup.id, tag: clans[i][0], clanName: clans[i][1], color: clans[i][2], confirmAge: true, acceptTerms: true }, users[who[i]]);
// A running supporter cup with live scores.
const live = await post('/api/cups/create', { name: 'Friday Night Cup', size: 4, startsAt: soon(1) }, users.Vega);
for (let i = 0; i < 4; i++) await post('/api/cups/enter', { cupId: live.cup.id, tag: clans[i][0], clanName: clans[i][1], color: clans[i][2] }, users[who[i]]);
await post('/api/cups/enter', { cupId: live.cup.id, tag: 'SIG' }, users.Rook);
const c = hub.cups.get(live.cup.id)!;
c.startsAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
hub.tickCups();
const pid = (cs: string) => hub.store.get(hub.accounts.session(users[cs])!.playerId)!.id;
const now = new Date().toISOString();
for (const [cs, p] of [['Vega', 412.5], ['Rook', 133.1], ['Orbit', 220.4], ['Kestrel', -80.2], ['Mako', 310.9]] as const) hub.cups.recordMatch(pid(cs), now, p);
// An open cup with room.
const open = await post('/api/cups/create', { name: 'Weekend Blitz Cup', size: 8, startsAt: soon(30) }, users.Juno);
await post('/api/cups/enter', { cupId: open.cup.id, tag: 'NOX', clanName: 'Noxus Capital', color: '#ff8a7a' }, users.Juno);
await post('/api/cups/enter', { cupId: open.cup.id, tag: 'MOE', clanName: 'Margin of Error', color: '#6fc3ff' }, users.Mako);
writeFileSync('/tmp/cups-demo.json', JSON.stringify({ base, nick: { token: users.Nick, callsign: 'Nick', email: 'nick@demo.invalid' } }));
console.log('demo cups server ready on', base);

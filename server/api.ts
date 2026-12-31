import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AccountError, isSupporter, publicAccount, type Account } from './accounts';
import { CHAMPIONSHIP_RULES, CUP_RULES } from '../src/core/clans/cup';
import { CURRENT_SEASON } from '../src/core/season/season';
import { publicCup } from './cups';
import { adminApi } from './admin';
import { donePage, enabledProviders } from './oauth';
import { isBanned } from './store';
import { latestUpdate } from './updates';
import { isDeveloper, signGrant } from '../src/node/devtrade/grant';
import { applyEvent, billingEnabled, checkoutUrl, portalUrl, verifySignature } from './billing';
import type { Hub } from './hub';

/**
 * ACCOUNT API (0.3.9), used by the program and the website.
 *   POST /api/auth/signup   { email, callsign, password }  -> { account, token }
 *   POST /api/auth/login    { id, password }               -> { account, token }   (id = email or callsign)
 *   GET  /api/auth/me       Authorization: Bearer <token>  -> { account, bank }
 *   POST /api/auth/password { old, password }  (Bearer)    -> { ok }
 *   POST /api/auth/callsign { callsign }       (Bearer)    -> { account }   (0.3.16)
 *   POST /api/auth/logout   (Bearer)                       -> { ok }
 *   POST /api/auth/delete   (Bearer)                       -> { ok }
 *   GET  /api/auth/developer (Bearer) -> { grant }  0.3.22: signed Developer-tab grant, only for DEVELOPER_ACCOUNTS (404 for everyone else)
 *   GET  /api/beta                                       -> { spots, taken, left, signups, live, download }: the beta tracker on the website (404 with no beta)
 *   GET  /api/season         (Bearer optional) -> SeasonBoard: the global leaderboard, and your own place and milestones
 * Online clans (server/clans.ts), after 0.3.65. Reading is open to all; the rest needs an account:
 *   GET  /api/clans?sort=week|season&q=                  -> ClanList: the top clans, and where yours stands
 *   GET  /api/clans/view?id=                             -> ClanView (invite code and log only for members)
 *   GET  /api/clans/mine (Bearer)                        -> { clan: ClanView | null }; every POST below answers the same
 *   POST /api/clans/create { name, tag, motto, color, shape, symbol, open } | join { id } or { code } | leave
 *   POST /api/clans/edit { motto?, color?, shape?, symbol?, open?, newCode? } | kick { callsign } | role { callsign, role }
 * 0.3.12 Clan Cups and Supporter:
 *   GET  /api/cups                                       -> { cups, rules, billing }
 *   POST /api/cups/create { name, size, startsAt } (Bearer, Supporter)
 *   POST /api/cups/enter  { cupId, tag, clanName?, color? } (Bearer, Supporter)
 *   POST /api/cups/leave  { cupId } (Bearer)
 *   POST /api/admin/championship { name?, size, startsAt, amount, currency, terms, sponsor? }  (x-admin-token)
 *   POST /api/admin/payout { cupId, tag }  mark a championship prize paid (money moves outside the game) (x-admin-token)
 *   POST /api/admin/supporter { callsign, days }  header x-admin-token: ADMIN_TOKEN (off when ADMIN_TOKEN is empty)
 * 0.3.14 Supporter billing (Stripe, off until configured):
 *   POST /api/billing/checkout (Bearer) -> { url }   hosted Checkout
 *   POST /api/billing/portal   (Bearer) -> { url }   Customer Portal (manage, cancel)
 *   POST /api/billing/webhook  Stripe-Signature header, raw JSON body
 * 0.3.14 Continue with Google / Discord / Microsoft (each on when its keys and SERVER_URL are set):
 *   GET  /api/oauth/providers                          -> { providers: [{ id, label }] }
 *   GET  /api/oauth/<id>/start?return=<website url>    (website)  or ?poll=<secret id> (program) -> 302 to provider
 *   GET  /api/oauth/<id>/callback                      provider returns here
 *   POST /api/oauth/redeem { code }                    website swaps the one-time code -> { account, token }
 *   POST /api/oauth/poll   { poll }                    program asks if sign-in finished -> { pending } or { account, token }
 * Tokens travel in the Authorization header (no cookies), so CORS can allow the website's origin safely.
 */
/** Per visitor, and for everyone who arrives through the same proxy (a visitor can fake the forwarded address). */
const LIMIT = { windowMs: 60_000, max: 12, proxyMax: 120 };
const hits = new Map<string, number[]>();
function limited(ip: string, max = LIMIT.max) {
  const now = Date.now();
  const xs = (hits.get(ip) ?? []).filter((t) => now - t < LIMIT.windowMs);
  xs.push(now);
  hits.set(ip, xs);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < LIMIT.windowMs)) hits.delete(k);
  return xs.length > max;
}

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > 8192) { reject(new AccountError('Request too large.', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const t = Buffer.concat(chunks).toString('utf8'); resolve(t ? JSON.parse(t) : {}); } catch { reject(new AccountError('Bad request.')); } });
    req.on('error', reject);
  });
}

function rawBody(req: IncomingMessage, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > max) { reject(new AccountError('Request too large.', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 0.3.10: friends with live presence. Only callsign, rank, Seasonal Bank and status: never emails. */
function friendList(hub: Hub, a: Account) {
  return hub.accounts.friendsOf(a).map((f) => {
    const p = hub.store.get(f.playerId);
    const pr = hub.presence(f.playerId);
    return { callsign: f.callsign, online: pr.online, status: pr.status, matchId: pr.matchId, rank: pr.rank ?? p?.rank ?? null, avatar: p?.avatar, seasonBank: p ? hub.store.bank(p).net : 0 };
  }).sort((x, y) => Number(y.online) - Number(x.online) || x.callsign.localeCompare(y.callsign));
}

export function handleApi(hub: Hub, req: IncomingMessage, res: ServerResponse, corsOrigin: string): boolean {
  const url = (req.url ?? '').split('?')[0];
  if (url !== '/api/season' && url !== '/api/beta' && !url.startsWith('/api/auth/') && url !== '/api/cups' && url !== '/api/clans' && !url.startsWith('/api/clans/') && !url.startsWith('/api/cups/') && !url.startsWith('/api/admin/') && !url.startsWith('/api/billing/') && !url.startsWith('/api/oauth/')) return false;
  const origin = req.headers.origin;
  const allow = corsOrigin === '*' ? '*' : corsOrigin.split(',').map((s) => s.trim()).includes(origin ?? '') ? origin! : '';
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(allow ? { 'access-control-allow-origin': allow, vary: 'Origin' } : {}) });
    res.end(JSON.stringify(data));
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...(allow ? { 'access-control-allow-origin': allow, vary: 'Origin' } : {}), 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, x-admin-token', 'access-control-max-age': '600' });
    res.end();
    return true;
  }
  const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const authed = (): Account => { const a = hub.accounts.session(bearer); if (!a) throw new AccountError('Please sign in again.', 401); return a; };
  const tooMany = () => {
    const socket = req.socket.remoteAddress ?? '?';
    const visitor = hub.cfg.behindProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim().slice(0, 64) : '';
    return visitor ? limited(`visitor:${visitor}`) || limited(`proxy:${socket}`, LIMIT.proxyMax) : limited(socket);
  };
  const callsignOf = (pid: string) => hub.accounts.byPlayer(pid)?.callsign ?? hub.store.get(pid)?.name ?? 'Player';
  const supporter = (): Account => { const a = authed(); if (!isSupporter(a)) throw new AccountError('Clan Cups are for Supporter subscribers.', 403); return a; };
  const admin = () => {
    const tok = String(req.headers['x-admin-token'] ?? '');
    if (!hub.cfg.adminToken || tok.length !== hub.cfg.adminToken.length || !timingSafeEqual(Buffer.from(tok), Buffer.from(hub.cfg.adminToken))) throw new AccountError('Not found.', 404);
  };
  const cupsOpen = () => { if (hub.live.isOff('cups')) throw new AccountError('Clan Cups are switched off right now.', 403); };
  const signedIn = (r: { account: Account; token: string }) => {
    const p = hub.store.get(r.account.playerId);
    if (isBanned(p)) { hub.accounts.logout(r.token); throw new AccountError(`This account is banned: ${p!.banned!.reason}`, 403); }
    return { account: publicAccount(r.account), token: r.token };
  };
  const oauthApi = async (u: string) => {
    const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
    if (u === '/api/oauth/providers' && req.method === 'GET') return send(200, { providers: enabledProviders(hub.cfg.oauth) });
    const m = /^\/api\/oauth\/(google|discord|microsoft)\/(start|callback)$/.exec(u);
    if (m && req.method === 'GET') {
      if (m[2] === 'start') {
        if (tooMany()) throw new AccountError('Too many attempts. Wait a minute and try again.', 429);
        const to = hub.oauth.start(m[1], q.get('return'), q.get('poll'));
        res.writeHead(302, { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); res.end(); return;
      }
      const r = await hub.oauth.callback(m[1], q.get('code'), q.get('state'), q.get('error'));
      if (r.done) hub.log(`oauth sign-in via ${m[1]}`);
      if (r.redirect) { res.writeHead(302, { location: r.redirect, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); res.end(); return; }
      res.writeHead(r.done ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
      res.end(donePage(r.message, r.done)); return;
    }
    if (req.method !== 'POST') throw new AccountError('Not found.', 404);
    const b = await body(req);
    if (u === '/api/oauth/redeem') return send(200, signedIn(hub.oauth.redeem(b.code)));
    if (u === '/api/oauth/poll') { const r = hub.oauth.poll(b.poll); return send(200, r ? signedIn(r) : { pending: true }); }
    throw new AccountError('Not found.', 404);
  };
  const billingApi = async (u: string) => {
    const bc = hub.cfg.billing;
    if (req.method !== 'POST') throw new AccountError('Not found.', 404);
    if (!billingEnabled(bc)) throw new AccountError('Supporter subscriptions are not on sale yet.', 503);
    if (u === '/api/billing/webhook') {
      const raw = await rawBody(req, 256 * 1024);
      if (!verifySignature(raw, req.headers['stripe-signature'] as string | undefined, bc.webhookSecret)) throw new AccountError('Bad signature.', 400);
      let ev: Parameters<typeof applyEvent>[1];
      try { ev = JSON.parse(raw); } catch { throw new AccountError('Bad request.'); }
      hub.log(`billing: ${ev.type} -> ${applyEvent(hub.accounts, ev)}`);
      return send(200, { received: true });
    }
    const a = authed();
    if (u === '/api/billing/checkout') return send(200, { url: await checkoutUrl(bc, a) });
    if (u === '/api/billing/portal') return send(200, { url: await portalUrl(bc, a) });
    throw new AccountError('Not found.', 404);
  };
  const cupsApi = async (u: string) => {
    if (u.startsWith('/api/admin/') && !['/api/admin/championship', '/api/admin/payout', '/api/admin/supporter'].includes(u)) {
      admin();
      const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
      const r = await adminApi(hub, u, req.method ?? 'GET', q, req.method === 'POST' ? await body(req) : {});
      return send(r.status, r.data);
    }
    if (u === '/api/cups' && req.method === 'GET') {
      return send(200, { cups: hub.cups.list().map((c) => publicCup(c, callsignOf)), rules: { freeEntryMatches: CHAMPIONSHIP_RULES.freeEntryMatches, minAge: CHAMPIONSHIP_RULES.minAge, sizes: CUP_RULES.sizes, roundHours: CUP_RULES.roundHours, maxMembersPerClan: CUP_RULES.maxMembersPerClan, countTopMembers: CUP_RULES.countTopMembers, minMatchesPerRound: CUP_RULES.minMatchesPerRound }, billing: billingEnabled(hub.cfg.billing) });
    }
    if (req.method !== 'POST') throw new AccountError('Not found.', 404);
    const b = await body(req);
    switch (u) {
      case '/api/cups/create': { cupsOpen(); const a = supporter(); const c = hub.cups.create({ playerId: a.playerId, callsign: a.callsign }, b); hub.log(`cup created: ${c.name} by ${a.callsign}`); return send(201, { cup: publicCup(c, callsignOf) }); }
      case '/api/cups/enter': {
        cupsOpen();
        const a = authed(); const p = hub.store.get(a.playerId);
        return send(200, { cup: publicCup(hub.cups.enter(a.playerId, b, { supporter: isSupporter(a), seasonMatches: p?.season.matches ?? 0 }), callsignOf) });
      }
      case '/api/cups/leave': { const a = authed(); return send(200, { cup: publicCup(hub.cups.leave(a.playerId, b.cupId), callsignOf) }); }
      case '/api/admin/championship': { admin(); const c = hub.cups.createChampionship(b); hub.log(`championship created: ${c.name} (${c.official?.prize.label})`); hub.audit.add('championship-create', c.id, `${c.name} · ${c.official?.prize.label} · ${c.startsAt}`); return send(201, { cup: publicCup(c, callsignOf) }); }
      case '/api/admin/payout': { admin(); const c = hub.cups.markPaid(b.cupId, b.tag); hub.audit.add('payout-paid', c.id, String(b.tag)); return send(200, { cup: publicCup(c, callsignOf) }); }
      case '/api/admin/supporter': {
        admin();
        const a = hub.accounts.grantSupporter(b.callsign, b.days, 'manual');
        hub.log(`supporter set: ${a.callsign} until ${a.supporter?.until}`);
        hub.audit.add('supporter', a.playerId, `${b.days} days -> until ${a.supporter?.until}`);
        return send(200, { callsign: a.callsign, supporter: publicAccount(a).supporter });
      }
      default: throw new AccountError('Not found.', 404);
    }
  };
  const clansApi = async (u: string) => {
    if (hub.live.isOff('clans')) throw new AccountError('Clans are switched off right now.', 503);
    const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? ''), viewer = hub.accounts.session(bearer)?.playerId ?? null;
    const who = (pid: string) => { const p = hub.store.get(pid), pr = hub.presence(pid); return { callsign: callsignOf(pid), online: pr.online, avatar: p?.avatar, rank: pr.rank ?? p?.rank ?? null }; };
    const mine = (pid: string) => { const c = hub.clans.of(pid); return { clan: c ? hub.clans.view(c.id, who, pid) : null }; };
    if (req.method === 'GET') {
      if (u === '/api/clans') return send(200, hub.clans.list(viewer, q.get('sort') === 'week' ? 'week' : 'season', q.get('q') ?? ''));
      if (u === '/api/clans/view') return send(200, { clan: hub.clans.view(q.get('id'), who, viewer) });
      if (u === '/api/clans/mine') return send(200, mine(authed().playerId));
    }
    if (req.method !== 'POST') throw new AccountError('Not found.', 404);
    const a = authed(), me = a.playerId;
    if (isBanned(hub.store.get(me))) throw new AccountError('This account is banned.', 403);
    if (limited(`clans:${me}`, 30)) throw new AccountError('Too many changes at once. Wait a minute and try again.', 429);
    const b = await body(req);
    const member = () => hub.clans.of(me)?.members.find((m) => callsignOf(m.playerId) === b.callsign)?.playerId;
    switch (u) {
      case '/api/clans/create': { const c = hub.clans.create(me, b); hub.log(`clan founded: ${c.name} [${c.tag}] by ${a.callsign}`); break; }
      case '/api/clans/join': hub.clans.join(me, b); break;
      case '/api/clans/leave': hub.clans.leave(me); break;
      case '/api/clans/edit': hub.clans.edit(me, b); break;
      case '/api/clans/kick': hub.clans.kick(me, member()); break;
      case '/api/clans/role': hub.clans.role(me, member(), b.role); break;
      default: throw new AccountError('Not found.', 404);
    }
    return send(200, mine(me));
  };
  void (async () => {
    try {
      if (url === '/api/clans' || url.startsWith('/api/clans/')) return await clansApi(url);
      if (url.startsWith('/api/billing/')) return await billingApi(url);
      if (url.startsWith('/api/oauth/')) return await oauthApi(url);
      if (url === '/api/cups' || url.startsWith('/api/cups/') || url.startsWith('/api/admin/')) return await cupsApi(url);
      if (url === '/api/beta') {
        if (req.method !== 'GET' || !hub.beta.on) throw new AccountError('Not found.', 404);
        return send(200, { ...hub.beta.view(), download: latestUpdate(hub.cfg.dataDir) });
      }
      if (url === '/api/season') {
        if (req.method !== 'GET') throw new AccountError('Not found.', 404);
        if (hub.live.isOff('leaderboard')) throw new AccountError('The global leaderboard is switched off right now.', 503);
        const id = hub.cfg.seasonId;
        return send(200, hub.store.board(hub.accounts.session(bearer)?.playerId ?? null, id === CURRENT_SEASON.id ? CURRENT_SEASON.endsAt : null));
      }
      const route = url.slice('/api/auth/'.length);
      if ((route === 'signup' || route === 'login') && tooMany()) throw new AccountError('Too many attempts. Wait a minute and try again.', 429);
      if (route === 'me' && req.method === 'GET') {
        const a = authed(); const p = hub.store.get(a.playerId);
        return send(200, { account: publicAccount(a), bank: p ? hub.store.bank(p) : null, rank: p?.rank ?? null, matches: p?.matches ?? 0, history: p?.history ?? [], trophies: p?.trophies ?? [], seasonMatches: p?.season.matches ?? 0 });
      }
      if (route === 'developer' && req.method === 'GET') {
        // Same answer as an unknown route for anyone who is not a listed developer, so the feature is not advertised.
        const a = authed(); const dev = hub.cfg.developer;
        if (!dev.grantKey || !isDeveloper(dev.accounts, a)) throw new AccountError('Not found.', 404);
        hub.log(`developer grant issued: ${a.callsign}`);
        return send(200, { grant: signGrant(dev.grantKey, a.id, a.callsign) });
      }
      if (route === 'friends' && req.method === 'GET') return send(200, { friends: friendList(hub, authed()) });
      if (req.method !== 'POST') throw new AccountError('Not found.', 404);
      const b = await body(req);
      switch (route) {
        case 'signup': {
          const closed = hub.beta.signupsClosed();
          if (closed) throw new AccountError(closed, 403);
          const { account, token } = hub.accounts.signup(b.email, b.callsign, b.password, (cs) => hub.store.createForAccount(cs).id);
          hub.log(`account created: ${account.callsign}`);
          return send(201, { account: publicAccount(account), token });
        }
        case 'login': {
          const { account, token } = hub.accounts.login(b.id, b.password);
          const p = hub.store.get(account.playerId);
          if (isBanned(p)) { hub.accounts.logout(token); throw new AccountError(`This account is banned${p!.banned!.until ? ` until ${p!.banned!.until.slice(0, 10)}` : ''}: ${p!.banned!.reason}`, 403); }
          return send(200, { account: publicAccount(account), token });
        }
        case 'callsign': { // 0.3.16: players choose their own name (the same name shows everywhere)
          const a = authed(); const old = a.callsign; hub.accounts.rename(a, b.callsign);
          const p = hub.store.get(a.playerId); if (p) { p.name = a.callsign; hub.store.save(); }
          hub.log(`callsign changed: ${old} -> ${a.callsign}`);
          return send(200, { account: publicAccount(a) });
        }
        case 'password': { hub.accounts.changePassword(authed(), b.old, b.password); return send(200, { ok: true }); }
        case 'friends': { if (hub.live.isOff('friends')) throw new AccountError('Adding friends is switched off right now.', 403); const a = authed(); hub.accounts.addFriend(a, b.callsign); return send(200, { friends: friendList(hub, a) }); }
        case 'friends/remove': { const a = authed(); hub.accounts.removeFriend(a, b.callsign); return send(200, { friends: friendList(hub, a) }); }
        case 'logout': { hub.accounts.logout(bearer); return send(200, { ok: true }); }
        case 'delete': { const a = authed(); hub.clans.forget(a.playerId); hub.store.remove(hub.accounts.remove(a)); hub.log(`account deleted: ${a.callsign}`); return send(200, { ok: true }); }
        default: throw new AccountError('Not found.', 404);
      }
    } catch (e) {
      if (e instanceof AccountError) send(e.status, { error: e.message });
      else { hub.log(`account api error: ${String(e)}`); send(500, { error: 'Something went wrong on the server.' }); }
    }
  })();
  return true;
}

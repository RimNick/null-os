import { createHash, randomBytes } from 'node:crypto';
import type { Account, AccountStore } from './accounts';
import { AccountError } from './accounts';

/**
 * "CONTINUE WITH GOOGLE / DISCORD / MICROSOFT" (0.3.14). OAuth 2.0 authorization code flow with PKCE, run by the server.
 * A provider is on when its client id and secret are set (and SERVER_URL, the server's public https address, which
 * providers redirect back to). NULL never sees the player's provider password; it asks only for id, email and name.
 *
 * Two ways back:
 *  - Website: the provider returns to the server, which redirects to the website with a one-time code in the URL
 *    fragment; the website swaps it for a session (POST /api/oauth/redeem). Return URLs must be on PUBLIC_URL.
 *  - Program (desktop and phone): the sign-in opens in the system browser; the program polls
 *    POST /api/oauth/poll with a secret id it generated, and receives the session when sign-in completes.
 * Accounts: an existing link wins; otherwise a verified email that matches an account links to it; otherwise a new
 * account is created with a callsign from the player's name (they can rename later).
 */
export type ProviderId = 'google' | 'discord' | 'microsoft';
type ProviderDef = { label: string; auth: string; token: string; user: string; scope: string; parse: (u: Record<string, unknown>) => { sub: string; email: string | null; verified: boolean; name: string } };

export const PROVIDERS: Record<ProviderId, ProviderDef> = {
  google: {
    label: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', user: 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile',
    parse: (u) => ({ sub: String(u.sub ?? ''), email: typeof u.email === 'string' ? u.email : null, verified: u.email_verified === true, name: String(u.given_name ?? u.name ?? '') }),
  },
  discord: {
    label: 'Discord', auth: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', user: 'https://discord.com/api/users/@me', scope: 'identify email',
    parse: (u) => ({ sub: String(u.id ?? ''), email: typeof u.email === 'string' ? u.email : null, verified: u.verified === true, name: String(u.global_name ?? u.username ?? '') }),
  },
  microsoft: {
    label: 'Microsoft', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', user: 'https://graph.microsoft.com/oidc/userinfo', scope: 'openid email profile',
    // Microsoft personal accounts do not mark email as verified in userinfo; only link by existing provider link or create.
    parse: (u) => ({ sub: String(u.sub ?? ''), email: typeof u.email === 'string' ? u.email : null, verified: false, name: String(u.given_name ?? u.name ?? '') }),
  },
};

export type OAuthConfig = { serverUrl: string; publicUrl: string; clients: Partial<Record<ProviderId, { id: string; secret: string }>> };
export const OAUTH_RULES = { pendingMinutes: 10, resultMinutes: 5, maxPending: 5000 };

export function enabledProviders(c: OAuthConfig): Array<{ id: ProviderId; label: string }> {
  if (!c.serverUrl) return [];
  return (Object.keys(PROVIDERS) as ProviderId[]).filter((p) => c.clients[p]?.id && c.clients[p]?.secret).map((id) => ({ id, label: PROVIDERS[id].label }));
}

type Pending = { provider: ProviderId; verifier: string; returnTo: string | null; pollHash: string | null; expires: number };
type Result = { accountId: string; token: string; expires: number };
const b64url = (b: Buffer) => b.toString('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export class OAuthService {
  private pending = new Map<string, Pending>();
  /** One-time codes (website) and poll results (program), by hash. */
  private results = new Map<string, Result>();

  constructor(private cfg: OAuthConfig, private accounts: AccountStore, private makePlayer: (callsign: string) => string, private fetcher: typeof fetch = fetch) {}

  private sweep(now = Date.now()) {
    for (const [k, v] of this.pending) if (v.expires < now) this.pending.delete(k);
    for (const [k, v] of this.results) if (v.expires < now) this.results.delete(k);
  }

  private redirectUri(p: ProviderId) { return `${this.cfg.serverUrl.replace(/\/$/, '')}/api/oauth/${p}/callback`; }

  /** Validate where the website wants to come back to: only pages on PUBLIC_URL. */
  private safeReturn(r: string | null): string | null {
    if (!r) return null;
    try {
      const u = new URL(r), allowed = new URL(this.cfg.publicUrl);
      return u.origin === allowed.origin ? u.toString().split('#')[0] : null;
    } catch { return null; }
  }

  /** Start: returns the provider URL to redirect the browser to. */
  start(provider: string, returnTo: string | null, poll: string | null): string {
    if (!enabledProviders(this.cfg).some((p) => p.id === provider)) throw new AccountError('That sign-in option is not available on this server.', 404);
    const p = provider as ProviderId;
    this.sweep();
    if (this.pending.size > OAUTH_RULES.maxPending) throw new AccountError('Too many sign-ins in progress. Try again in a minute.', 429);
    if (poll !== null && !/^[A-Za-z0-9_-]{32,128}$/.test(poll)) throw new AccountError('Bad sign-in request.');
    const ret = this.safeReturn(returnTo);
    if (!ret && !poll) throw new AccountError('Bad sign-in request.');
    const state = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(48));
    this.pending.set(state, { provider: p, verifier, returnTo: ret, pollHash: poll ? sha(poll) : null, expires: Date.now() + OAUTH_RULES.pendingMinutes * 60_000 });
    const q = new URLSearchParams({
      client_id: this.cfg.clients[p]!.id, redirect_uri: this.redirectUri(p), response_type: 'code', scope: PROVIDERS[p].scope, state,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', prompt: p === 'discord' ? 'none' : 'select_account',
    });
    return `${PROVIDERS[p].auth}?${q}`;
  }

  /** Provider came back: finish sign-in. Returns where to send the browser (website) or a done page (program). */
  async callback(provider: string, code: string | null, state: string | null, error: string | null): Promise<{ redirect?: string; done: boolean; message: string }> {
    const pend = state ? this.pending.get(state) : undefined;
    if (state) this.pending.delete(state);
    if (!pend || pend.provider !== provider || pend.expires < Date.now()) return { done: false, message: 'This sign-in link has expired. Start again from NULL.' };
    if (error || !code) return pend.returnTo ? { redirect: `${pend.returnTo}#oauth_error=${encodeURIComponent(error ?? 'cancelled')}`, done: false, message: 'Sign-in was cancelled.' } : { done: false, message: 'Sign-in was cancelled. You can close this tab.' };
    const p = provider as ProviderId;
    const client = this.cfg.clients[p]!;
    const tr = await this.fetcher(PROVIDERS[p].token, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri(p), client_id: client.id, client_secret: client.secret, code_verifier: pend.verifier }).toString(),
    });
    const tj = (await tr.json().catch(() => ({}))) as { access_token?: string };
    if (!tr.ok || !tj.access_token) return { done: false, message: `${PROVIDERS[p].label} did not confirm the sign-in. Try again.` };
    const ur = await this.fetcher(PROVIDERS[p].user, { headers: { authorization: `Bearer ${tj.access_token}` } });
    const info = PROVIDERS[p].parse((await ur.json().catch(() => ({}))) as Record<string, unknown>);
    if (!ur.ok || !info.sub) return { done: false, message: `Could not read your ${PROVIDERS[p].label} profile. Try again.` };
    let account: Account, token: string;
    try { ({ account, token } = this.signIn(p, info)); } catch (e) {
      // New accounts can be closed (a full beta): say so on the page they came from.
      if (!(e instanceof AccountError)) throw e;
      return { redirect: pend.returnTo ? `${pend.returnTo}#oauth_error=${encodeURIComponent(e.message)}` : undefined, done: false, message: e.message };
    }
    const handle = b64url(randomBytes(24));
    const expires = Date.now() + OAUTH_RULES.resultMinutes * 60_000;
    if (pend.pollHash) this.results.set(pend.pollHash, { accountId: account.id, token, expires });
    if (pend.returnTo) { this.results.set(sha(handle), { accountId: account.id, token, expires }); return { redirect: `${pend.returnTo}#oauth=${handle}`, done: true, message: 'Signed in.' }; }
    return { done: true, message: `Signed in to NULL as ${account.callsign}. You can close this tab and go back to the game.` };
  }

  private signIn(p: ProviderId, info: { sub: string; email: string | null; verified: boolean; name: string }): { account: Account; token: string } {
    const linked = this.accounts.byOAuth(p, info.sub);
    if (linked) return { account: linked, token: this.accounts.sessionFor(linked) };
    const byEmail = info.email && info.verified ? this.accounts.byEmail(info.email) : undefined;
    if (byEmail) { this.accounts.linkOAuth(byEmail, p, info.sub); return { account: byEmail, token: this.accounts.sessionFor(byEmail) }; }
    const r = this.accounts.createOAuth(p, info.sub, info.email, info.name, this.makePlayer);
    return r;
  }

  /** Website: swap the one-time code for the session (once). */
  redeem(code: unknown): { account: Account; token: string } {
    const k = typeof code === 'string' ? sha(code) : '';
    const r = this.results.get(k);
    this.results.delete(k);
    const a = r && r.expires > Date.now() ? this.accounts.get(r.accountId) : undefined;
    if (!r || !a) throw new AccountError('This sign-in has expired. Try again.', 401);
    return { account: a, token: r.token };
  }

  /** Program: has the sign-in started with this poll id finished? */
  poll(id: unknown): { account: Account; token: string } | null {
    if (typeof id !== 'string') throw new AccountError('Bad request.');
    const k = sha(id);
    const r = this.results.get(k);
    if (!r) return null;
    this.results.delete(k);
    const a = r.expires > Date.now() ? this.accounts.get(r.accountId) : undefined;
    return a ? { account: a, token: r.token } : null;
  }
}

export function donePage(message: string, ok: boolean): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NULL sign-in</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070b08;color:#eef5ea;font:16px/1.5 Inter,system-ui,sans-serif}div{max-width:420px;text-align:center;padding:24px}b{color:${ok ? '#b6f36b' : '#ff7f86'};font-size:42px;display:block}</style>
</head><body><div><b>//</b><h2>${ok ? 'Signed in' : 'Sign-in did not finish'}</h2><p>${esc(message)}</p></div></body></html>`;
}

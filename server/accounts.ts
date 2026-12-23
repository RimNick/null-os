import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PLAYER ACCOUNTS (0.3.9). Email + callsign + password, one per player.
 * Passwords are stored only as scrypt hashes with a per-account salt; sessions are random tokens of which only the
 * SHA-256 hash is stored. Each account owns one PlayerRecord (rank-facing identity and Seasonal Bank) in PlayerStore.
 * No payment details, ever (0.3.14 keeps only Stripe's customer/subscription ids; cards stay on Stripe). One JSON file, written atomically.
 */
export type Account = {
  id: string;
  email: string;
  callsign: string;
  salt: string;
  hash: string;
  createdAt: string;
  playerId: string;
  /** 0.3.10: account ids this player added as friends (one-way, like a follow list). */
  friends?: string[];
  /**
   * 0.3.12: optional Supporter subscription (owner decision 2026-12-18). It unlocks entering and hosting Clan Cups and
   * nothing else: no gameplay advantage, no currency. Billing is not connected yet; only an admin grant sets it.
   */
  supporter?: { until: string; source: SupporterSource };
  /** 0.3.14: Stripe ids only (never card details). */
  stripe?: { customerId: string; subscriptionId?: string };
  /** 0.3.14: linked sign-in providers (provider user ids only). */
  oauth?: Partial<Record<'google' | 'discord' | 'microsoft', string>>;
};
export type SupporterSource = 'manual' | 'google-play' | 'stripe';
type Session = { tokenHash: string; accountId: string; expires: string };
type FileShape = { version: 1; accounts: Account[]; sessions: Session[] };

export const ACCOUNT_RULES = { minPassword: 8, maxPassword: 200, sessionDays: 30, maxSessionsPerAccount: 10, maxFriends: 100 };
export const CALLSIGN = /^[A-Za-z0-9_]{3,16}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const scrypt = (pw: string, salt: string) => scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');

export type PublicAccount = { id: string; email: string; callsign: string; createdAt: string; playerId: string; supporter: { active: boolean; until: string | null; source: SupporterSource | null; manageable: boolean } };
export const isSupporter = (a: Account, now = Date.now()) => !!a.supporter && Date.parse(a.supporter.until) > now;
export const publicAccount = (a: Account): PublicAccount => ({ id: a.id, email: a.email, callsign: a.callsign, createdAt: a.createdAt, playerId: a.playerId, supporter: { active: isSupporter(a), until: a.supporter?.until ?? null, source: a.supporter?.source ?? null, manageable: !!a.stripe?.customerId } });

export class AccountError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export class AccountStore {
  private byId = new Map<string, Account>();
  private sessions = new Map<string, Session>();
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'accounts.json');
    if (existsSync(this.file)) {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as FileShape;
      for (const a of data.accounts) this.byId.set(a.id, a);
      const now = Date.now();
      for (const s of data.sessions) if (Date.parse(s.expires) > now && this.byId.has(s.accountId)) this.sessions.set(s.tokenHash, s);
    }
  }

  get size() { return this.byId.size; }

  private findBy(idOrEmail: string): Account | undefined {
    const k = idOrEmail.trim().toLowerCase();
    for (const a of this.byId.values()) if (a.email.toLowerCase() === k || a.callsign.toLowerCase() === k) return a;
    return undefined;
  }

  /** Create an account; `makePlayer` creates the linked player record and returns its id. */
  signup(email: unknown, callsign: unknown, password: unknown, makePlayer: (callsign: string) => string): { account: Account; token: string } {
    if (typeof email !== 'string' || !EMAIL.test(email.trim())) throw new AccountError('Enter a valid email.');
    if (typeof callsign !== 'string' || !CALLSIGN.test(callsign.trim())) throw new AccountError('Callsign: 3 to 16 letters, numbers or underscores.');
    checkPassword(password);
    const em = email.trim(), cs = callsign.trim();
    for (const a of this.byId.values()) {
      if (a.email.toLowerCase() === em.toLowerCase()) throw new AccountError('An account with that email already exists.', 409);
      if (a.callsign.toLowerCase() === cs.toLowerCase()) throw new AccountError('That callsign is taken.', 409);
    }
    const salt = randomBytes(16).toString('hex');
    const account: Account = { id: `a_${randomBytes(8).toString('hex')}`, email: em, callsign: cs, salt, hash: scrypt(password as string, salt), createdAt: new Date().toISOString(), playerId: makePlayer(cs) };
    this.byId.set(account.id, account);
    return { account, token: this.newSession(account) };
  }

  login(id: unknown, password: unknown): { account: Account; token: string } {
    const a = typeof id === 'string' ? this.findBy(id) : undefined;
    // Always run one scrypt so a missing account takes as long as a wrong password.
    const ok = typeof password === 'string' && password.length <= ACCOUNT_RULES.maxPassword && verify(password, a?.salt ?? 'x', a?.hash ?? '00');
    if (!a || !ok) throw new AccountError('Wrong email, callsign or password.', 401);
    return { account: a, token: this.newSession(a) };
  }

  /** Account for a session token, or null (expired or unknown). */
  session(token: unknown): Account | null {
    if (typeof token !== 'string' || token.length > 200 || !token) return null;
    const s = this.sessions.get(sha(token));
    if (!s) return null;
    if (Date.parse(s.expires) < Date.now()) { this.sessions.delete(s.tokenHash); this.save(); return null; }
    return this.byId.get(s.accountId) ?? null;
  }

  changePassword(a: Account, old: unknown, next: unknown) {
    if (typeof old !== 'string' || !verify(old, a.salt, a.hash)) throw new AccountError('Current password is wrong.', 401);
    checkPassword(next);
    a.salt = randomBytes(16).toString('hex');
    a.hash = scrypt(next as string, a.salt);
    this.save();
  }

  /** 0.3.10 friends: add by callsign (one-way). */
  addFriend(a: Account, callsign: unknown): Account {
    if (typeof callsign !== 'string' || !CALLSIGN.test(callsign.trim())) throw new AccountError('Enter a callsign: 3 to 16 letters, numbers or underscores.');
    const cs = callsign.trim().toLowerCase();
    const f = [...this.byId.values()].find((x) => x.callsign.toLowerCase() === cs);
    if (!f) throw new AccountError('No player with that callsign on this server.', 404);
    if (f.id === a.id) throw new AccountError('That is you.');
    const list = a.friends ?? (a.friends = []);
    if (!list.includes(f.id)) {
      if (list.length >= ACCOUNT_RULES.maxFriends) throw new AccountError(`You can add up to ${ACCOUNT_RULES.maxFriends} friends.`);
      list.push(f.id);
      this.save();
    }
    return f;
  }

  removeFriend(a: Account, callsign: unknown) {
    if (typeof callsign !== 'string') return;
    const cs = callsign.trim().toLowerCase();
    const before = a.friends?.length ?? 0;
    a.friends = (a.friends ?? []).filter((id) => this.byId.get(id)?.callsign.toLowerCase() !== cs);
    if (a.friends.length !== before) this.save();
  }

  /** Friends that still exist (deleted accounts drop out). */
  friendsOf(a: Account): Account[] {
    return (a.friends ?? []).map((id) => this.byId.get(id)).filter((x): x is Account => !!x);
  }

  logout(token: string) { if (this.sessions.delete(sha(token))) this.save(); }

  /** Delete the account and every session. Returns the linked player id so its record can be removed too. */
  remove(a: Account): string {
    this.byId.delete(a.id);
    for (const [k, s] of this.sessions) if (s.accountId === a.id) this.sessions.delete(k);
    this.save();
    return a.playerId;
  }

  get(id: string): Account | undefined { return this.byId.get(id); }

  // ---------------------------------------------------------------- 0.3.14 sign in with a provider
  byOAuth(provider: string, sub: string): Account | undefined {
    for (const a of this.byId.values()) if (a.oauth?.[provider as 'google'] === sub) return a;
    return undefined;
  }
  byEmail(email: string): Account | undefined {
    const k = email.trim().toLowerCase();
    for (const a of this.byId.values()) if (a.email.toLowerCase() === k) return a;
    return undefined;
  }
  linkOAuth(a: Account, provider: 'google' | 'discord' | 'microsoft', sub: string) { a.oauth = { ...(a.oauth ?? {}), [provider]: sub }; this.save(); }
  sessionFor(a: Account) { return this.newSession(a); }
  /** New account from a provider: callsign from their name (made unique), no usable password until they set one. */
  createOAuth(provider: 'google' | 'discord' | 'microsoft', sub: string, email: string | null, name: string, makePlayer: (callsign: string) => string): { account: Account; token: string } {
    const base = (name.normalize('NFKD').replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) || 'Trader').padEnd(3, '0');
    const taken = (cs: string) => [...this.byId.values()].some((a) => a.callsign.toLowerCase() === cs.toLowerCase());
    let cs = base; for (let i = 0; taken(cs); i++) cs = `${base.slice(0, 12)}${Math.floor(100 + Math.random() * 9900)}`.slice(0, 16);
    const em = email && EMAIL.test(email) && !this.byEmail(email) ? email.trim() : `${provider}-${sub}@oauth.invalid`;
    const salt = randomBytes(16).toString('hex');
    const account: Account = { id: `a_${randomBytes(8).toString('hex')}`, email: em, callsign: cs, salt, hash: randomBytes(32).toString('hex'), createdAt: new Date().toISOString(), playerId: makePlayer(cs), oauth: { [provider]: sub } };
    this.byId.set(account.id, account);
    return { account, token: this.newSession(account) };
  }

  byStripeCustomer(customerId: string): Account | undefined {
    if (!customerId) return undefined;
    for (const a of this.byId.values()) if (a.stripe?.customerId === customerId) return a;
    return undefined;
  }

  linkStripe(a: Account, customerId: string, subscriptionId?: string) {
    if (!customerId) return;
    a.stripe = { customerId, subscriptionId: subscriptionId ?? a.stripe?.subscriptionId };
    this.save();
  }

  /** Billing webhooks set the exact end; an admin grant that runs longer is kept. */
  setSupporterUntil(a: Account, until: string, source: SupporterSource) {
    if (a.supporter?.source === 'manual' && Date.parse(a.supporter.until) > Date.parse(until)) return;
    a.supporter = { until, source };
    this.save();
  }

  byPlayer(playerId: string): Account | undefined {
    for (const a of this.byId.values()) if (a.playerId === playerId) return a;
    return undefined;
  }

  /** 0.3.14 developer panel: sign the account out everywhere. */
  revokeSessions(a: Account) {
    for (const [k, s] of this.sessions) if (s.accountId === a.id) this.sessions.delete(k);
    this.save();
  }

  /** 0.3.14 developer panel: set a one-time temporary password and sign out everywhere. Returns it once. */
  resetPassword(a: Account): string {
    const pw = randomBytes(9).toString('base64url');
    a.salt = randomBytes(16).toString('hex');
    a.hash = scrypt(pw, a.salt);
    this.revokeSessions(a);
    return pw;
  }

  rename(a: Account, callsign: unknown) {
    if (typeof callsign !== 'string' || !CALLSIGN.test(callsign.trim())) throw new AccountError('Callsign: 3 to 16 letters, numbers or underscores.');
    const cs = callsign.trim();
    for (const o of this.byId.values()) if (o !== a && o.callsign.toLowerCase() === cs.toLowerCase()) throw new AccountError('That callsign is taken.', 409);
    a.callsign = cs;
    this.save();
  }

  /** 0.3.32 admin panel. */
  setEmail(a: Account, email: unknown) {
    if (typeof email !== 'string' || !EMAIL.test(email.trim())) throw new AccountError('Enter a valid email.');
    const o = this.byEmail(email);
    if (o && o !== a) throw new AccountError('Another account uses that email.', 409);
    a.email = email.trim();
    this.save();
  }

  sessionCount(a: Account) { let n = 0; for (const s of this.sessions.values()) if (s.accountId === a.id) n++; return n; }
  all() { return [...this.byId.values()]; }

  /** 0.3.12: start or extend a Supporter subscription (admin grant today; a billing webhook later). */
  grantSupporter(callsign: unknown, days: unknown, source: SupporterSource = 'manual'): Account {
    const a = typeof callsign === 'string' ? this.findBy(callsign) : undefined;
    if (!a) throw new AccountError('No account with that callsign.', 404);
    const d = Number(days);
    if (!Number.isFinite(d) || d < 0 || d > 3660) throw new AccountError('Days must be between 0 and 3660.');
    const from = isSupporter(a) ? Date.parse(a.supporter!.until) : Date.now();
    a.supporter = { until: new Date(d === 0 ? Date.now() - 1 : from + d * 86_400_000).toISOString(), source };
    this.save();
    return a;
  }

  private newSession(a: Account) {
    const token = randomBytes(32).toString('base64url');
    const mine = [...this.sessions.values()].filter((s) => s.accountId === a.id).sort((x, y) => x.expires.localeCompare(y.expires));
    while (mine.length >= ACCOUNT_RULES.maxSessionsPerAccount) this.sessions.delete(mine.shift()!.tokenHash);
    const s: Session = { tokenHash: sha(token), accountId: a.id, expires: new Date(Date.now() + ACCOUNT_RULES.sessionDays * 86_400_000).toISOString() };
    this.sessions.set(s.tokenHash, s);
    this.save();
    return token;
  }

  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 250);
  }
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const data: FileShape = { version: 1, accounts: [...this.byId.values()], sessions: [...this.sessions.values()] };
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.file);
  }
}

function checkPassword(pw: unknown) {
  if (typeof pw !== 'string' || pw.length < ACCOUNT_RULES.minPassword) throw new AccountError(`Use at least ${ACCOUNT_RULES.minPassword} characters for your password.`);
  if (pw.length > ACCOUNT_RULES.maxPassword) throw new AccountError('That password is too long.');
}
function verify(pw: string, salt: string, hash: string) {
  const a = Buffer.from(scrypt(pw, salt), 'hex');
  const b = Buffer.from(hash.padEnd(64, '0').slice(0, 64), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

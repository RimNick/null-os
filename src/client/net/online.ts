/**
 * Online service for the renderer: owns the NetClient, keeps lobby/queue state for
 * React (useOnline), and creates the RemoteMatch the moment the server starts a
 * match so no tick is missed. All UI reads go through the snapshot below.
 */
import type { FinishPair } from '../../core/cosmetics/finish-items';
import { useSyncExternalStore } from 'react';
import { NetClient, localTokens, normaliseServerUrl, type NetStatus } from './connection';
import { RemoteMatch } from './RemoteMatch';
import { setCosmetics } from '../state/cosmetics';
import type { GameSnapshot, QueuedOp } from '../../core/remote/remote';
import type { CosmeticsRecord } from '../../core/cosmetics/types';
import type { SeasonBoard } from '../../core/season/season';
import type { LootBook } from '../../core/loot/loot';
import { QUEUE_LABEL } from '../../core/net/protocol';
import type { LiveMatch, ClientMsg, LobbyPlayer, PartyInfo, QueueMode, SeasonBank, ServerMsg } from '../../core/net/protocol';
import type { MatchFormat } from '../../core/match/match';
import { isFixedMode, type MatchLengthPreset } from '../../core/config';

export type OnlinePrefs = { enabled: boolean; server: string; market: 'synthetic' | 'historical' };
const PREFS_KEY = 'null.online.prefs';
export const DEFAULT_ONLINE: OnlinePrefs = { enabled: false, server: 'null-server-8t37.onrender.com', market: 'historical' }; // 0.3.15: the official NULL server

export function loadOnlinePrefs(): OnlinePrefs {
  try { const raw = localStorage.getItem(PREFS_KEY); return raw ? { ...DEFAULT_ONLINE, ...JSON.parse(raw) } : { ...DEFAULT_ONLINE }; } catch { return { ...DEFAULT_ONLINE }; }
}
export function saveOnlinePrefs(p: OnlinePrefs) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ } }

/** 0.3.9 accounts: the server's HTTP base for a ws URL (ws://h:p/ws -> http://h:p). */
export function httpBase(wsUrl: string) { const u = new URL(wsUrl.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:')); return `${u.protocol}//${u.host}`; }
export type AccountSession = { token: string; callsign: string; email: string };
const SESSION_KEY = (base: string) => `null.online.session:${base}`;
export function loadSession(base: string): AccountSession | null { try { return JSON.parse(localStorage.getItem(SESSION_KEY(base)) ?? 'null'); } catch { return null; } }
function saveSession(base: string, s: AccountSession | null) { try { localStorage.setItem(SESSION_KEY(base), JSON.stringify(s)); } catch { /* storage unavailable */ } }

/**
 * 0.3.32: servers whose admin panel may change this player's items and progress: the official NULL server, or one running
 * on this very PC. Anybody can host a server, so a stranger's server must never be able to edit your profile.
 */
export function trustedServer(wsUrl: string): boolean {
  try { const h = new URL(wsUrl).hostname; return h === DEFAULT_ONLINE.server || h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; } catch { return false; }
}
const COSMETICS_KEY = (base: string) => `null.online.cosmetics:${base}`;
function loadCosmetics(base: string): CosmeticsRecord | null { try { return JSON.parse(localStorage.getItem(COSMETICS_KEY(base)) ?? 'null'); } catch { return null; } }
function saveCosmetics(base: string, c: CosmeticsRecord | null) { try { localStorage.setItem(COSMETICS_KEY(base), JSON.stringify(c)); } catch { /* storage unavailable */ } }

/** 0.3.10: a friend on this server, with live presence (never their email). */
export type Friend = { callsign: string; online: boolean; status: 'offline' | 'idle' | 'queue' | 'match'; matchId?: string; rank: string | null; seasonBank: number; avatar?: string };

/** The rematch offer of the online match that just ended. `startsAt` is set once somebody asked for it. */
export type RematchState = { matchId: string; others: number; wanted: boolean; ready: string[]; startsAt: number | null; closed: string | null };

export type OnlineSnapshot = {
  prefs: OnlinePrefs;
  status: NetStatus;
  error: string | null;
  url: string;
  serverName: string | null;
  markets: string[];
  rttMs: number | null;
  bank: SeasonBank | null;
  players: LobbyPlayer[];
  queues: Record<string, number>;
  searching: Extract<ServerMsg, { t: 'queue'; state: 'searching' }> | null;
  /** When this search began, on this device's clock. */
  searchingSince: number;
  found: (Extract<ServerMsg, { t: 'matchFound' }> & { at: number; accepted: boolean }) | null;
  notice: string | null;
  match: RemoteMatch | null;
  /** Signed-in account on the current server (0.3.9), and whether the server asked for one. */
  account: AccountSession | null;
  needAccount: boolean;
  /** 0.3.10: running matches on the server that can be watched. */
  live: LiveMatch[];
  friends: Friend[];
  /** 0.3.11 parties: your party, and an invite waiting for an answer. */
  party: PartyInfo | null;
  invite: { partyId: string; from: string; at: number } | null;
  /** 0.3.14: messages from the NULL team waiting to be read (oldest first). */
  announcements: Array<Extract<ServerMsg, { t: 'announce' }>>;
  /** 0.3.32: cosmetics the server recorded, granted or blocked for the signed-in account (cached for offline use). */
  cosmetics: CosmeticsRecord | null;
  /** 0.3.44: chests, shards and daily chest kept by the server, and how far its clock is ahead of ours (ms). Null = offline or an older server. */
  loot: { book: LootBook; skew: number } | null;
  /** 0.3.34: the avatar saved with the account, as of the last connection. */
  avatar: string | null;
  /** 0.3.38: the win and loss animations saved with the account. */
  finish: FinishPair | null;
  /** 0.3.32 admin panel: changes to apply to this profile, parts of the game switched off, and a match called off. */
  remote: QueuedOp[];
  off: string[];
  calledOff: string | null;
  rematch: RematchState | null;
};

export type LootMsg = Extract<ServerMsg, { t: 'loot' }>;

class OnlineService {
  private net: NetClient | null = null;
  private offs: Array<() => void> = [];
  private listeners = new Set<() => void>();
  snap: OnlineSnapshot;

  constructor() {
    const prefs = typeof localStorage !== 'undefined' ? loadOnlinePrefs() : { ...DEFAULT_ONLINE };
    this.snap = { prefs, status: 'offline', error: null, url: '', serverName: null, markets: ['synthetic'], rttMs: null, bank: null, players: [], queues: {}, searching: null, searchingSince: 0, found: null, notice: null, match: null, account: null, needAccount: false, live: [], friends: [], party: null, invite: null, announcements: [], cosmetics: null, loot: null, avatar: null, finish: null, remote: [], off: [], calledOff: null, rematch: null };
    try { const u = normaliseServerUrl(prefs.server); if (u) { this.snap.account = loadSession(httpBase(u)); if (this.snap.account && trustedServer(u)) this.snap.cosmetics = loadCosmetics(httpBase(u)); } } catch { /* invalid address */ }
    setCosmetics(this.snap.cosmetics);
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  private set(p: Partial<OnlineSnapshot>) {
    if ('account' in p && p.account?.token !== this.snap.account?.token && !('cosmetics' in p)) p = { ...p, cosmetics: null };
    if (p.searching && !this.snap.searching) p = { ...p, searchingSince: Date.now() };
    this.snap = { ...this.snap, ...p };
    if ('cosmetics' in p) setCosmetics(this.snap.cosmetics);
    for (const l of this.listeners) l();
  }

  setPrefs(p: Partial<OnlinePrefs>, who?: { name: string; rank?: string }) {
    const prefs = { ...this.snap.prefs, ...p };
    saveOnlinePrefs(prefs);
    this.set({ prefs });
    if (!prefs.enabled) this.stop();
    else if (who) this.start(who.name, who.rank, p.server !== undefined);
  }

  /** The server forgets a search when the connection drops, so it must not go on here. */
  private lostSearch(): Partial<OnlineSnapshot> {
    return this.snap.searching || (this.snap.found && !this.snap.match) ? { searching: null, found: null, notice: 'The connection dropped, so the search stopped.' } : {};
  }

  /** Connect (or keep the current connection) for this player. */
  start(name: string, rank?: string, force = false) {
    let url: string;
    try { url = normaliseServerUrl(this.snap.prefs.server); } catch { this.set({ status: 'error', error: 'That server address is not valid.' }); return; }
    if (!url) { this.set({ status: 'error', error: 'Enter a server address in Settings → Online.' }); return; }
    if (this.net && this.net.url === url && !force) { this.net.name = name; this.net.rank = rank; if (!this.net.online) this.net.connect(); return; }
    this.stop();
    const account = loadSession(httpBase(url));
    const net = new NetClient(url, { name, rank, version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : undefined, tokens: localTokens(), session: account?.token });
    this.net = net;
    this.who = { name, rank };
    this.set({ url, error: null, account, needAccount: false });
    this.offs.push(
      net.onStatus((s) => this.set({ ...(s === 'online' ? {} : { loot: null, ...this.lostSearch() }), status: s, error: net.lastError, serverName: net.serverInfo?.name ?? this.snap.serverName, markets: net.serverInfo?.markets ?? this.snap.markets, bank: net.bank ?? this.snap.bank })) as unknown as () => void,
      net.on('welcome', (m) => { this.set({ off: [], bank: m.bank, rematch: this.snap.rematch && { ...this.snap.rematch, wanted: false, closed: 'The connection dropped, so the rematch is off.' }, avatar: trustedServer(url) ? m.avatar ?? null : null, finish: trustedServer(url) ? m.finish ?? null : null, serverName: m.server.name, markets: m.server.markets }); void this.refreshFriends(); }),
      net.on('lobby', (m) => this.set({ players: m.players, queues: m.queues, live: m.live ?? [] })),
      net.on('pong', () => this.set({ rttMs: net.rttMs })),
      net.on('cosmetics', (m) => { if (!trustedServer(url)) return; saveCosmetics(httpBase(url), m.cosmetics); this.set({ cosmetics: m.cosmetics }); }),
      net.on('loot', (m) => {
        // A stranger's server must never hand out chests.
        if (!trustedServer(url)) return;
        this.set({ loot: { book: m.book, skew: m.now - Date.now() } });
        if (m.prize || m.made || m.daily || m.error || m.spin !== undefined) this.lootAnswer?.(m);
      }),
      net.on('remote', (m) => { if (trustedServer(url)) this.set({ remote: m.ops }); }),
      net.on('switches', (m) => this.set({ off: m.off })),
      net.on('bank', (m) => this.set({ bank: m.bank })),
      net.on('name', (m) => {
        const base = httpBase(url), sess = loadSession(base);
        net.name = m.name;
        if (sess) { const next = { ...sess, callsign: m.name }; saveSession(base, next); this.set({ account: next }); }
      }),
      net.on('party', (m) => this.set({ party: m.party })),
      net.on('partyInvite', (m) => this.set({ invite: { ...m, at: Date.now() } })),
      net.on('announce', (m) => { if (!this.snap.announcements.some((x) => x.id === m.id)) this.set({ announcements: [...this.snap.announcements, m] }); }),
      net.on('queue', (m) => this.set(m.state === 'searching' ? { searching: m } : { searching: null, notice: m.reason ?? null, ...(m.reason && this.snap.rematch?.wanted ? { rematch: { ...this.snap.rematch, wanted: false, closed: m.reason } } : {}) })),
      net.on('matchFound', (m) => this.set({ searching: null, found: { ...m, at: Date.now(), accepted: false } })),
      net.on('matchCancelled', (m) => {
        // 0.3.32: with a match id, the match you are in was called off: leave it without a result.
        if (m.matchId && this.snap.match?.matchId === m.matchId) { this.snap.match.dispose(); this.set({ match: null, calledOff: m.matchId, notice: m.reason }); }
        else this.set({ found: null, notice: m.reason });
      }),
      net.on('matchStart', (m) => {
        // Resync is handled by the match itself, except when a watcher switches to another seat.
        if (this.snap.match && this.snap.match.matchId === m.matchId && !(m.spectator && this.snap.match.player.id !== m.seatId)) return;
        this.snap.match?.dispose();
        this.set({ found: null, searching: null, rematch: null, match: new RemoteMatch(net, m) });
      }),
      net.on('result', (m) => this.set({ bank: m.bank, rematch: m.rematch ? { ...m.rematch, wanted: false, ready: [], startsAt: null, closed: null } : null })),
      net.on('rematch', (m) => {
        const r = this.snap.rematch;
        if (r?.matchId === m.matchId) this.set({ rematch: m.state === 'closed' ? { ...r, wanted: false, closed: m.reason } : { ...r, ready: m.ready, startsAt: m.ready.length ? Date.now() + m.startsInMs : null } });
      }),
      net.on('error', (m) => {
        if (m.code === 'account') { if (account) saveSession(httpBase(url), null); this.set({ needAccount: true, account: null, error: m.message }); }
        else if (m.code === 'party') this.set({ notice: m.message, invite: null });
        else if (m.code === 'spectate') { this.snap.match?.dispose(); this.set({ notice: m.message, match: null }); }
        else this.set({ notice: m.message });
      }),
    );
    net.connect();
    if (!this.friendTimer) this.friendTimer = setInterval(() => { if (this.connected) void this.refreshFriends(); }, 15_000);
  }

  private friendTimer: ReturnType<typeof setInterval> | null = null;
  private async friendsApi(path: string, body?: Record<string, string>): Promise<Friend[]> {
    const base = httpBase(normaliseServerUrl(this.snap.prefs.server));
    const sess = loadSession(base);
    if (!sess) throw new Error('Sign in to add friends.');
    let r: Response;
    try { r = await fetch(`${base}/api/auth/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${sess.token}` }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new Error('Could not reach the server.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `The server said no (${r.status}).`);
    return j.friends ?? [];
  }
  /**
   * 0.3.22: ask the server for a Developer-tab grant for the signed-in account. Only the developer's own account gets one
   * (everyone else gets "not found"); the desktop program checks its signature before showing anything.
   */
  async developerGrant(): Promise<string | null> {
    const base = httpBase(normaliseServerUrl(this.snap.prefs.server));
    const sess = loadSession(base);
    if (!sess) return null;
    try {
      const r = await fetch(`${base}/api/auth/developer`, { headers: { authorization: `Bearer ${sess.token}` } });
      if (!r.ok) return null;
      const j = await r.json().catch(() => ({}));
      return typeof j.grant === 'string' ? j.grant : null;
    } catch { return null; }
  }
  /** The global leaderboard, with this account's own place when signed in. Throws with a readable message. */
  async seasonBoard(): Promise<SeasonBoard> {
    const base = this.base();
    if (!base) throw new Error('Set a server address in Settings, Online.');
    const sess = loadSession(base);
    let r: Response;
    try { r = await fetch(`${base}/api/season`, { headers: sess ? { authorization: `Bearer ${sess.token}` } : {} }); }
    catch { throw new Error('Could not reach the NULL server. Check your connection.'); }
    const j = await r.json().catch(() => null) as (SeasonBoard & { error?: string }) | null;
    if (r.status === 503 && j?.error) throw new Error(j.error);
    if (!r.ok || !Array.isArray(j?.top)) throw new Error('This server is an older version without a global leaderboard.');
    return j;
  }
  /** 0.3.10 friends (accounts only). */
  async refreshFriends() { if (!this.snap.account) { if (this.snap.friends.length) this.set({ friends: [] }); return; } try { this.set({ friends: await this.friendsApi('friends') }); } catch { /* keep the last list */ } }
  async addFriend(callsign: string) { this.set({ friends: await this.friendsApi('friends', { callsign }) }); }
  async removeFriend(callsign: string) { this.set({ friends: await this.friendsApi('friends/remove', { callsign }) }); }

  stop() {
    for (const o of this.offs) o();
    this.offs = [];
    this.net?.disconnect();
    this.net = null;
    if (this.friendTimer) { clearInterval(this.friendTimer); this.friendTimer = null; }
    this.set({ status: 'offline', players: [], queues: {}, searching: null, found: null, live: [], party: null, invite: null, loot: null, remote: [], off: [], rematch: null });
  }

  private lootAnswer: ((m: LootMsg) => void) | null = null;
  private lootQueue: Promise<unknown> = Promise.resolve();
  /** 0.3.44: ask the server to open, make or collect something. One request at a time, so each answer belongs to its question. */
  askLoot(msg: Extract<ClientMsg, { t: 'lootOpen' | 'lootMake' | 'lootDaily' | 'lootMatch' }>): Promise<LootMsg> {
    const ask = () => new Promise<LootMsg>((resolve, reject) => {
      const t = setTimeout(() => { this.lootAnswer = null; reject(new Error('The server did not answer. Nothing was used up unless your count changed.')); }, 8000);
      this.lootAnswer = (m) => { clearTimeout(t); this.lootAnswer = null; if (m.error) reject(new Error(m.error)); else resolve(m); };
      if (!this.net?.send(msg)) { clearTimeout(t); this.lootAnswer = null; reject(new Error('Not connected to the online server.')); }
    });
    const next = this.lootQueue.then(ask, ask);
    this.lootQueue = next.catch(() => undefined);
    return next;
  }

  /** 0.3.34: show this avatar online, and record the items earned on this device. */
  sendAvatar(avatar: string | undefined, earned: string[], finish?: FinishPair, banner?: string, badge?: boolean) { this.net?.send({ t: 'avatar', avatar, earned, finish, banner, badge }); }
  /** 0.3.32: report this profile to the admin panel (official server or this PC only), and confirm applied changes. */
  sendProfile(profile: GameSnapshot) { if (this.connected && trustedServer(this.snap.url)) this.net?.send({ t: 'profile', profile }); }
  ackRemote(ids: string[]) { this.net?.send({ t: 'remoteAck', ids }); this.set({ remote: this.snap.remote.filter((q) => !ids.includes(q.id)) }); }

  dismissAnnouncement(id: string) { this.set({ announcements: this.snap.announcements.filter((a) => a.id !== id) }); }

  get connected() { return this.snap.status === 'online'; }

  private who: { name: string; rank?: string } | null = null;
  /** Sign in or create an account on the current server, then reconnect with it. Throws with a readable message. */
  async auth(kind: 'login' | 'signup', body: Record<string, string>) {
    const url = normaliseServerUrl(this.snap.prefs.server);
    const base = httpBase(url);
    let r: Response;
    try { r = await fetch(`${base}/api/auth/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw new Error('Could not reach the server. Check the address and that it is running.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `The server said no (${r.status}).`);
    this.adopt(base, j);
  }

  /** Keep a session the server issued (password sign-in, or 0.3.14 "Continue with…") and go online with it. */
  adopt(base: string, j: { token: string; account: { callsign: string; email: string } }) {
    const sess: AccountSession = { token: j.token, callsign: j.account.callsign, email: j.account.email };
    saveSession(base, sess);
    this.set({ account: sess, needAccount: false, error: null });
    if (!this.snap.prefs.enabled) this.setPrefs({ enabled: true }, { name: this.who?.name ?? sess.callsign, rank: this.who?.rank });
    else this.start(this.who?.name ?? sess.callsign, this.who?.rank, true);
  }

  /** 0.3.14: the current server's HTTP base, or '' when the address is invalid. */
  base(): string { try { return httpBase(normaliseServerUrl(this.snap.prefs.server)); } catch { return ''; } }

  /**
   * 0.3.14 "Continue with Google / Discord / Microsoft" from the program: open the provider in the system browser and
   * poll the server until the sign-in finishes (10 minutes at most). Resolves true when signed in.
   */
  async continueWith(provider: string, signal?: AbortSignal): Promise<boolean> {
    const base = this.base();
    if (!base) throw new Error('Set a server address first.');
    const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
    const poll = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const url = `${base}/api/oauth/${provider}/start?poll=${poll}`;
    // Phone app (0.4.3): open the provider in the system browser (Custom Tabs). Google refuses sign-in inside an app's WebView.
    if ((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url });
    } else window.open(url, '_blank', 'noopener');
    const until = Date.now() + 10 * 60_000;
    while (Date.now() < until && !signal?.aborted) {
      await new Promise((r) => setTimeout(r, 2000));
      let j: any;
      try { const r = await fetch(`${base}/api/oauth/poll`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ poll }) }); j = await r.json(); if (!r.ok) throw new Error(j.error ?? `The server said no (${r.status}).`); }
      catch (e) { if (e instanceof Error && /banned/i.test(e.message)) throw e; continue; }
      if (j.token) { this.adopt(base, j); void this.closeBrowser(); return true; }
    }
    return false;
  }
  /** 0.4.3: clear the last server notice (phone banner). */
  dismissNotice() { this.set({ notice: null }); }
  private async closeBrowser() {
    if (!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) return;
    try { const { Browser } = await import('@capacitor/browser'); await Browser.close(); } catch { /* already closed */ }
  }
  /** 0.3.16: change the signed-in account's callsign. Returns the saved callsign. */
  async renameAccount(callsign: string): Promise<string> {
    const base = this.base(); const sess = base ? loadSession(base) : null;
    if (!sess) throw new Error('Sign in first.');
    let r: Response;
    try { r = await fetch(`${base}/api/auth/callsign`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${sess.token}` }, body: JSON.stringify({ callsign }) }); }
    catch { throw new Error('Could not reach the server.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `The server said no (${r.status}).`);
    const next: AccountSession = { ...sess, callsign: j.account.callsign };
    saveSession(base, next); this.set({ account: next });
    return next.callsign;
  }
  async signOut() {
    let base = '';
    try { base = httpBase(normaliseServerUrl(this.snap.prefs.server)); } catch { return; }
    const sess = loadSession(base);
    if (sess) void fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${sess.token}` } }).catch(() => undefined);
    saveSession(base, null);
    this.set({ account: null });
    if (this.snap.prefs.enabled) this.start(this.who?.name ?? 'Player', this.who?.rank, true);
  }

  queue(format: MatchFormat, preset: MatchLengthPreset, mode: QueueMode = 'ranked', stake?: number) {
    // An older server would not know the mode.
    if (isFixedMode(mode) && this.net?.serverInfo && !this.net.serverInfo.modes?.includes(mode)) { this.set({ notice: `This server is an older version without ${QUEUE_LABEL[mode]}.` }); return false; }
    if (!this.net?.send({ t: 'queue', format, preset, market: this.snap.prefs.market, mode, stake })) { this.set({ notice: 'Not connected to the online server.' }); return false; }
    this.set({ searching: { t: 'queue', state: 'searching', key: '', humans: 1, seats: 0, startsInMs: 0 }, notice: null });
    return true;
  }
  /** Answer the rematch offer. false = no thanks, so the others don't wait. */
  rematch(want: boolean) {
    const r = this.snap.rematch;
    if (!r) return;
    const sent = r.closed ? false : this.net?.send({ t: 'rematch', matchId: r.matchId, want });
    this.set({ rematch: !want ? null : sent ? { ...r, wanted: true } : { ...r, closed: r.closed ?? 'Not connected to the online server.' } });
  }
  /** Doing something that ends a search. Says so to the server first, so the whole party hears it. */
  leaveSearch() { if (this.snap.searching) this.unqueue(); }
  unqueue() { this.net?.send({ t: 'unqueue' }); this.set({ searching: null }); }
  accept() { const f = this.snap.found; if (!f) return; this.net?.send({ t: 'accept', matchId: f.matchId }); this.set({ found: { ...f, accepted: true } }); }
  decline() { const f = this.snap.found; if (!f) return; this.net?.send({ t: 'decline', matchId: f.matchId }); this.set({ found: null }); }
  /** 0.3.10: watch a live match read-only (no id: the busiest). The server answers with a matchStart. */
  spectate(matchId?: string, seatId?: string) {
    this.leaveSearch();
    if (!this.net?.send({ t: 'spectate', matchId, seatId })) { this.set({ notice: 'Not connected to the online server.' }); return false; }
    this.set({ notice: null });
    return true;
  }
  /** 0.3.11 parties. */
  partyInvite(name: string) { if (!this.net?.send({ t: 'partyInvite', name })) this.set({ notice: 'Not connected to the online server.' }); }
  partyAnswer(accept: boolean) { const i = this.snap.invite; if (!i) return; if (accept) this.leaveSearch(); this.net?.send({ t: accept ? 'partyAccept' : 'partyDecline', partyId: i.partyId }); this.set({ invite: null }); }
  partyLeave() { this.leaveSearch(); this.net?.send({ t: 'partyLeave' }); this.set({ party: null }); }
  notify(text: string) { this.set({ notice: text }); }
  unspectate() { this.net?.send({ t: 'unspectate' }); }
  clearNotice() { this.set({ notice: null }); }
  /** The app took the finished match to the results screen. */
  finishMatch() { this.snap.match?.dispose(); this.set({ match: null }); }
}

export const online = new OnlineService();
export function useOnline(): OnlineSnapshot { return useSyncExternalStore(online.subscribe, online.getSnapshot, online.getSnapshot); }

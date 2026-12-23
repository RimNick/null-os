/**
 * NULL online connection: one WebSocket to the match server, with automatic
 * reconnect (backoff) and a stored player token so a dropped or restarted client
 * gets its seat back. Works in the renderer and in Node 22+ (global WebSocket),
 * which the simulated-client tests and the load script use.
 */
import { PROTOCOL_VERSION, type ClientMsg, type SeasonBank, type ServerMsg } from '../../core/net/protocol';

export type NetStatus = 'offline' | 'connecting' | 'online' | 'reconnecting' | 'error';
export type TokenStore = { get(url: string): string | null; set(url: string, token: string): void };
type Handler = (msg: ServerMsg) => void;

export const memoryTokens = (): TokenStore => { const m = new Map<string, string>(); return { get: (u) => m.get(u) ?? null, set: (u, t) => void m.set(u, t) }; };
export const localTokens = (): TokenStore => ({
  get: (u) => { try { return localStorage.getItem(`null.online.token:${u}`); } catch { return null; } },
  set: (u, t) => { try { localStorage.setItem(`null.online.token:${u}`, t); } catch { /* storage unavailable */ } },
});

/** ws://host:port/ws from what a player types ("localhost:8787", "https://x.example", "wss://x/ws"). */
export function normaliseServerUrl(input: string): string {
  let s = input.trim();
  if (!s) return '';
  if (!/^[a-z]+:\/\//i.test(s)) s = (/^(localhost|127\.|192\.168\.|10\.|\[?::1)/.test(s) ? 'ws://' : 'wss://') + s;
  s = s.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  const u = new URL(s);
  if (u.pathname === '/' || u.pathname === '') u.pathname = '/ws';
  return u.toString().replace(/\/$/, '');
}

export class NetClient {
  status: NetStatus = 'offline';
  playerId: string | null = null;
  name: string;
  bank: SeasonBank | null = null;
  serverInfo: Extract<ServerMsg, { t: 'welcome' }>['server'] | null = null;
  rttMs: number | null = null;
  lastError: string | null = null;
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private statusHandlers = new Set<(s: NetStatus) => void>();
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private wanted = false;

  constructor(readonly url: string, opts: { name: string; rank?: string; version?: string; tokens?: TokenStore; session?: string }, private tokens: TokenStore = opts.tokens ?? memoryTokens()) {
    this.name = opts.name;
    this.session = opts.session;
    this.rank = opts.rank;
    this.version = opts.version;
  }
  rank?: string;
  version?: string;
  /** 0.3.9: account session token for this server (required when the server requires accounts). */
  session?: string;

  get online() { return this.status === 'online'; }

  on<T extends ServerMsg['t']>(t: T, fn: (msg: Extract<ServerMsg, { t: T }>) => void): () => void {
    let set = this.handlers.get(t);
    if (!set) this.handlers.set(t, (set = new Set()));
    set.add(fn as Handler);
    return () => set!.delete(fn as Handler);
  }
  onStatus(fn: (s: NetStatus) => void) { this.statusHandlers.add(fn); return () => this.statusHandlers.delete(fn); }

  private setStatus(s: NetStatus) {
    if (this.status === s) return;
    this.status = s;
    for (const f of this.statusHandlers) f(s);
  }

  connect() {
    this.wanted = true;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    this.setStatus(this.retry ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try { ws = new WebSocket(this.url); } catch (e) { this.lastError = (e as Error).message; this.setStatus('error'); this.wanted = false; return; }
    this.ws = ws;
    ws.onopen = () => {
      this.send({ t: 'hello', protocol: PROTOCOL_VERSION, token: this.tokens.get(this.url) ?? undefined, name: this.name, rank: this.rank, version: this.version, session: this.session });
    };
    ws.onmessage = (ev) => {
      let msg: ServerMsg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
      if (msg.t === 'welcome') {
        this.playerId = msg.playerId; this.bank = msg.bank; this.serverInfo = msg.server; this.name = msg.name;
        this.tokens.set(this.url, msg.token);
        this.retry = 0;
        this.lastError = null;
        this.setStatus('online');
        this.startPing();
      } else if (msg.t === 'pong') this.rttMs = Date.now() - msg.c;
      else if (msg.t === 'result' || msg.t === 'bank') this.bank = msg.bank;
      else if (msg.t === 'error') { this.lastError = msg.message; if (msg.code === 'protocol' || msg.code === 'account') this.wanted = false; }
      const set = this.handlers.get(msg.t);
      if (set) for (const f of [...set]) f(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.stopPing();
      if (ev.code === 4000) { this.lastError = 'Signed in from another window.'; this.wanted = false; }
      if (!this.wanted) { this.setStatus(this.lastError ? 'error' : 'offline'); return; }
      this.retry++;
      this.setStatus('reconnecting');
      const delay = Math.min(10_000, 500 * 2 ** Math.min(this.retry - 1, 5));
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => { this.lastError = `Could not reach ${this.url}.`; };
  }

  disconnect() {
    this.wanted = false;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.stopPing();
    this.retry = 0;
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* already closed */ }
    this.setStatus('offline');
  }

  /** Test helper: drop the socket as if the network failed (the client reconnects by itself). */
  simulateDrop() { try { this.ws?.close(); } catch { /* closed */ } }

  send(msg: ClientMsg): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private startPing() {
    this.stopPing();
    this.send({ t: 'ping', c: Date.now() });
    this.pingTimer = setInterval(() => this.send({ t: 'ping', c: Date.now() }), 5000);
  }
  private stopPing() { if (this.pingTimer) clearInterval(this.pingTimer); this.pingTimer = null; }
}

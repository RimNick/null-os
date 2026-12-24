/**
 * Pretend players for the load test (one process holds a share of them). Started by run.mjs, never by hand.
 * Each one does what the game does: opens the website, signs up, connects, reports its profile, asks for friends every
 * 15 seconds, pings every 5, queues, accepts, readies and trades. They read only what the server sends.
 */
import WebSocket from 'ws';
import { FRAME_FIELDS, FRAME_STRIDE, PROTOCOL_VERSION, unpackFrame, type ClientMsg, type QueueMode, type ServerMsg } from '../../src/core/net/protocol';
import type { MatchFormat } from '../../src/core/match/match';
import type { MatchLengthPreset } from '../../src/core/config';

export type Plan = { mode: QueueMode; format: MatchFormat; preset: MatchLengthPreset };
type Cmd =
  | { do: 'signup'; overMs: number } | { do: 'queue'; plans: Record<number, Plan>; overMs: number }
  | { do: 'rematch'; share: number } | { do: 'drop'; share: number } | { do: 'report' } | { do: 'bye' };

const [port, from, to, version] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4]), process.argv[5]];
const base = `http://127.0.0.1:${port}`;
const ASK = FRAME_FIELDS.indexOf('ask');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (m: unknown) => process.send?.(m);
let measured = { orderMs: [] as number[], tickGapMs: [] as number[], signupMs: [] as number[], siteMs: [] as number[], apiMs: [] as number[], foundMs: [] as number[] };
const errors = new Map<string, number>();
const oops = (what: string) => errors.set(what, (errors.get(what) ?? 0) + 1);

class Player {
  readonly name: string;
  token = '';
  ws: WebSocket | null = null;
  wanted = false; tries = 0;
  online = false; everOnline = false;
  matchId = ''; seatId = ''; phase = ''; seated = false;
  symbols: string[] = []; frame = ''; cash = 0; positions: Array<{ symbol: string; quantity: number }> = [];
  queuedAt = 0; lastTick = 0; tickMs = 0;
  orders = new Map<string, number>(); seq = 0; nextOrder = 0;
  matches = 0; results = 0; rejected = 0; unexpectedDrops = 0; reconnects = 0; bytes = 0; ticks = 0; filled = 0;
  rematchId = ''; bank = 0;

  constructor(readonly n: number) { this.name = `Test_${String(n).padStart(3, '0')}`; }

  /** Everyone comes from their own address, as through Render's proxy. */
  get headers() { return { 'x-forwarded-for': `10.9.${this.n >> 8}.${this.n & 255}`, 'content-type': 'application/json', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) }; }

  async http(path: string, into: number[], body?: unknown, extra: Record<string, string> = {}): Promise<{ status: number; data: any }> {
    const t = performance.now();
    try {
      const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...this.headers, ...extra }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) });
      const text = await r.text();
      into.push(performance.now() - t);
      if (!r.ok) oops(`${path} answered ${r.status}`);
      try { return { status: r.status, data: JSON.parse(text) }; } catch { return { status: r.status, data: null }; }
    } catch (e) { oops(`${path} failed: ${(e as Error).name}`); return { status: 0, data: null }; }
  }

  async arrive() {
    await this.http('/', measured.siteMs, undefined, { accept: 'text/html' });
    await this.http('/api/beta', measured.apiMs);
    const r = await this.http('/api/auth/signup', measured.signupMs, { email: `${this.name}@load.test`, callsign: this.name, password: `pw-${this.name}-long` });
    if (r.status !== 201) return;
    this.token = r.data.token;
    this.connect();
    setInterval(() => { if (this.online) void this.http('/api/auth/friends', measured.apiMs); }, 15_000);
    setInterval(() => this.send({ t: 'ping', c: Date.now() }), 5_000);
  }

  connect() {
    this.wanted = true;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { 'x-forwarded-for': this.headers['x-forwarded-for'] } });
    this.ws = ws;
    ws.on('open', () => this.send({ t: 'hello', protocol: PROTOCOL_VERSION, name: this.name, rank: 'Iron IV', version, session: this.token }));
    ws.on('message', (d) => { const s = d.toString(); this.bytes += s.length; this.got(JSON.parse(s) as ServerMsg); });
    ws.on('error', (e) => oops(`connection: ${(e as NodeJS.ErrnoException).code ?? e.message}`));
    ws.on('close', (code) => {
      if (this.ws !== ws) return;
      if (this.online && this.wanted) { this.unexpectedDrops++; oops(`connection closed by the server (${code})`); }
      this.online = false; this.ws = null;
      // The game's own waiting times: half a second, doubling, ten seconds at most.
      if (this.wanted) setTimeout(() => this.connect(), Math.min(10_000, 500 * 2 ** Math.min(this.tries++, 5)));
    });
  }

  send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }

  drop() { const ws = this.ws; if (!ws) return; this.online = false; this.ws = null; ws.terminate(); setTimeout(() => this.connect(), 500); }

  got(m: ServerMsg) {
    switch (m.t) {
      case 'welcome':
        if (this.everOnline) this.reconnects++;
        this.online = this.everOnline = true; this.tries = 0; this.bank = m.bank.net;
        this.send({ t: 'profile', profile: { version, rank: { tier: 'Iron', division: 3, lp: 0 }, highestRank: { tier: 'Iron', division: 3, lp: 0 }, xp: 0, achievements: [], wearing: {}, motto: '', badges: [], owned: [], stats: {}, challenges: [], lessons: 0, drills: 0, bosses: {}, clan: null, strategies: 0, personalSessions: 0 } });
        if (this.reconnects === 0) { this.send({ t: 'lootDaily' }); void this.http('/api/season', measured.apiMs); }
        return;
      case 'matchFound': setTimeout(() => this.send({ t: 'accept', matchId: m.matchId }), 500 + Math.random() * 3000); return;
      case 'matchCancelled': oops(`match cancelled: ${m.reason}`); this.queuedAt = 0; return;
      case 'matchStart': {
        const again = this.matchId === m.matchId;
        this.matchId = m.matchId; this.seatId = m.seatId; this.phase = m.phase; this.seated = true;
        this.symbols = m.market.assets.map((a) => a.symbol); this.frame = m.frame;
        this.cash = m.account.cash; this.positions = m.account.positions; this.lastTick = 0;
        this.tickMs = (m.market.marketConfig.tickSeconds * 1000) / m.config.acceleration;
        if (again) return;
        this.matches++;
        if (this.queuedAt) measured.foundMs.push(performance.now() - this.queuedAt);
        this.nextOrder = 0;
        // Open a few charts, then press Ready. In Casual, one in four lets the Autopilot trade.
        for (let i = 0; i < 3; i++) this.send({ t: 'history', symbol: this.symbols[Math.floor(Math.random() * this.symbols.length)] });
        setTimeout(() => this.send({ t: 'ready' }), 2000 + Math.random() * 6000);
        if (m.mode === 'casual' && this.n % 4 === 0) this.send({ t: 'autopilot', choice: 'balanced' });
        return;
      }
      case 'phase': this.phase = m.phase; this.lastTick = 0; return;
      case 'accountDelta': this.cash = m.delta.cash; this.positions = m.delta.positions; if (m.delta.fills.length) this.filled += m.delta.fills.length; return;
      case 'tick': {
        const now = performance.now();
        // Behind time = how much later than the match's own rhythm this price arrived.
        if (this.lastTick && m.phase === 'live') measured.tickGapMs.push(Math.max(0, now - this.lastTick - this.tickMs));
        this.lastTick = now; this.ticks++; this.frame = m.frame; this.phase = m.phase;
        if (m.phase === 'live' && now > this.nextOrder) { if (this.nextOrder) this.trade(); this.nextOrder = now + 3000 + Math.random() * 9000; }
        return;
      }
      case 'orderAck': { const t = this.orders.get(m.clientOrderId); if (t) measured.orderMs.push(performance.now() - t); this.orders.delete(m.clientOrderId); if (!m.ok) { this.rejected++; if (/Too many/.test(m.error ?? '')) oops(`order refused: ${m.error}`); } return; }
      case 'result': this.results++; this.seated = false; this.queuedAt = 0; this.phase = ''; this.bank = m.bank.net; this.rematchId = m.rematch?.matchId ?? ''; this.orders.clear() /* sent as the match ended: nothing to wait for */; return;
      case 'error': oops(`${m.code}: ${m.message}`); return;
    }
  }

  trade() {
    const id = `${this.name}-${++this.seq}`, own = this.positions.filter((p) => p.quantity > 0);
    if (Math.random() < 0.15) this.send({ t: 'emote', emote: 'cheer' });
    if (own.length && Math.random() < 0.5) {
      const p = own[Math.floor(Math.random() * own.length)];
      this.orders.set(id, performance.now());
      return this.send({ t: 'order', req: { clientOrderId: id, symbol: p.symbol, side: 'sell', type: 'market', quantity: p.quantity } });
    }
    const f = unpackFrame(this.frame), a = Math.floor(Math.random() * Math.min(20, this.symbols.length)), ask = f[a * FRAME_STRIDE + ASK];
    if (!(ask > 0) || this.cash < 100) return;
    this.orders.set(id, performance.now());
    this.send({ t: 'order', req: { clientOrderId: id, symbol: this.symbols[a], side: 'buy', type: 'market', quantity: (this.cash * 0.2) / ask } });
  }
}

const players = Array.from({ length: to - from }, (_, i) => new Player(from + i));
let busyMs = 0, mark = performance.now();
setInterval(() => { const now = performance.now(); busyMs = Math.max(busyMs, now - mark - 100); mark = now; }, 100);

process.on('message', async (c: Cmd) => {
  if (c.do === 'signup') for (const p of players) setTimeout(() => void p.arrive(), Math.random() * c.overMs);
  if (c.do === 'queue') for (const p of players) { const plan = c.plans[p.n]; if (plan) setTimeout(() => { p.queuedAt = performance.now(); p.send({ t: 'queue', market: 'synthetic', ...plan }); }, Math.random() * c.overMs); }
  if (c.do === 'rematch') for (const p of players) if (p.rematchId) p.send({ t: 'rematch', matchId: p.rematchId, want: Math.random() < c.share });
  if (c.do === 'drop') for (const p of players) if (Math.random() < c.share) p.drop();
  if (c.do === 'report') {
    say({ report: { ...measured, busyMs, errors: Object.fromEntries(errors),
      players: players.map((p) => ({ name: p.name, signedUp: !!p.token, online: p.online, seated: p.seated, waiting: !!p.queuedAt, matches: p.matches, results: p.results, drops: p.unexpectedDrops, reconnects: p.reconnects, rejected: p.rejected, filled: p.filled, bytes: p.bytes, ticks: p.ticks, bank: p.bank })) } });
    measured = { orderMs: [], tickGapMs: [], signupMs: [], siteMs: [], apiMs: [], foundMs: [] }; errors.clear(); busyMs = 0;
  }
  if (c.do === 'bye') { for (const p of players) { p.wanted = false; p.ws?.terminate(); } await wait(50); process.exit(0); }
});
process.on('disconnect', () => process.exit(0));
say({ ready: true });

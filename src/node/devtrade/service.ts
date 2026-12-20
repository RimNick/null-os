import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { BinanceClient, BinanceError, floorToStep, type BinanceVenue, type BookTicker, type ExOrder, type Fetch, type Keys, type SymbolRules } from './binance';
import { check, dailyLimitHit, DEFAULT_LIMITS, ledgerPnl, rollLedger, sanitizeLimits, type DayLedger, type Limits, type OrderIntent, type Venue } from './guard';
import { newPaper, paperCancel, paperPlace, paperTick, type PaperFill, type PaperState } from './paper';
import { DEV_GRANT_PUBLIC_KEY, verifyGrant, type DevGrant } from './grant';

/**
 * DEVELOPER TRADING SERVICE (0.3.22). Lives in the Electron main process. The renderer talks to it only through the
 * narrow `nullDev` bridge and never sees API keys: keys go in once, are encrypted with the operating system's key store
 * (Electron safeStorage: DPAPI on Windows, Keychain on macOS) and are only decrypted here to sign requests.
 *
 * Safety, in order: developer grant check on every call, venue (paper by default, live only by explicit arming with a key
 * that cannot withdraw), the risk guard (guard.ts) on every order, a kill switch, and an activity log without secrets.
 * Live mode is never restored on start-up: the program always opens in paper or testnet mode.
 */
export type VaultCrypto = { available(): boolean; encrypt(plain: string): Buffer; decrypt(cipher: Buffer): string };

export const DEFAULT_WATCH = ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'DOGE', 'ADA', 'TRX', 'LINK', 'AVAX', 'LTC', 'DOT'];
export const LIVE_PHRASE = 'TRADE REAL MONEY';
/** 0.3.25: most coins the tab watches at once (one price request covers them all every 5 seconds). */
export const MAX_WATCH = 150;
/** Not worth watching: dollar and euro stablecoins, gold tokens, and leveraged tokens. */
const SKIP_COIN = /^(USDC|FDUSD|TUSD|USDP|BUSD|DAI|EUR|EURI|AEUR|USDE|USD1|XUSD|BFUSD|PAXG|XAUT|PYUSD|RLUSD|UST|USTC|GBP|TRY|BRL)$|(UP|DOWN|BULL|BEAR)$/;
const POLL_MS = 5000;
const ACCOUNT_MS = 10_000;

type Settings = { venue: Venue; limits: Limits; watch: string[]; autopilotToExchange: string[] };
type KeyFile = Partial<Record<BinanceVenue, { blob: string; hint: string; savedAt: string; restrictions?: { withdrawals: boolean; trading: boolean } }>>;
type Tracked = { symbol: string; orderId: number; side: 'buy' | 'sell'; counted: number; source: OrderIntent['source']; model?: string };

export type DevOrderRow = { id: string; symbol: string; side: 'buy' | 'sell'; type: string; status: string; qty: number; filledQty: number; price: number; quoteQty: number; time: number; source?: string };
export type DevStatus = {
  unlocked: boolean;
  grant: { callsign: string; exp: number } | null;
  venue: Venue;
  marketSource: string;
  limits: Limits;
  kill: { on: boolean; reason?: string; at?: string };
  dayPnlUsd: number;
  dailyLimitHit: boolean;
  encryption: boolean;
  keys: Record<BinanceVenue, { saved: boolean; hint?: string; withdrawals?: boolean }>;
  balances: Array<{ asset: string; free: number; locked: number; usd: number }>;
  equityUsd: number;
  openOrders: DevOrderRow[];
  recent: DevOrderRow[];
  quotes: Record<string, { bid: number; ask: number; time: number }>;
  stats: Record<string, { volume24h: number; change24h: number }>;
  watch: string[];
  autopilotToExchange: string[];
  error: string | null;
  updatedAt: number;
};

export type PlaceResult = { ok: true; message: string; order: DevOrderRow } | { ok: false; message: string };
export type Preview = { ok: true; token: string; summary: string; notionalUsd: number; venue: Venue } | { ok: false; message: string };

export class DevTradeService {
  private settings: Settings;
  private grant: DevGrant | null = null;
  private kill: DevStatus['kill'] = { on: false };
  private ledgers: Record<Venue, DayLedger>;
  private paper: PaperState;
  private rules = new Map<string, SymbolRules>();
  private rulesVenue: string | null = null;
  private quotes = new Map<string, BookTicker & { time: number }>();
  private stats = new Map<string, { volume24h: number; change24h: number }>();
  private balances: Array<{ asset: string; free: number; locked: number }> = [];
  private exOpen: ExOrder[] = [];
  private exRecent: DevOrderRow[] = [];
  private tracked: Tracked[] = [];
  private previews = new Map<string, { intent: OrderIntent; venue: Venue; expires: number }>();
  private error: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastAccount = 0;
  private lastStats = 0;
  private busy = false;
  listener: ((s: DevStatus) => void) | null = null;

  constructor(private readonly dir: string, private readonly fetchFn: Fetch, private readonly vault: VaultCrypto, private readonly now: () => number = Date.now, private readonly grantKey: string = DEV_GRANT_PUBLIC_KEY) {
    mkdirSync(dir, { recursive: true });
    const saved = this.read<Partial<Settings>>('settings.json') ?? {};
    // Never start in live mode: live must be armed again, by hand, every session.
    const venue: Venue = saved.venue === 'testnet' ? 'testnet' : 'paper';
    this.settings = {
      venue,
      limits: sanitizeLimits(saved.limits),
      watch: Array.isArray(saved.watch) && saved.watch.length ? saved.watch.filter((s) => /^[A-Z0-9]{2,12}$/.test(s)).slice(0, MAX_WATCH) : DEFAULT_WATCH,
      autopilotToExchange: [], // models always start paper-only
    };
    this.kill = this.read<DevStatus['kill']>('kill.json') ?? { on: false };
    const l = this.read<Record<Venue, DayLedger>>('ledger.json');
    const t = this.now();
    this.ledgers = { paper: rollLedger(l?.paper ?? null, t), testnet: rollLedger(l?.testnet ?? null, t), live: rollLedger(l?.live ?? null, t) };
    this.paper = this.read<PaperState>('paper.json') ?? newPaper(t);
    this.grant = verifyGrant(this.read<{ token: string }>('grant.json')?.token, t, this.grantKey);
  }

  // ------------------------------------------------------------------ storage
  private read<T>(name: string): T | null { try { return JSON.parse(readFileSync(join(this.dir, name), 'utf8')) as T; } catch { return null; } }
  private write(name: string, v: unknown) {
    const f = join(this.dir, name);
    writeFileSync(`${f}.tmp`, JSON.stringify(v), { mode: 0o600 });
    renameSync(`${f}.tmp`, f);
  }
  private log(action: string, detail: Record<string, unknown> = {}) {
    try { appendFileSync(join(this.dir, 'activity.jsonl'), `${JSON.stringify({ at: new Date(this.now()).toISOString(), venue: this.settings.venue, action, ...detail })}\n`, { mode: 0o600 }); } catch { /* disk issue */ }
  }
  private saveSettings() { this.write('settings.json', { ...this.settings, autopilotToExchange: [] }); }

  // ------------------------------------------------------------------ access
  get unlocked() { return !!this.grant && this.grant.exp > this.now(); }
  private need() { if (!this.unlocked) throw new Error('Developer access is not unlocked on this PC.'); }

  /** Store a grant from the official server. Returns whether it is valid. */
  unlock(token: unknown): boolean {
    const g = verifyGrant(token, this.now(), this.grantKey);
    if (!g) return false;
    this.grant = g;
    this.write('grant.json', { token });
    this.log('unlock', { callsign: g.callsign });
    return true;
  }
  lock() { this.grant = null; this.write('grant.json', {}); this.stop(); }

  // ------------------------------------------------------------------ keys
  private keyFile(): KeyFile { return this.read<KeyFile>('keys.json') ?? {}; }
  private keys(v: BinanceVenue): Keys | null {
    const k = this.keyFile()[v];
    if (!k) return null;
    try { return JSON.parse(this.vault.decrypt(Buffer.from(k.blob, 'base64'))) as Keys; } catch { return null; }
  }
  private client(v: BinanceVenue): BinanceClient { return new BinanceClient(v, this.fetchFn, this.keys(v)); }
  private marketClient(): BinanceClient { return this.settings.venue === 'testnet' ? new BinanceClient('testnet', this.fetchFn) : new BinanceClient('public', this.fetchFn); }

  /** Check the key with Binance, refuse one that can withdraw (live), then encrypt and store it. The key never comes back out. */
  async saveKeys(v: BinanceVenue, apiKey: unknown, secret: unknown): Promise<{ ok: boolean; message: string }> {
    this.need();
    if (v !== 'testnet' && v !== 'live') return { ok: false, message: 'Unknown mode.' };
    const k = String(apiKey ?? '').trim(), s = String(secret ?? '').trim();
    if (!/^[A-Za-z0-9]{16,128}$/.test(k) || !/^[A-Za-z0-9]{16,128}$/.test(s)) return { ok: false, message: 'Paste the API key and the secret key exactly as Binance shows them.' };
    if (!this.vault.available()) return { ok: false, message: 'This PC cannot encrypt secrets (the operating system key store is unavailable), so keys are not saved.' };
    const c = new BinanceClient(v, this.fetchFn, { apiKey: k, secret: s });
    let restrictions: { withdrawals: boolean; trading: boolean } | undefined;
    try {
      const acct = await c.balances();
      if (!acct.canTrade) return { ok: false, message: 'This key cannot trade. Turn on "Enable Spot & Margin Trading" for it on Binance.' };
      if (v === 'live') {
        const r = await c.apiRestrictions();
        restrictions = { withdrawals: r.enableWithdrawals, trading: r.enableSpotAndMarginTrading };
        if (r.enableWithdrawals) return { ok: false, message: 'Refused: this key is allowed to withdraw funds. Make a new key with withdrawals OFF (Binance → API Management → Edit restrictions), then paste that one.' };
        if (!r.enableSpotAndMarginTrading) return { ok: false, message: 'This key does not have Spot trading turned on.' };
      }
    } catch (e) {
      return { ok: false, message: `Binance did not accept this key: ${(e as Error).message}` };
    }
    const file = this.keyFile();
    file[v] = { blob: this.vault.encrypt(JSON.stringify({ apiKey: k, secret: s })).toString('base64'), hint: `${k.slice(0, 4)}…${k.slice(-4)}`, savedAt: new Date(this.now()).toISOString(), restrictions };
    this.write('keys.json', file);
    this.log('keys-saved', { keyVenue: v, hint: file[v]!.hint });
    this.lastAccount = 0;
    return { ok: true, message: v === 'live' ? 'Live key saved, encrypted on this PC. It cannot withdraw.' : 'Testnet key saved, encrypted on this PC.' };
  }

  forgetKeys(v: BinanceVenue) {
    this.need();
    const file = this.keyFile(); delete file[v]; this.write('keys.json', file);
    if (this.settings.venue === v) this.settings.venue = 'paper';
    this.log('keys-removed', { keyVenue: v });
  }

  // ------------------------------------------------------------------ settings
  async setVenue(v: Venue, phrase?: unknown): Promise<{ ok: boolean; message: string }> {
    this.need();
    if (v === this.settings.venue) return { ok: true, message: 'Already in this mode.' };
    if (v !== 'paper' && !this.keys(v)) return { ok: false, message: `Save a ${v === 'live' ? 'live' : 'testnet'} API key first.` };
    if (v === 'live') {
      if (phrase !== LIVE_PHRASE) return { ok: false, message: `Type ${LIVE_PHRASE} to switch on live trading.` };
      if (this.kill.on) return { ok: false, message: 'Switch the kill switch off first.' };
      try {
        const r = await this.client('live').apiRestrictions();
        if (r.enableWithdrawals) return { ok: false, message: 'Refused: your live key can withdraw funds now. Turn withdrawals off for it on Binance.' };
      } catch (e) { return { ok: false, message: `Could not confirm the key's permissions with Binance, so live mode stays off: ${(e as Error).message}` }; }
    }
    this.settings.venue = v;
    this.settings.autopilotToExchange = [];
    this.balances = []; this.exOpen = []; this.exRecent = []; this.quotes.clear(); this.rulesVenue = null; this.lastAccount = 0; this.lastStats = 0;
    this.saveSettings();
    this.log('venue', { to: v });
    void this.refresh(true);
    return { ok: true, message: v === 'live' ? 'LIVE: orders now use real money.' : v === 'testnet' ? 'Testnet: orders go to Binance with fake money.' : 'Paper: simulated money at real prices.' };
  }

  setLimits(raw: Partial<Limits>) {
    this.need();
    this.settings.limits = sanitizeLimits(raw, this.settings.limits);
    this.saveSettings();
    this.log('limits', { ...this.settings.limits });
    return this.settings.limits;
  }

  setWatch(list: unknown) {
    this.need();
    if (!Array.isArray(list)) return;
    const w = [...new Set(list.map((s) => String(s).toUpperCase()).filter((s) => /^[A-Z0-9]{2,12}$/.test(s) && s !== 'USDT'))].slice(0, MAX_WATCH);
    if (!w.length) return;
    this.settings.watch = w; this.rulesVenue = null; this.lastStats = 0;
    this.saveSettings();
    void this.refresh(true);
  }

  /** Let one Autopilot model send its orders to the exchange (testnet or live). Off again at every start. */
  setAutopilotToExchange(model: string, on: boolean, phrase?: unknown): { ok: boolean; message: string } {
    this.need();
    if (!/^[a-z0-9:_-]{2,40}$/i.test(model)) return { ok: false, message: 'Unknown model.' };
    if (on && this.settings.venue === 'paper') return { ok: false, message: 'In paper mode every model is already paper-only. Switch to testnet or live first.' };
    if (on && this.settings.venue === 'live' && phrase !== LIVE_PHRASE) return { ok: false, message: `Type ${LIVE_PHRASE} to let a model trade real money.` };
    const set = new Set(this.settings.autopilotToExchange);
    if (on) set.add(model); else set.delete(model);
    this.settings.autopilotToExchange = [...set];
    this.log('autopilot-exchange', { model, on });
    return { ok: true, message: on ? `${model} now sends its trades to Binance (${this.settings.venue}).` : `${model} is paper-only again.` };
  }

  async setKill(on: boolean, reason = 'switched on by hand'): Promise<void> {
    this.need();
    this.kill = on ? { on: true, reason, at: new Date(this.now()).toISOString() } : { on: false };
    this.write('kill.json', this.kill);
    this.log(on ? 'kill-on' : 'kill-off', { reason });
    if (on) {
      this.settings.autopilotToExchange = [];
      this.previews.clear();
      await this.cancelAllOrders();
    }
    this.emit();
  }

  // ------------------------------------------------------------------ data
  pair = (s: string) => `${s}USDT`;
  private quote(sym: string) { return this.quotes.get(sym); }
  private bidOf = (sym: string) => (sym === 'USDT' ? 1 : this.quotes.get(sym)?.bid ?? 0);

  private async ensureRules() {
    const key = `${this.settings.venue === 'testnet' ? 'testnet' : 'live'}:${this.settings.watch.join(',')}`;
    if (this.rulesVenue === key) return;
    const pairs = this.settings.watch.map(this.pair);
    const c = this.marketClient();
    const all = this.settings.venue === 'testnet' ? await c.exchangeInfo(null) : await c.exchangeInfo(pairs);
    this.rules.clear();
    for (const r of all) if (r.quote === 'USDT' && pairs.includes(r.symbol) && r.status === 'TRADING') this.rules.set(r.base, r);
    this.rulesVenue = key;
  }

  /** 0.3.25: the n most traded coins against USDT on the current market (stablecoins and leveraged tokens left out). */
  async topCoins(n: unknown): Promise<string[]> {
    this.need();
    const k = Math.max(1, Math.min(MAX_WATCH, Math.round(Number(n) || 50)));
    const all = await this.marketClient().tickers24h(null);
    return all
      .filter((x) => x.symbol.endsWith('USDT') && x.quoteVolume > 0)
      .map((x) => ({ base: x.symbol.slice(0, -4), v: x.quoteVolume }))
      .filter((x) => /^[A-Z0-9]{2,12}$/.test(x.base) && !SKIP_COIN.test(x.base))
      .sort((a, b) => b.v - a.v)
      .slice(0, k)
      .map((x) => x.base);
  }

  async klines(symbol: string, interval: '1m' | '5m' | '15m') {
    this.need();
    if (!this.rules.has(symbol)) throw new Error('Unknown coin.');
    return this.marketClient().klines(this.pair(symbol), interval, interval === '1m' ? 480 : 300);
  }

  /** One polling round: prices every time, account every 10 s, 24h stats every 10 min. */
  async refresh(force = false) {
    if (!this.unlocked || (this.busy && !force)) return;
    this.busy = true;
    try {
      await this.ensureRules();
      const symbols = [...this.rules.keys()];
      if (symbols.length) {
        const t = this.now();
        const qs = await this.marketClient().bookTickers(symbols.map(this.pair));
        for (const q of qs) { const base = q.symbol.replace(/USDT$/, ''); this.quotes.set(base, { ...q, symbol: base, time: t }); }
        if (t - this.lastStats > 600_000) {
          this.lastStats = t;
          try { for (const x of await this.marketClient().tickers24h(symbols.map(this.pair))) this.stats.set(x.symbol.replace(/USDT$/, ''), { volume24h: x.quoteVolume, change24h: x.changePct / 100 }); } catch { /* optional */ }
        }
      }
      this.ledgers[this.settings.venue] = rollLedger(this.ledgers[this.settings.venue], this.now());
      if (this.settings.venue === 'paper') {
        const fills = paperTick(this.paper, (s) => this.quote(s));
        for (const f of fills) this.recordPaper(f, 'manual');
        if (fills.length) this.write('paper.json', this.paper);
      } else if (force || this.now() - this.lastAccount > ACCOUNT_MS) {
        await this.refreshAccount(this.settings.venue);
      }
      this.error = null;
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      this.busy = false;
    }
    this.emit();
  }

  private async refreshAccount(v: BinanceVenue) {
    const c = this.client(v);
    this.lastAccount = this.now();
    const a = await c.balances();
    this.balances = a.balances;
    this.exOpen = (await c.openOrders()).filter((o) => o.symbol.endsWith('USDT'));
    // Orders placed here that are no longer open: count what filled in today's ledger.
    for (const t of this.tracked) {
      if (this.exOpen.some((o) => o.orderId === t.orderId)) continue;
      try {
        const o = await c.getOrder(this.pair(t.symbol), t.orderId);
        this.countExchangeFill(o, t);
      } catch { /* try again next round */ continue; }
      t.counted = -1;
    }
    this.tracked = this.tracked.filter((t) => t.counted >= 0);
    this.write('ledger.json', this.ledgers);
  }

  private countExchangeFill(o: ExOrder, t: Tracked) {
    const newQty = o.executedQty - t.counted;
    if (newQty <= 1e-12) return;
    const avg = o.executedQty > 0 ? o.cummulativeQuoteQty / o.executedQty : 0;
    const base = t.symbol;
    let feeUsd = 0;
    if (o.fills?.length) for (const f of o.fills) feeUsd += f.commissionAsset === 'USDT' ? f.commission : f.commission * this.bidOf(f.commissionAsset === base ? base : f.commissionAsset);
    else feeUsd = newQty * avg * 0.001; // estimate: Binance's standard 0.1% when the fill details are not returned
    this.ledgers[this.settings.venue].fills.push({ symbol: base, side: t.side, qty: newQty, quoteQty: newQty * avg, feeUsd, time: this.now() });
    t.counted = o.executedQty;
  }

  private recordPaper(f: PaperFill, source: string) {
    this.ledgers.paper.fills.push({ symbol: f.order.symbol, side: f.order.side, qty: f.qty, quoteQty: f.quoteQty, feeUsd: f.feeUsd, time: this.now() });
    this.write('ledger.json', this.ledgers);
    this.log('fill', { symbol: f.order.symbol, side: f.order.side, qty: f.qty, usd: +f.quoteQty.toFixed(2), source });
  }

  // ------------------------------------------------------------------ orders
  private holdingUsd(sym: string): number {
    if (this.settings.venue === 'paper') return (this.paper.coins[sym] ?? 0) * this.bidOf(sym);
    const b = this.balances.find((x) => x.asset === sym);
    return b ? (b.free + b.locked) * this.bidOf(sym) : 0;
  }
  private dayPnl() { return ledgerPnl(this.ledgers[this.settings.venue], this.bidOf); }

  private guard(intent: OrderIntent) {
    const q = this.quote(intent.symbol);
    return check(intent, {
      venue: this.settings.venue, limits: this.settings.limits, killSwitch: this.kill, dayPnlUsd: this.dayPnl(),
      positionUsd: this.holdingUsd(intent.symbol), priceUsd: q ? (intent.side === 'buy' ? q.ask : q.bid) : 0, autopilotToExchange: this.settings.autopilotToExchange,
    });
  }

  private clean(raw: unknown): OrderIntent {
    const r = (raw ?? {}) as Record<string, unknown>;
    const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));
    return {
      symbol: String(r.symbol ?? '').toUpperCase(), side: r.side === 'sell' ? 'sell' : 'buy', type: r.type === 'limit' ? 'limit' : 'market',
      quoteUsd: num(r.quoteUsd), quantity: num(r.quantity), price: num(r.price), source: r.source === 'autopilot' ? 'autopilot' : 'manual',
      model: typeof r.model === 'string' ? r.model.slice(0, 40) : undefined, clientId: typeof r.clientId === 'string' ? r.clientId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) : undefined,
    };
  }

  /** Check an order and describe it. With "confirm each order" on, place() needs the token this returns. */
  preview(raw: unknown): Preview {
    this.need();
    const intent = this.clean(raw);
    if (!this.rules.has(intent.symbol)) return { ok: false, message: `${intent.symbol || 'That coin'} is not tradable in this mode.` };
    const g = this.guard(intent);
    if (!g.ok) return { ok: false, message: g.reason };
    const token = randomBytes(12).toString('hex');
    for (const [k, p] of this.previews) if (p.expires < this.now()) this.previews.delete(k);
    this.previews.set(token, { intent, venue: this.settings.venue, expires: this.now() + 60_000 });
    const v = this.settings.venue;
    const what = intent.side === 'buy' ? `Buy about $${g.notionalUsd.toFixed(2)} of ${intent.symbol}` : `Sell ${intent.quantity} ${intent.symbol} (about $${g.notionalUsd.toFixed(2)})`;
    return { ok: true, token, notionalUsd: g.notionalUsd, venue: v, summary: `${what}${intent.type === 'limit' ? ` at ${intent.price}` : ' at the market price'} · ${v === 'live' ? 'REAL MONEY' : v === 'testnet' ? 'testnet (fake money)' : 'paper'}` };
  }

  /** Place an order: from a preview token, or directly when "confirm each order" is off. Runs the guard again. */
  async place(arg: { token?: string; order?: unknown }): Promise<PlaceResult> {
    this.need();
    let intent: OrderIntent;
    if (arg.token) {
      const p = this.previews.get(String(arg.token));
      this.previews.delete(String(arg.token));
      if (!p || p.expires < this.now()) return { ok: false, message: 'That confirmation expired. Press the button again.' };
      if (p.venue !== this.settings.venue) return { ok: false, message: 'The mode changed since you confirmed. Nothing was sent.' };
      intent = p.intent;
    } else {
      if (this.settings.limits.confirmEachOrder) return { ok: false, message: 'Confirm each order is on: confirm this order first.' };
      intent = this.clean(arg.order);
      if (!this.rules.has(intent.symbol)) return { ok: false, message: `${intent.symbol || 'That coin'} is not tradable in this mode.` };
    }
    const g = this.guard(intent);
    if (!g.ok) { this.log('refused', { symbol: intent.symbol, side: intent.side, reason: g.reason, source: intent.source }); return { ok: false, message: g.reason }; }
    const clientId = intent.clientId || `null-${randomBytes(8).toString('hex')}`;
    const v = this.settings.venue;
    try {
      let row: DevOrderRow;
      if (v === 'paper') {
        const q = this.quote(intent.symbol)!;
        const r = paperPlace(this.paper, { clientId, symbol: intent.symbol, side: intent.side, type: intent.type, qty: intent.side === 'sell' || intent.type === 'limit' ? intent.quantity ?? (intent.quoteUsd! / Number(intent.price)) : undefined, quoteUsd: intent.side === 'buy' && intent.type === 'market' ? intent.quoteUsd : undefined, price: intent.price }, q, this.now());
        const o = 'order' in r ? r.order : r;
        if ('order' in r) this.recordPaper(r, intent.source);
        this.write('paper.json', this.paper);
        row = { id: `p${o.id}`, symbol: o.symbol, side: o.side, type: o.type, status: o.status, qty: o.qty, filledQty: o.filledQty, price: o.price || (o.filledQty ? o.quoteQty / o.filledQty : 0), quoteQty: o.quoteQty, time: o.time, source: intent.source };
      } else {
        const rules = this.rules.get(intent.symbol)!;
        const q = this.quote(intent.symbol)!;
        const px = intent.type === 'limit' ? Number(intent.price) : intent.side === 'buy' ? q.ask : q.bid;
        const params: Parameters<BinanceClient['newOrder']>[0] = { symbol: rules.symbol, side: intent.side === 'buy' ? 'BUY' : 'SELL', type: intent.type === 'limit' ? 'LIMIT' : 'MARKET', clientOrderId: clientId };
        if (intent.side === 'buy' && intent.type === 'market') params.quoteOrderQty = (Math.floor(Number(intent.quoteUsd) * 100) / 100).toFixed(2);
        else {
          const qty = intent.quantity ?? Number(intent.quoteUsd) / px;
          params.quantity = floorToStep(qty, rules.stepSize);
          if (Number(params.quantity) < rules.minQty || Number(params.quantity) <= 0) return { ok: false, message: `That is below Binance's smallest ${intent.symbol} amount (${rules.minQty}).` };
        }
        if (intent.type === 'limit') params.price = floorToStep(px, rules.tickSize);
        const notional = params.quoteOrderQty ? Number(params.quoteOrderQty) : Number(params.quantity) * px;
        if (rules.minNotional && notional < rules.minNotional) return { ok: false, message: `Binance's minimum order for ${intent.symbol} is $${rules.minNotional}.` };
        const o = await this.client(v).newOrder(params);
        const t: Tracked = { symbol: intent.symbol, orderId: o.orderId, side: intent.side, counted: 0, source: intent.source, model: intent.model };
        this.countExchangeFill(o, t);
        if (o.status !== 'FILLED' && o.status !== 'CANCELED' && o.status !== 'EXPIRED' && o.status !== 'REJECTED') this.tracked.push(t);
        this.write('ledger.json', this.ledgers);
        row = exRow(o, intent.source);
        this.exRecent = [row, ...this.exRecent].slice(0, 100);
        this.lastAccount = 0;
      }
      this.log('order', { symbol: intent.symbol, side: intent.side, type: intent.type, usd: +g.notionalUsd.toFixed(2), status: row.status, source: intent.source, model: intent.model });
      // The daily loss limit trips the kill switch's softer cousin: buying stops, and models go back to paper-only.
      if (dailyLimitHit({ dayPnlUsd: this.dayPnl(), limits: this.settings.limits }) && this.settings.autopilotToExchange.length) { this.settings.autopilotToExchange = []; this.log('daily-limit', { pnl: this.dayPnl() }); }
      void this.refresh(true);
      return { ok: true, message: `${row.status === 'filled' || row.status === 'FILLED' ? 'Filled' : 'Placed'}: ${intent.side === 'buy' ? 'bought' : 'sold'} ${intent.symbol}${v === 'live' ? ' (real money)' : v === 'testnet' ? ' (testnet)' : ' (paper)'}.`, order: row };
    } catch (e) {
      const msg = e instanceof BinanceError ? `Binance: ${e.message}` : (e as Error).message;
      this.log('order-failed', { symbol: intent.symbol, side: intent.side, message: msg, source: intent.source });
      return { ok: false, message: msg };
    }
  }

  async cancel(id: string): Promise<boolean> {
    this.need();
    if (this.settings.venue === 'paper') { const ok = paperCancel(this.paper, Number(id.replace(/^p/, ''))); if (ok) this.write('paper.json', this.paper); this.emit(); return ok; }
    const o = this.exOpen.find((x) => String(x.orderId) === id);
    if (!o) return false;
    await this.client(this.settings.venue).cancelOrder(o.symbol, o.orderId);
    this.log('cancel', { symbol: o.symbol, orderId: o.orderId });
    await this.refresh(true);
    return true;
  }

  private async cancelAllOrders() {
    if (this.settings.venue === 'paper') { for (const o of this.paper.orders) if (o.status === 'open') o.status = 'cancelled'; this.write('paper.json', this.paper); return; }
    try {
      const c = this.client(this.settings.venue);
      const open = await c.openOrders();
      for (const s of new Set(open.map((o) => o.symbol))) await c.cancelAll(s);
      this.log('cancel-all', { count: open.length });
    } catch (e) { this.error = `Kill switch could not cancel every order: ${(e as Error).message}. Check Binance directly.`; }
    await this.refresh(true);
  }

  resetPaper() { this.need(); this.paper = newPaper(this.now()); this.ledgers.paper = rollLedger(null, this.now()); this.write('paper.json', this.paper); this.write('ledger.json', this.ledgers); this.emit(); }

  // ------------------------------------------------------------------ status
  status(): DevStatus {
    const v = this.settings.venue;
    const file = this.keyFile();
    const keys = { testnet: { saved: !!file.testnet, hint: file.testnet?.hint }, live: { saved: !!file.live, hint: file.live?.hint, withdrawals: file.live?.restrictions?.withdrawals } };
    if (!this.unlocked) return { ...EMPTY, keys: { testnet: { saved: false }, live: { saved: false } }, updatedAt: this.now() };
    const bal = v === 'paper'
      ? [{ asset: 'USDT', free: this.paper.usdt, locked: 0 }, ...Object.entries(this.paper.coins).map(([asset, q]) => ({ asset, free: q, locked: 0 }))]
      : this.balances;
    const balances = bal.map((b) => ({ ...b, usd: (b.free + b.locked) * this.bidOf(b.asset) }));
    const rows = (os: ExOrder[]) => os.map((o) => exRow(o));
    const paperRows = this.paper.orders.map((o) => ({ id: `p${o.id}`, symbol: o.symbol, side: o.side, type: o.type, status: o.status, qty: o.qty, filledQty: o.filledQty, price: o.price || (o.filledQty ? o.quoteQty / o.filledQty : 0), quoteQty: o.quoteQty, time: o.time }));
    return {
      unlocked: true, grant: this.grant ? { callsign: this.grant.callsign, exp: this.grant.exp } : null, venue: v,
      marketSource: v === 'testnet' ? 'Binance Spot Testnet prices' : 'Binance live prices',
      limits: this.settings.limits, kill: this.kill, dayPnlUsd: this.dayPnl(), dailyLimitHit: dailyLimitHit({ dayPnlUsd: this.dayPnl(), limits: this.settings.limits }),
      encryption: this.vault.available(), keys, balances, equityUsd: balances.reduce((s, b) => s + b.usd, 0),
      openOrders: v === 'paper' ? paperRows.filter((o) => o.status === 'open') : rows(this.exOpen),
      recent: v === 'paper' ? paperRows.filter((o) => o.status !== 'open').reverse().slice(0, 100) : this.exRecent,
      quotes: Object.fromEntries([...this.quotes].map(([s, q]) => [s, { bid: q.bid, ask: q.ask, time: q.time }])),
      stats: Object.fromEntries(this.stats), watch: [...this.rules.keys()].length ? [...this.rules.keys()] : this.settings.watch,
      autopilotToExchange: this.settings.autopilotToExchange, error: this.error, updatedAt: this.now(),
    };
  }

  private emit() { try { this.listener?.(this.status()); } catch { /* window gone */ } }

  start() {
    if (this.timer) return;
    void this.refresh(true);
    this.timer = setInterval(() => void this.refresh(), POLL_MS);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

const exRow = (o: ExOrder, source?: string): DevOrderRow => ({
  id: String(o.orderId), symbol: o.symbol.replace(/USDT$/, ''), side: o.side === 'BUY' ? 'buy' : 'sell', type: o.type.toLowerCase(), status: o.status.toLowerCase(),
  qty: o.origQty, filledQty: o.executedQty, price: o.price || (o.executedQty ? o.cummulativeQuoteQty / o.executedQty : 0), quoteQty: o.cummulativeQuoteQty, time: o.time, source,
});

const EMPTY: Omit<DevStatus, 'keys' | 'updatedAt'> = {
  unlocked: false, grant: null, venue: 'paper', marketSource: '', limits: DEFAULT_LIMITS, kill: { on: false }, dayPnlUsd: 0, dailyLimitHit: false, encryption: false,
  balances: [], equityUsd: 0, openOrders: [], recent: [], quotes: {}, stats: {}, watch: [], autopilotToExchange: [], error: null,
};


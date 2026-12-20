import { createHmac } from 'node:crypto';

/**
 * BINANCE SPOT REST CLIENT (0.3.22, Developer tab, Electron main process only).
 * - testnet: https://testnet.binance.vision (fake funds; keys from testnet.binance.vision)
 * - live:    https://api.binance.com
 * Signed requests use HMAC-SHA256 over the query string (Binance's documented scheme). The secret never leaves this
 * process and is never logged; errors are reduced to Binance's own message text.
 */
export type BinanceVenue = 'testnet' | 'live';
export const BINANCE_BASE: Record<BinanceVenue, string> = { testnet: 'https://testnet.binance.vision', live: 'https://api.binance.com' };
/** Public prices for paper mode come from the real market. */
export const PUBLIC_BASE = BINANCE_BASE.live;

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
export type Keys = { apiKey: string; secret: string };

export class BinanceError extends Error {
  constructor(message: string, readonly status: number, readonly code?: number) { super(message); this.name = 'BinanceError'; }
}

export type SymbolRules = { symbol: string; base: string; quote: string; stepSize: number; minQty: number; tickSize: number; minNotional: number; status: string };
export type BookTicker = { symbol: string; bid: number; ask: number };
export type Kline = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Balance = { asset: string; free: number; locked: number };
export type ExOrder = {
  orderId: number; clientOrderId: string; symbol: string; side: 'BUY' | 'SELL'; type: string; status: string;
  price: number; origQty: number; executedQty: number; cummulativeQuoteQty: number; time: number;
  fills?: Array<{ price: number; qty: number; commission: number; commissionAsset: string }>;
};
export type Restrictions = { enableWithdrawals: boolean; enableSpotAndMarginTrading: boolean; enableReading: boolean; ipRestrict: boolean };

/** Round down to the exchange's step (LOT_SIZE / PRICE_FILTER), as a decimal string Binance accepts. */
export function floorToStep(x: number, step: number): string {
  if (!(step > 0)) return String(x);
  const decimals = Math.max(0, Math.round(-Math.log10(step)));
  const v = Math.floor(x / step + 1e-9) * step;
  return v.toFixed(decimals);
}

export class BinanceClient {
  private offsetMs = 0;
  private synced = false;
  constructor(readonly venue: BinanceVenue | 'public', private readonly fetchFn: Fetch, private readonly keys: Keys | null = null, private readonly base = venue === 'public' ? PUBLIC_BASE : BINANCE_BASE[venue]) {}

  private async call<T>(method: string, path: string, params: Record<string, string | number | undefined> = {}, signed = false): Promise<T> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
    const headers: Record<string, string> = {};
    if (signed) {
      if (!this.keys) throw new BinanceError('No API key saved for this mode.', 0);
      if (!this.synced) await this.syncTime();
      q.set('recvWindow', '5000');
      q.set('timestamp', String(Date.now() + this.offsetMs));
      q.set('signature', createHmac('sha256', this.keys.secret).update(q.toString()).digest('hex'));
      headers['X-MBX-APIKEY'] = this.keys.apiKey;
    }
    const url = `${this.base}${path}${q.toString() ? `?${q}` : ''}`;
    let r: Awaited<ReturnType<Fetch>>;
    try { r = await this.fetchFn(url, { method, headers }); }
    catch { throw new BinanceError(`Could not reach Binance (${this.venue === 'testnet' ? 'testnet.binance.vision' : 'api.binance.com'}). Check your connection.`, 0); }
    const text = await r.text();
    let j: unknown = null;
    try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!r.ok) {
      const e = (j ?? {}) as { code?: number; msg?: string };
      if (e.code === -1021 && signed) this.synced = false; // clock drift: resync next call
      const msg = e.msg ? String(e.msg).slice(0, 300) : `HTTP ${r.status}`;
      throw new BinanceError(r.status === 451 || r.status === 403 ? `Binance refused this request from your location or network (${r.status}): ${msg}` : msg, r.status, e.code);
    }
    return j as T;
  }

  async syncTime() {
    const t0 = Date.now();
    const j = await this.call<{ serverTime: number }>('GET', '/api/v3/time');
    this.offsetMs = j.serverTime - Math.round((t0 + Date.now()) / 2);
    this.synced = true;
  }

  /** symbols = null: every pair (used on the small testnet, where some pairs do not exist). */
  async exchangeInfo(symbols: string[] | null): Promise<SymbolRules[]> {
    const j = await this.call<{ symbols: Array<{ symbol: string; baseAsset: string; quoteAsset: string; status: string; filters: Array<Record<string, string>> }> }>('GET', '/api/v3/exchangeInfo', symbols ? { symbols: JSON.stringify(symbols) } : {});
    return j.symbols.map((s) => {
      const f = (t: string) => s.filters.find((x) => x.filterType === t) ?? {};
      const lot = f('LOT_SIZE'); const px = f('PRICE_FILTER'); const mn = f('NOTIONAL').minNotional ? f('NOTIONAL') : f('MIN_NOTIONAL');
      return { symbol: s.symbol, base: s.baseAsset, quote: s.quoteAsset, status: s.status, stepSize: Number(lot.stepSize) || 0, minQty: Number(lot.minQty) || 0, tickSize: Number(px.tickSize) || 0, minNotional: Number(mn.minNotional) || 0 };
    });
  }

  async bookTickers(symbols: string[]): Promise<BookTicker[]> {
    const j = await this.call<Array<{ symbol: string; bidPrice: string; askPrice: string }>>('GET', '/api/v3/ticker/bookTicker', { symbols: JSON.stringify(symbols) });
    return j.map((x) => ({ symbol: x.symbol, bid: Number(x.bidPrice), ask: Number(x.askPrice) }));
  }

  async klines(symbol: string, interval: '1m' | '5m' | '15m', limit = 360): Promise<Kline[]> {
    const j = await this.call<Array<[number, string, string, string, string, string]>>('GET', '/api/v3/klines', { symbol, interval, limit });
    return j.map((k) => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
  }

  async balances(): Promise<{ balances: Balance[]; canTrade: boolean; canWithdraw: boolean | null }> {
    const j = await this.call<{ balances: Array<{ asset: string; free: string; locked: string }>; canTrade: boolean; canWithdraw?: boolean }>('GET', '/api/v3/account', { omitZeroBalances: 'true' }, true);
    return { balances: j.balances.map((b) => ({ asset: b.asset, free: +b.free, locked: +b.locked })).filter((b) => b.free + b.locked > 0), canTrade: j.canTrade, canWithdraw: typeof j.canWithdraw === 'boolean' ? j.canWithdraw : null };
  }

  /** Live only (the testnet has no /sapi endpoints): what this API key is allowed to do. */
  async apiRestrictions(): Promise<Restrictions> {
    const j = await this.call<Restrictions>('GET', '/sapi/v1/account/apiRestrictions', {}, true);
    return { enableWithdrawals: !!j.enableWithdrawals, enableSpotAndMarginTrading: !!j.enableSpotAndMarginTrading, enableReading: !!j.enableReading, ipRestrict: !!j.ipRestrict };
  }

  async newOrder(p: { symbol: string; side: 'BUY' | 'SELL'; type: 'MARKET' | 'LIMIT'; quantity?: string; quoteOrderQty?: string; price?: string; clientOrderId: string }): Promise<ExOrder> {
    const j = await this.call<RawOrder>('POST', '/api/v3/order', {
      symbol: p.symbol, side: p.side, type: p.type, quantity: p.quantity, quoteOrderQty: p.quoteOrderQty, price: p.price,
      timeInForce: p.type === 'LIMIT' ? 'GTC' : undefined, newClientOrderId: p.clientOrderId, newOrderRespType: 'FULL',
    }, true);
    return order(j);
  }

  async cancelOrder(symbol: string, orderId: number): Promise<ExOrder> { return order(await this.call<RawOrder>('DELETE', '/api/v3/order', { symbol, orderId }, true)); }
  async cancelAll(symbol: string): Promise<void> { await this.call('DELETE', '/api/v3/openOrders', { symbol }, true); }
  async getOrder(symbol: string, orderId: number): Promise<ExOrder> { return order(await this.call<RawOrder>('GET', '/api/v3/order', { symbol, orderId }, true)); }
  /** symbols = null: every pair (weight 80), used to find the most traded coins. */
  async tickers24h(symbols: string[] | null): Promise<Array<{ symbol: string; quoteVolume: number; changePct: number }>> {
    const j = await this.call<Array<{ symbol: string; quoteVolume: string; priceChangePercent: string }>>('GET', '/api/v3/ticker/24hr', symbols ? { symbols: JSON.stringify(symbols) } : {});
    return j.map((x) => ({ symbol: x.symbol, quoteVolume: +x.quoteVolume, changePct: +x.priceChangePercent }));
  }
  async openOrders(): Promise<ExOrder[]> { return (await this.call<RawOrder[]>('GET', '/api/v3/openOrders', {}, true)).map(order); }
  async allOrders(symbol: string, limit = 50): Promise<ExOrder[]> { return (await this.call<RawOrder[]>('GET', '/api/v3/allOrders', { symbol, limit }, true)).map(order); }
}

type RawOrder = { orderId: number; clientOrderId: string; symbol: string; side: 'BUY' | 'SELL'; type: string; status: string; price: string; origQty: string; executedQty: string; cummulativeQuoteQty: string; transactTime?: number; time?: number; fills?: Array<{ price: string; qty: string; commission: string; commissionAsset: string }> };
const order = (o: RawOrder): ExOrder => ({
  orderId: o.orderId, clientOrderId: o.clientOrderId, symbol: o.symbol, side: o.side, type: o.type, status: o.status,
  price: +o.price, origQty: +o.origQty, executedQty: +o.executedQty, cummulativeQuoteQty: +o.cummulativeQuoteQty, time: o.transactTime ?? o.time ?? Date.now(),
  fills: o.fills?.map((f) => ({ price: +f.price, qty: +f.qty, commission: +f.commission, commissionAsset: f.commissionAsset })),
});

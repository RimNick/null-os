import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEV_GRANT_PUBLIC_KEY, isDeveloper, signGrant, verifyGrant } from '../src/node/devtrade/grant';
import { check, DEFAULT_LIMITS, ledgerPnl, rollLedger, sanitizeLimits, type GuardContext, type OrderIntent } from '../src/node/devtrade/guard';
import { newPaper, paperPlace, paperTick, PAPER_FEE } from '../src/node/devtrade/paper';
import { floorToStep, type Fetch } from '../src/node/devtrade/binance';
import { DevTradeService, LIVE_PHRASE } from '../src/node/devtrade/service';
import { startServer } from '../server/index';

// A throwaway key pair for tests only (the real private key lives only on the official server).
const pair = generateKeyPairSync('ed25519');
const PRIV = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const PUB = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

describe('developer grant (0.3.22)', () => {
  it('verifies only grants signed by the matching private key, unexpired and untampered', () => {
    const now = Date.UTC(2026, 11, 18);
    const g = signGrant(PRIV, 'acc-1', 'Nick', now);
    expect(verifyGrant(g, now + 1000, PUB)?.sub).toBe('acc-1');
    expect(verifyGrant(g, now + 31 * 86_400_000, PUB)).toBeNull(); // expired
    expect(verifyGrant(g, now, DEV_GRANT_PUBLIC_KEY)).toBeNull(); // the program's built-in key rejects a test-signed grant
    const [body, sig] = g.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), sub: 'someone-else' })).toString('base64url');
    expect(verifyGrant(`${forged}.${sig}`, now, PUB)).toBeNull();
    expect(verifyGrant('nonsense', now, PUB)).toBeNull();
    expect(verifyGrant(undefined, now, PUB)).toBeNull();
  });
  it('matches developer accounts by id or email only', () => {
    expect(isDeveloper(['Nick@Example.com'], { id: 'x', email: 'nick@example.com' })).toBe(true);
    expect(isDeveloper(['acc-9'], { id: 'acc-9', email: 'a@b.c' })).toBe(true);
    expect(isDeveloper(['acc-9'], { id: 'acc-1', email: 'acc-9@b.c' })).toBe(false);
    expect(isDeveloper([], { id: 'x', email: 'x@y.z' })).toBe(false);
  });
});

describe('risk guard (0.3.22)', () => {
  const ctx = (o: Partial<GuardContext> = {}): GuardContext => ({ venue: 'live', limits: { ...DEFAULT_LIMITS, maxOrderUsd: 50, maxPositionUsd: 100, dailyLossUsd: 20 }, killSwitch: { on: false }, dayPnlUsd: 0, positionUsd: 0, priceUsd: 100, autopilotToExchange: [], ...o });
  const buy = (usd: number, o: Partial<OrderIntent> = {}): OrderIntent => ({ symbol: 'BTC', side: 'buy', type: 'market', quoteUsd: usd, source: 'manual', ...o });
  const sell = (qty: number, o: Partial<OrderIntent> = {}): OrderIntent => ({ symbol: 'BTC', side: 'sell', type: 'market', quantity: qty, source: 'manual', ...o });
  it('order cap, position cap, daily loss limit (sells still allowed), kill switch (blocks everything)', () => {
    expect(check(buy(50), ctx()).ok).toBe(true);
    expect(check(buy(50.01), ctx())).toMatchObject({ ok: false, code: 'order-cap' });
    expect(check(buy(30), ctx({ positionUsd: 80 }))).toMatchObject({ ok: false, code: 'position-cap' });
    expect(check(buy(10), ctx({ dayPnlUsd: -20 }))).toMatchObject({ ok: false, code: 'daily' });
    expect(check(sell(5), ctx({ dayPnlUsd: -50, positionUsd: 500 })).ok).toBe(true); // closing is always possible
    expect(check(sell(5), ctx({ killSwitch: { on: true } }))).toMatchObject({ ok: false, code: 'kill' });
    expect(check(buy(0), ctx())).toMatchObject({ ok: false, code: 'invalid' });
    expect(check(buy(10), ctx({ priceUsd: 0 }))).toMatchObject({ ok: false });
  });
  it('Autopilot is paper-only until switched on for that model', () => {
    expect(check(buy(10, { source: 'autopilot', model: 'balanced' }), ctx())).toMatchObject({ ok: false, code: 'autopilot' });
    expect(check(buy(10, { source: 'autopilot', model: 'balanced' }), ctx({ autopilotToExchange: ['aggressive'] }))).toMatchObject({ ok: false, code: 'autopilot' });
    expect(check(buy(10, { source: 'autopilot', model: 'balanced' }), ctx({ autopilotToExchange: ['balanced'] })).ok).toBe(true);
    expect(check(buy(10, { source: 'autopilot', model: 'balanced' }), ctx({ venue: 'paper' })).ok).toBe(true);
  });
  it('limits are clamped and today\'s ledger includes fees and open coins', () => {
    expect(sanitizeLimits({ maxOrderUsd: -5, dailyLossUsd: Number.NaN })).toMatchObject({ maxOrderUsd: 5, dailyLossUsd: DEFAULT_LIMITS.dailyLossUsd });
    const t = Date.UTC(2026, 11, 18, 12);
    const l = rollLedger(null, t);
    l.fills.push({ symbol: 'BTC', side: 'buy', qty: 1, quoteQty: 100, feeUsd: 0.1, time: t });
    expect(ledgerPnl(l, () => 90)).toBeCloseTo(-10.1);
    l.fills.push({ symbol: 'BTC', side: 'sell', qty: 1, quoteQty: 95, feeUsd: 0.095, time: t });
    expect(ledgerPnl(l, () => 0)).toBeCloseTo(-5.195);
    expect(rollLedger(l, t + 86_400_000).fills).toHaveLength(0);
  });
});

describe('paper book and exchange rounding (0.3.22)', () => {
  it('fills at bid/ask with the 0.1% fee and fills limit orders when crossed', () => {
    const s = newPaper(0);
    const f = paperPlace(s, { clientId: 'a', symbol: 'ETH', side: 'buy', type: 'market', quoteUsd: 100 }, { bid: 99, ask: 100 });
    expect('order' in f).toBe(true);
    expect(s.usdt).toBeCloseTo(900, 6);
    expect(s.coins.ETH).toBeCloseTo(100 / 100 / (1 + PAPER_FEE), 9);
    expect(() => paperPlace(s, { clientId: 'a', symbol: 'ETH', side: 'buy', type: 'market', quoteUsd: 1 }, { bid: 99, ask: 100 })).toThrow(/already/);
    const lim = paperPlace(s, { clientId: 'b', symbol: 'ETH', side: 'sell', type: 'limit', qty: s.coins.ETH, price: 110 }, { bid: 99, ask: 100 });
    expect('status' in lim && lim.status).toBe('open');
    expect(paperTick(s, () => ({ bid: 105, ask: 106 }))).toHaveLength(0);
    expect(paperTick(s, () => ({ bid: 111, ask: 112 }))).toHaveLength(1);
    expect(s.coins.ETH).toBeUndefined();
  });
  it('rounds quantities and prices down to the exchange step', () => {
    expect(floorToStep(0.123456789, 0.0001)).toBe('0.1234');
    expect(floorToStep(12.999, 1)).toBe('12');
    expect(floorToStep(64123.456, 0.01)).toBe('64123.45');
  });
});

/** A stand-in for the Binance REST API: checks every signature like Binance does and never touches the real exchange. */
function fakeBinance(opts: { withdrawals?: boolean } = {}) {
  const KEY = 'TESTKEYabcdefghijklmnop1234';
  const SECRET = 'TESTSECRETabcdefghijklmnop5678';
  const calls: Array<{ method: string; path: string; params: URLSearchParams; apiKey?: string }> = [];
  const orders: Array<Record<string, unknown>> = [];
  let id = 1;
  const px: Record<string, [number, number]> = { BTCUSDT: [64000, 64001], ETHUSDT: [3200, 3200.5] };
  const fetchFn: Fetch = async (url, init) => {
    const u = new URL(url);
    const params = u.searchParams;
    const apiKey = init?.headers?.['X-MBX-APIKEY'];
    calls.push({ method: init?.method ?? 'GET', path: u.pathname, params, apiKey });
    const ok = (j: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(j) });
    const err = (status: number, code: number, msg: string) => ({ ok: false, status, text: async () => JSON.stringify({ code, msg }) });
    if (params.has('signature')) {
      const sig = params.get('signature')!;
      const unsigned = u.search.slice(1).replace(/&signature=[0-9a-f]+$/, '');
      if (apiKey !== KEY || createHmac('sha256', SECRET).update(unsigned).digest('hex') !== sig) return err(401, -1022, 'Signature for this request is not valid.');
    }
    switch (u.pathname) {
      case '/api/v3/time': return ok({ serverTime: Date.now() });
      case '/api/v3/exchangeInfo': return ok({ symbols: ['BTC', 'ETH'].map((b) => ({ symbol: `${b}USDT`, baseAsset: b, quoteAsset: 'USDT', status: 'TRADING', filters: [{ filterType: 'LOT_SIZE', stepSize: '0.00001', minQty: '0.00001' }, { filterType: 'PRICE_FILTER', tickSize: '0.01' }, { filterType: 'NOTIONAL', minNotional: '5' }] })) });
      case '/api/v3/ticker/bookTicker': return ok(Object.entries(px).map(([symbol, [b, a]]) => ({ symbol, bidPrice: String(b), askPrice: String(a) })));
      case '/api/v3/ticker/24hr':
        if (!params.has('symbols')) return ok([['BTCUSDT', 9e9], ['FDUSDUSDT', 8e9], ['ETHUSDT', 5e9], ['USDCUSDT', 4e9], ['PEPEUSDT', 2e9], ['BTCUPUSDT', 1e9], ['ETHBTC', 3e9], ['DEADUSDT', 0], ['SUIUSDT', 1.5e9]].map(([symbol, v]) => ({ symbol, quoteVolume: String(v), priceChangePercent: '1' })));
        return ok(Object.keys(px).map((symbol) => ({ symbol, quoteVolume: '1000000000', priceChangePercent: '1.5' })));
      case '/api/v3/klines': return ok(Array.from({ length: 5 }, (_, i) => [Date.now() - (5 - i) * 60_000, '1', '2', '0.5', '1.5', '10']));
      case '/api/v3/account': return ok({ canTrade: true, balances: [{ asset: 'USDT', free: '10000', locked: '0' }, { asset: 'BTC', free: '0.5', locked: '0' }] });
      case '/sapi/v1/account/apiRestrictions': return ok({ enableWithdrawals: !!opts.withdrawals, enableSpotAndMarginTrading: true, enableReading: true, ipRestrict: false });
      case '/api/v3/openOrders':
        if (init?.method === 'DELETE') { for (const o of orders) if (o.symbol === params.get('symbol')) o.status = 'CANCELED'; return ok([]); }
        return ok(orders.filter((o) => o.status === 'NEW'));
      case '/api/v3/order': {
        if (init?.method === 'POST') {
          const sym = params.get('symbol')!; const [bid, ask] = px[sym];
          const market = params.get('type') === 'MARKET';
          const qty = params.get('quoteOrderQty') ? Number(params.get('quoteOrderQty')) / ask : Number(params.get('quantity'));
          const p = params.get('side') === 'BUY' ? ask : bid;
          const o = { orderId: id++, clientOrderId: params.get('newClientOrderId'), symbol: sym, side: params.get('side'), type: params.get('type'), status: market ? 'FILLED' : 'NEW', price: params.get('price') ?? '0', origQty: String(qty), executedQty: market ? String(qty) : '0', cummulativeQuoteQty: market ? String(qty * p) : '0', transactTime: Date.now(), fills: market ? [{ price: String(p), qty: String(qty), commission: String(qty * p * 0.001), commissionAsset: 'USDT' }] : [] };
          orders.push(o);
          return ok(o);
        }
        const o = orders.find((x) => String(x.orderId) === params.get('orderId'));
        if (!o) return err(400, -2013, 'Order does not exist.');
        if (init?.method === 'DELETE') o.status = 'CANCELED';
        return ok(o);
      }
    }
    return err(404, -1, 'not found');
  };
  return { fetchFn, calls, orders, KEY, SECRET };
}

// Stand-in for Electron safeStorage: reversible, but the stored bytes are not the plain text.
const vault = { available: () => true, encrypt: (s: string) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)), decrypt: (b: Buffer) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString() };

describe('developer trading service against a stand-in Binance (0.3.22)', () => {
  const dirOf = () => mkdtempSync(join(tmpdir(), 'null-dev-'));
  const grant = () => signGrant(PRIV, 'acc-nick', 'Nick');
  const make = (dir: string, fb = fakeBinance()) => ({ svc: new DevTradeService(dir, fb.fetchFn, vault, Date.now, PUB), fb });

  it('refuses everything until a valid grant is stored, and the status of a locked service is empty', async () => {
    const { svc } = make(dirOf());
    expect(svc.status().unlocked).toBe(false);
    expect(() => svc.preview({ symbol: 'BTC', side: 'buy', quoteUsd: 10 })).toThrow(/not unlocked/);
    await expect(svc.saveKeys('testnet', 'a'.repeat(20), 'b'.repeat(20))).rejects.toThrow(/not unlocked/);
    expect(svc.unlock(signGrant(generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), 'x', 'Imposter'))).toBe(false);
    expect(svc.unlock(grant())).toBe(true);
    expect(svc.status().unlocked).toBe(true);
  });

  it('0.3.25: finds the most traded coins (no stablecoins, leveraged tokens or other quotes) and watches up to 150', async () => {
    const { svc } = make(dirOf());
    svc.unlock(grant());
    expect(await svc.topCoins(3)).toEqual(['BTC', 'ETH', 'PEPE']);
    expect(await svc.topCoins(50)).toEqual(['BTC', 'ETH', 'PEPE', 'SUI']);
    svc.setWatch(Array.from({ length: 200 }, (_, i) => `C${i}`));
    expect(svc.status().watch).toHaveLength(150);
  });

  it('paper mode by default: trades at live prices, enforces caps, confirm-each-order needs a preview token', async () => {
    const { svc, fb } = make(dirOf());
    svc.unlock(grant());
    await svc.refresh(true);
    const s0 = svc.status();
    expect(s0.venue).toBe('paper');
    expect(s0.limits.confirmEachOrder).toBe(true);
    expect(s0.quotes.BTC.ask).toBe(64001);
    expect(await svc.place({ order: { symbol: 'BTC', side: 'buy', type: 'market', quoteUsd: 10 } })).toMatchObject({ ok: false });
    const pv = svc.preview({ symbol: 'BTC', side: 'buy', type: 'market', quoteUsd: 10 });
    expect(pv.ok).toBe(true);
    const r = await svc.place({ token: (pv as { token: string }).token });
    expect(r.ok).toBe(true);
    expect(svc.status().balances.find((b) => b.asset === 'BTC')!.free).toBeGreaterThan(0);
    expect(svc.preview({ symbol: 'BTC', side: 'buy', type: 'market', quoteUsd: 1000 })).toMatchObject({ ok: false });
    // Paper never signs anything.
    expect(fb.calls.some((c) => c.params.has('signature'))).toBe(false);
  });

  it('keys: checked with Binance, stored encrypted, never returned; testnet orders are signed', async () => {
    const dir = dirOf();
    const { svc, fb } = make(dir);
    svc.unlock(grant());
    expect((await svc.saveKeys('testnet', 'WRONGKEYabcdefghijklmnop', fb.SECRET)).ok).toBe(false);
    expect((await svc.saveKeys('testnet', fb.KEY, fb.SECRET)).ok).toBe(true);
    for (const f of readdirSync(dir)) {
      const text = readFileSync(join(dir, f), 'utf8');
      expect(text).not.toContain(fb.SECRET);
      if (f !== 'keys.json') expect(text).not.toContain(fb.KEY);
    }
    expect(JSON.stringify(svc.status())).not.toContain(fb.SECRET);
    expect((await svc.setVenue('testnet')).ok).toBe(true);
    await svc.refresh(true);
    svc.setLimits({ confirmEachOrder: false, maxOrderUsd: 50 });
    const r = await svc.place({ order: { symbol: 'ETH', side: 'buy', type: 'market', quoteUsd: 20, clientId: 'abc123' } });
    expect(r).toMatchObject({ ok: true });
    const posted = fb.calls.find((c) => c.method === 'POST' && c.path === '/api/v3/order')!;
    expect(posted.apiKey).toBe(fb.KEY);
    expect(posted.params.get('quoteOrderQty')).toBe('20.00');
    expect(posted.params.get('newClientOrderId')).toBe('abc123');
    expect(svc.status().dayPnlUsd).toBeLessThan(0); // spread + fee
    // Autopilot orders are refused until switched on for that model.
    expect(await svc.place({ order: { symbol: 'ETH', side: 'buy', type: 'market', quoteUsd: 5, source: 'autopilot', model: 'balanced' } })).toMatchObject({ ok: false });
    expect(svc.setAutopilotToExchange('balanced', true).ok).toBe(true);
    expect(await svc.place({ order: { symbol: 'ETH', side: 'buy', type: 'market', quoteUsd: 6, source: 'autopilot', model: 'balanced' } })).toMatchObject({ ok: true });
  });

  it('kill switch cancels open orders, blocks all orders and turns models back to paper-only', async () => {
    const { svc, fb } = make(dirOf());
    svc.unlock(grant());
    await svc.saveKeys('testnet', fb.KEY, fb.SECRET);
    await svc.setVenue('testnet');
    await svc.refresh(true);
    svc.setLimits({ confirmEachOrder: false });
    expect(await svc.place({ order: { symbol: 'BTC', side: 'buy', type: 'limit', quantity: 0.0002, price: 60000 } })).toMatchObject({ ok: false }); // already holds 0.5 BTC: over the position cap
    expect(await svc.place({ order: { symbol: 'ETH', side: 'buy', type: 'limit', quantity: 0.005, price: 3000 } })).toMatchObject({ ok: true });
    svc.setAutopilotToExchange('balanced', true);
    await svc.setKill(true);
    expect(fb.calls.some((c) => c.method === 'DELETE' && c.path === '/api/v3/openOrders')).toBe(true);
    expect(fb.orders.every((o) => o.status !== 'NEW')).toBe(true);
    expect(svc.status().autopilotToExchange).toEqual([]);
    expect(await svc.place({ order: { symbol: 'BTC', side: 'sell', type: 'market', quantity: 0.0001 } })).toMatchObject({ ok: false });
    await svc.setKill(false);
    expect(await svc.place({ order: { symbol: 'BTC', side: 'sell', type: 'market', quantity: 0.0001 } })).toMatchObject({ ok: true });
  });

  it('live: refuses keys that can withdraw, needs the typed phrase, and never survives a restart', async () => {
    const bad = make(dirOf(), fakeBinance({ withdrawals: true }));
    bad.svc.unlock(grant());
    const r = await bad.svc.saveKeys('live', bad.fb.KEY, bad.fb.SECRET);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/withdraw/);

    const dir = dirOf();
    const { svc, fb } = make(dir);
    svc.unlock(grant());
    expect((await svc.setVenue('live', LIVE_PHRASE)).ok).toBe(false); // no key yet
    expect((await svc.saveKeys('live', fb.KEY, fb.SECRET)).ok).toBe(true);
    expect((await svc.setVenue('live', 'yes')).ok).toBe(false);
    expect((await svc.setVenue('live', LIVE_PHRASE)).ok).toBe(true);
    expect(svc.status().venue).toBe('live');
    expect(fb.calls.filter((c) => c.path === '/sapi/v1/account/apiRestrictions').length).toBeGreaterThanOrEqual(2); // on save and on arming
    svc.stop();
    const again = new DevTradeService(dir, fb.fetchFn, vault, Date.now, PUB);
    expect(again.status().venue).toBe('paper');
    expect(again.status().unlocked).toBe(true); // the stored grant still works offline until it expires
  });
});

describe('server issues developer grants only to listed accounts (0.3.22)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-devsrv-')), ACCOUNTS: 'optional', DEVELOPER_ACCOUNTS: 'dev@example.com', DEV_GRANT_KEY: PRIV }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  const req = async (path: string, body?: unknown, token?: string) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };
  it('signs a grant for the developer and answers "not found" to everyone else', async () => {
    const dev = await req('/api/auth/signup', { email: 'dev@example.com', callsign: 'TheDev', password: 'correct-horse' });
    const other = await req('/api/auth/signup', { email: 'player@example.com', callsign: 'Player1', password: 'correct-horse' });
    expect((await req('/api/auth/developer')).status).toBe(401);
    expect((await req('/api/auth/developer', undefined, other.json.token)).status).toBe(404);
    const g = await req('/api/auth/developer', undefined, dev.json.token);
    expect(g.status).toBe(200);
    expect(verifyGrant(g.json.grant, Date.now(), PUB)?.callsign).toBe('TheDev');
  });
});

describe('Autopilot on the live market, paper-only (0.3.22)', async () => {
  const { LiveMarket, LivePilot } = await import('../src/client/dev/LiveMarket');
  it('seeds from 1-minute candles, adds live ticks, and runs every model on its own paper account', () => {
    const syms = ['BTC', 'ETH', 'SOL', 'DOGE'];
    const t0 = Date.UTC(2026, 11, 18, 6);
    const kl = Object.fromEntries(syms.map((s, j) => [s, Array.from({ length: 360 }, (_, i) => { const p = 100 * (j + 1) * (1 + 0.01 * Math.sin(i / 20)); return { time: t0 + i * 60_000, open: p, high: p * 1.002, low: p * 0.998, close: p * 1.001, volume: 50 }; })]));
    const m = new LiveMarket(syms);
    m.seed(kl);
    expect(m.historyTicks).toBe(360 * 12);
    expect(m.recentPrices('ETH', 5)).toHaveLength(5);
    const pilots = (['conservative', 'balanced', 'aggressive', 'speculative'] as const).map((k) => new LivePilot(k, k, m));
    let t = m.now;
    for (let i = 0; i < 400; i++) {
      t += 5000;
      const jump = i > 200 && i < 215 ? 1 + (i - 200) * 0.004 : 1; // a market-wide surge
      const quotes = Object.fromEntries(syms.map((s, j) => { const p = 100 * (j + 1) * jump * (1 + 0.001 * Math.sin(i)); return [s, { bid: p * 0.9999, ask: p * 1.0001 }]; }));
      expect(m.push(quotes, Object.fromEntries(syms.map((s) => [s, { volume24h: 5e8 }])), t)).toBe(true);
      for (const p of pilots) p.step();
    }
    expect(m.push({}, {}, t + 100)).toBe(false); // too soon for a new tick
    for (const p of pilots) { expect(p.account.checkInvariants()).toEqual([]); expect(p.thoughts.length).toBeGreaterThan(0); }
    // 0.3.24: on the live market every model switches to its slower live settings, and can hand back what it learned.
    for (const p of pilots) { expect(p.thoughts.some((t) => /live Binance market/.test(t.text))).toBe(true); expect(p.learned()?.v).toBe(1); }
    const tiered = new LiveMarket(['A', 'B', 'C', 'D', 'E', 'F'], { A: 6, B: 5, C: 4, D: 3, E: 2, F: 1 });
    expect(tiered.assets.map((x) => x.tier)).toEqual([1, 1, 1, 1, 1, 2]);
    const restarted = new LivePilot('balanced', { model: 'balanced', memory: pilots[1].learned()! }, m);
    expect(restarted.learned()?.matches).toBe((pilots[1].learned()?.matches ?? 0) + 1);
    expect(m.candles('BTC', 60).length).toBeGreaterThan(300);
    expect(m.stats('BTC').price).toBeGreaterThan(0);
  });
});

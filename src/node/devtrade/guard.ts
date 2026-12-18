/**
 * RISK GUARD (0.3.22, Developer tab). Pure and deterministic, so it is unit-tested. It runs in the Electron main process:
 * the renderer cannot skip it. Every order, by hand or from an Autopilot model, goes through check() first.
 *
 * - Position size cap: a buy may not take your holding of one coin on the account above maxPositionUsd.
 * - Order cap: one buy may not spend more than maxOrderUsd.
 * - Hard daily loss limit: once today's (UTC) result of trades placed here, after fees, reaches -dailyLossUsd, buys are
 *   refused until the next UTC day. Sells stay allowed so a position can always be closed.
 * - Kill switch: refuses every order until switched off by hand (the service also cancels open orders when it trips).
 * - Autopilot models may only send orders to the exchange when switched on for that model (paper-only otherwise).
 */
export type Venue = 'paper' | 'testnet' | 'live';
export type Limits = { maxOrderUsd: number; maxPositionUsd: number; dailyLossUsd: number; confirmEachOrder: boolean };
/** Proposed starting values (AGENTS.md rule 9): small on purpose. */
export const DEFAULT_LIMITS: Limits = { maxOrderUsd: 25, maxPositionUsd: 100, dailyLossUsd: 20, confirmEachOrder: true };
export const LIMIT_BOUNDS = { maxOrderUsd: [5, 100_000], maxPositionUsd: [5, 1_000_000], dailyLossUsd: [1, 100_000] } as const;

export type OrderIntent = {
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit';
  /** Buys: USDT to spend. */
  quoteUsd?: number;
  /** Sells (and limit buys): coin quantity. */
  quantity?: number;
  /** Limit price. */
  price?: number;
  source: 'manual' | 'autopilot';
  model?: string;
  /** Idempotency key from the UI (one per order intent). */
  clientId?: string;
};

export type GuardContext = {
  venue: Venue;
  limits: Limits;
  killSwitch: { on: boolean; reason?: string };
  /** Today's (UTC) net result of trades placed through this tab, after fees, marked at the current bid. */
  dayPnlUsd: number;
  /** Current value of your whole holding of this coin on the account (venue), at the bid. */
  positionUsd: number;
  /** Reference price for this order (ask for buys, bid for sells). */
  priceUsd: number;
  /** Models switched on to send orders to the exchange (venue testnet or live). */
  autopilotToExchange: string[];
};

export type GuardResult = { ok: true; notionalUsd: number } | { ok: false; reason: string; code: 'invalid' | 'kill' | 'daily' | 'order-cap' | 'position-cap' | 'autopilot' };

export function sanitizeLimits(raw: Partial<Limits> | undefined, base: Limits = DEFAULT_LIMITS): Limits {
  const n = (v: unknown, d: number, [lo, hi]: readonly [number, number]) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x * 100) / 100)) : d; };
  return {
    maxOrderUsd: n(raw?.maxOrderUsd, base.maxOrderUsd, LIMIT_BOUNDS.maxOrderUsd),
    maxPositionUsd: n(raw?.maxPositionUsd, base.maxPositionUsd, LIMIT_BOUNDS.maxPositionUsd),
    dailyLossUsd: n(raw?.dailyLossUsd, base.dailyLossUsd, LIMIT_BOUNDS.dailyLossUsd),
    confirmEachOrder: typeof raw?.confirmEachOrder === 'boolean' ? raw.confirmEachOrder : base.confirmEachOrder,
  };
}

export const dailyLimitHit = (ctx: Pick<GuardContext, 'dayPnlUsd' | 'limits'>) => ctx.dayPnlUsd <= -ctx.limits.dailyLossUsd;

export function check(o: OrderIntent, ctx: GuardContext): GuardResult {
  const bad = (reason: string): GuardResult => ({ ok: false, reason, code: 'invalid' });
  if (!/^[A-Z0-9]{2,15}$/.test(o.symbol)) return bad('Unknown coin.');
  if (o.side !== 'buy' && o.side !== 'sell') return bad('Choose Buy or Sell.');
  if (o.type !== 'market' && o.type !== 'limit') return bad('Only market and limit orders are supported here.');
  if (!(ctx.priceUsd > 0)) return bad('No price for this coin yet.');
  if (o.type === 'limit' && !(Number(o.price) > 0)) return bad('Enter a limit price.');
  const px = o.type === 'limit' ? Number(o.price) : ctx.priceUsd;
  let notional: number;
  if (o.side === 'buy') notional = o.quoteUsd !== undefined ? Number(o.quoteUsd) : Number(o.quantity) * px;
  else notional = Number(o.quantity) * px;
  if (!Number.isFinite(notional) || notional <= 0) return bad('Enter an amount above zero.');

  if (ctx.killSwitch.on) return { ok: false, code: 'kill', reason: `Kill switch is on${ctx.killSwitch.reason ? ` (${ctx.killSwitch.reason})` : ''}. Switch it off to trade again.` };
  if (o.source === 'autopilot' && ctx.venue !== 'paper' && !(o.model && ctx.autopilotToExchange.includes(o.model)))
    return { ok: false, code: 'autopilot', reason: 'This model is paper-only. Switch on "Send its trades to Binance" for it first.' };
  if (o.side === 'buy') {
    if (dailyLimitHit(ctx)) return { ok: false, code: 'daily', reason: `Daily loss limit reached (${usd(ctx.dayPnlUsd)} today, limit −${usd(ctx.limits.dailyLossUsd)}). Buying is off until 00:00 UTC; selling still works.` };
    if (notional > ctx.limits.maxOrderUsd + 1e-9) return { ok: false, code: 'order-cap', reason: `One order may spend at most ${usd(ctx.limits.maxOrderUsd)} (your order cap). This one is ${usd(notional)}.` };
    if (ctx.positionUsd + notional > ctx.limits.maxPositionUsd + 1e-9) return { ok: false, code: 'position-cap', reason: `That would take your ${o.symbol} to ${usd(ctx.positionUsd + notional)}, above your position cap of ${usd(ctx.limits.maxPositionUsd)} (coins you already held count too).` };
  }
  return { ok: true, notionalUsd: notional };
}

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

/**
 * Today's result ledger: fills placed through this tab, per UTC day. pnl = cash flow + what is still held, at the bid.
 * Fees count in USDT (fees paid in the coin or in BNB are converted at the current price).
 */
export type LedgerFill = { symbol: string; side: 'buy' | 'sell'; qty: number; quoteQty: number; feeUsd: number; time: number };
export type DayLedger = { day: string; fills: LedgerFill[] };
export const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);

export function rollLedger(l: DayLedger | null, now: number): DayLedger {
  const day = utcDay(now);
  return l && l.day === day ? l : { day, fills: [] };
}

export function ledgerNet(l: DayLedger) {
  const by = new Map<string, { qty: number; cash: number }>();
  for (const f of l.fills) {
    const x = by.get(f.symbol) ?? { qty: 0, cash: 0 };
    if (f.side === 'buy') { x.qty += f.qty; x.cash -= f.quoteQty; } else { x.qty -= f.qty; x.cash += f.quoteQty; }
    x.cash -= f.feeUsd;
    by.set(f.symbol, x);
  }
  return by;
}

export function ledgerPnl(l: DayLedger, bid: (symbol: string) => number): number {
  let total = 0;
  for (const [s, x] of ledgerNet(l)) total += x.cash + x.qty * (bid(s) || 0);
  return total;
}

import { SPOT_RULES, type ExecutionConfig, type TradeRules } from '../config';
import type { Quote } from '../market/types';
import { simulateTakerFill } from './execution';
import type {
  CompletedTrade, Estimate, Fill, FillReason, Order, OrderRequest, Position, Side, SubmitResult,
} from './types';

/** Minimal read-only market view the account needs. Implemented by SimulatedMarketSession and future providers. */
export interface MarketView {
  readonly tickIndex: number;
  readonly now: number;
  quote(symbol: string): Quote;
  hasAsset(symbol: string): boolean;
}

type Cycle = {
  openedTick: number;
  openedTime: number;
  entryCost: number;
  entryQty: number;
  /** Coins times price of every opening fill, without fees. */
  entryNotional?: number;
  exitProceeds: number;
  exitQty: number;
  exitNotional: number;
  fees: number;
  maxQty: number;
  maxCost: number;
  equityAtOpen: number;
  maxAdverse: number;
  maxFavourable: number;
  usedProtective: boolean;
};

const QTY_EPS = 1e-12;
export const isProtective = (t: string) => t === 'stop_loss' || t === 'take_profit' || t === 'trailing_stop';

/** Serializable PaperAccount state (see exportState/importState). */
export type AccountState = {
  /** 0.3.40: bounties received (absent = none). */
  bonus?: number;
  cash: number; reserved: number; realizedPnl: number; feesPaid: number; slippagePaid: number;
  positions: Position[]; orders: Order[]; fills: Fill[]; trades: CompletedTrade[];
  cycles: Array<[string, Record<string, number | boolean>]>;
  seq: [number, number, number];
};

/**
 * Paper-trading account. Plain buying and selling always; shorts and boosted trades when the match's TradeRules allow.
 *
 * One position per coin, in one direction. A short or boosted trade can never lose more than its stake: when its value
 * reaches zero it is wiped out (`wipe`), and a price gap past that point costs the player nothing extra.
 *
 * Accounting identity maintained at all times (checked by checkInvariants):
 *   cash + reserved + sum(position.costBasis) == startingCapital + realizedPnl + bonus
 * where costBasis is what the player put in (stake plus opening fees) and realizedPnl is net of closing fees.
 */
export class PaperAccount {
  readonly id: string;
  readonly startingCapital: number;
  readonly rules: TradeRules;
  private cfg: ExecutionConfig;
  private market: MarketView;

  cash: number;
  reserved = 0;
  realizedPnl = 0;
  /** 0.3.40: bounties paid into this account. Paper money from the game, not from trading. */
  bonus = 0;
  feesPaid = 0;
  slippagePaid = 0;
  readonly positions = new Map<string, Position>();
  readonly orders: Order[] = [];
  readonly fills: Fill[] = [];
  readonly trades: CompletedTrade[] = [];
  private cycles = new Map<string, Cycle>();
  private seenClientIds = new Set<string>();
  private orderSeq = 0;
  private fillSeq = 0;
  private tradeSeq = 0;
  /** Listeners notified when a round-trip trade completes (used for trade feedback). */
  onTradeCompleted?: (t: CompletedTrade) => void;
  onFill?: (f: Fill) => void;

  constructor(id: string, startingCapital: number, market: MarketView, cfg: ExecutionConfig, rules: TradeRules = SPOT_RULES) {
    this.id = id;
    this.startingCapital = startingCapital;
    this.cash = startingCapital;
    this.market = market;
    this.cfg = cfg;
    this.rules = rules;
  }

  // ---------------------------------------------------------------- queries
  position(symbol: string): Position | undefined {
    const p = this.positions.get(symbol);
    return p && p.quantity > QTY_EPS ? p : undefined;
  }

  openPositions(): Position[] {
    return [...this.positions.values()].filter((p) => p.quantity > QTY_EPS);
  }

  openOrders(): Order[] {
    return this.orders.filter((o) => o.status === 'open');
  }

  /** The side that closes this position. */
  closeSide(p: Position): Side { return p.short ? 'buy' : 'sell'; }
  /** The price this position would close at right now: the bid, or the ask for a short. */
  closePrice(p: Position): number { const q = this.market.quote(p.symbol); return p.short ? q.ask : q.bid; }
  /** What a position is worth now, before the closing fee and impact. Never below zero. */
  valueOf(p: Position): number {
    const v = p.quantity * this.closePrice(p);
    return p.base === undefined ? v : Math.max(0, p.short ? p.base - v : v + p.base);
  }
  pnlOf(p: Position): number { return this.valueOf(p) - p.costBasis; }
  /** Closing price at which the position gives back exactly what was put in. */
  breakEvenPrice(p: Position): number { return p.short ? ((p.base ?? 0) - p.costBasis) / p.quantity : (p.costBasis - (p.base ?? 0)) / p.quantity; }
  /** Closing price at which the whole stake is gone, or null for a plain buy (which can only fall to zero). */
  wipePrice(p: Position): number | null { return p.base === undefined ? null : Math.abs(p.base) / p.quantity; }
  /** Stake that may still go into new boosted trades. */
  boostRoom(): number {
    const used = this.openPositions().reduce((a, p) => a + (p.boost ? p.costBasis : 0), 0);
    return Math.max(0, this.equity() * this.rules.boostShare - used);
  }

  positionValue(): number {
    let v = 0;
    for (const p of this.openPositions()) v += this.valueOf(p);
    return v;
  }

  /** Mark-to-bid equity: what positions are worth at the touch, before liquidation impact. */
  equity(): number {
    return this.cash + this.reserved + this.positionValue();
  }

  unrealizedPnl(): number {
    let u = 0;
    for (const p of this.openPositions()) u += this.pnlOf(p);
    return u;
  }

  /** Quantity of an asset that could be bought with available cash right now (after fees and impact). */
  maxBuyQuantity(symbol: string): number {
    const q = this.market.quote(symbol);
    let lo = 0;
    let hi = this.cash / q.ask;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      const f = simulateTakerFill(q, 'buy', mid, this.cfg);
      const cost = f.quantity * f.price * (1 + this.cfg.takerFeeRate);
      if (cost <= this.cash && !f.partial) lo = mid;
      else hi = mid;
    }
    return lo * 0.9999;
  }

  estimate(symbol: string, side: Side, quantity: number, limitPrice?: number): Estimate {
    const q = this.market.quote(symbol);
    const f = simulateTakerFill(q, side, quantity, this.cfg, { worstPrice: limitPrice });
    const notional = f.quantity * f.price;
    const fee = notional * this.cfg.takerFeeRate;
    return {
      fillableQty: f.quantity,
      avgPrice: f.price,
      notional,
      fee,
      total: side === 'buy' ? notional + fee : notional - fee,
      slippageBps: q.mid > 0 ? (Math.abs(f.price - q.mid) / q.mid) * 1e4 : 0,
      partial: f.partial,
    };
  }

  /** Preview of closing part or all of a position: `total` is the cash that comes back. */
  estimateClose(p: Position, quantity = p.quantity): Estimate {
    const e = this.estimate(p.symbol, this.closeSide(p), quantity);
    if (p.base === undefined) return e;
    const base = (p.base / p.quantity) * e.fillableQty;
    const gross = Math.max(0, p.short ? base - e.notional : e.notional + base), fee = Math.min(e.fee, gross);
    return { ...e, fee, total: gross - fee };
  }

  /** Preview of opening a short and/or boosted trade with this stake (fee included) at the current quote. */
  estimateOpen(symbol: string, short: boolean, boost: number, spend: number): Estimate & { stake: number; wipePrice: number } {
    const q = this.market.quote(symbol);
    const stake = spend / (1 + boost * this.cfg.takerFeeRate);
    const size = stake * boost, touch = short ? q.bid : q.ask;
    // Impact depends on the size, so settle the average price in a few rounds. A hair is kept back for rounding.
    let f = simulateTakerFill(q, short ? 'sell' : 'buy', size / touch, this.cfg);
    for (let i = 0; i < 4; i++) f = simulateTakerFill(q, short ? 'sell' : 'buy', size / f.price, this.cfg);
    const quantity = f.quantity * 0.9999, notional = quantity * f.price, fee = notional * this.cfg.takerFeeRate;
    const put = notional / boost;
    return {
      fillableQty: quantity, avgPrice: f.price, notional, fee, total: put + fee, stake: put,
      slippageBps: q.mid > 0 ? (Math.abs(f.price - q.mid) / q.mid) * 1e4 : 0, partial: f.partial,
      wipePrice: short ? f.price * (1 + 1 / boost) : f.price * (1 - 1 / boost),
    };
  }

  // ---------------------------------------------------------------- commands
  submit(req: OrderRequest): SubmitResult {
    const err = this.validate(req);
    if (err) return { ok: false, error: err };
    this.seenClientIds.add(req.clientOrderId);
    const tick = this.market.tickIndex;
    const order: Order = {
      ...req,
      id: `${this.id}-o${++this.orderSeq}`,
      status: 'open',
      filledQty: 0,
      avgFillPrice: 0,
      reserved: 0,
      triggered: false,
      createdTick: tick,
      updatedTick: tick,
    };
    const fills: Fill[] = [];
    const quote = this.market.quote(req.symbol);

    if (req.type === 'market') {
      if (this.closes(req)) {
        const held = this.position(req.symbol)?.quantity ?? 0;
        const f = simulateTakerFill(quote, req.side, Math.min(req.quantity, held), this.cfg);
        fills.push(this.applyFill(order, req.side, f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        if (f.partial) order.reason = 'Partially filled: remainder cancelled due to insufficient modelled liquidity.';
      } else if (req.short || req.boost) {
        const boost = req.boost ?? 1;
        const f = simulateTakerFill(quote, req.side, req.quantity, this.cfg);
        const cost = f.quantity * f.price * (1 / boost + this.cfg.takerFeeRate);
        if (cost > this.cash + 1e-9) return this.reject(order, 'Not enough cash for this trade including fees.');
        if (req.boost && cost > this.boostRoom() + 1e-6) return this.reject(order, `At most ${Math.round(this.rules.boostShare * 100)}% of your money can be in boosted trades at once.`);
        const touch = req.short ? quote.ask : quote.bid;
        if (Math.abs(f.price - touch) / f.price * boost > this.rules.maxOpenCost) return this.reject(order, `${req.symbol} is too expensive to trade ${boost > 1 ? `at ${boost}x` : 'at this size'}: buying and selling prices are too far apart.`);
        fills.push(this.applyFill(order, req.side, f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        if (f.partial) order.reason = 'Partially filled: remainder cancelled due to insufficient modelled liquidity.';
      } else {
        const f = simulateTakerFill(quote, 'buy', req.quantity, this.cfg);
        const cost = f.quantity * f.price * (1 + this.cfg.takerFeeRate);
        if (cost > this.cash + 1e-9) return this.reject(order, 'Insufficient available balance for this order including fees and slippage.');
        fills.push(this.applyFill(order, 'buy', f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        if (f.partial) order.reason = 'Partially filled: remainder cancelled due to insufficient modelled liquidity.';
      }
      this.finishImmediate(order);
    } else if (req.type === 'limit') {
      const limit = req.limitPrice!;
      if (!this.closes(req)) {
        const perUnit = limit * (1 + this.cfg.takerFeeRate);
        const need = req.quantity * perUnit;
        if (need > this.cash + 1e-9) return this.reject(order, 'Insufficient available balance to reserve for this limit order.');
        this.cash -= need;
        this.reserved += need;
        order.reserved = need;
        if (quote.ask <= limit) {
          const f = simulateTakerFill(quote, 'buy', req.quantity, this.cfg, { worstPrice: limit });
          if (f.quantity > QTY_EPS) fills.push(this.applyFill(order, 'buy', f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        }
      } else {
        if (req.side === 'sell' ? quote.bid >= limit : quote.ask <= limit) {
          const held = this.position(req.symbol)?.quantity ?? 0;
          const f = simulateTakerFill(quote, req.side, Math.min(req.quantity, held), this.cfg, { worstPrice: limit });
          if (f.quantity > QTY_EPS) fills.push(this.applyFill(order, req.side, f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        }
      }
      this.settleStatus(order);
    }
    if (req.type === 'trailing_stop') this.trail(order, quote);
    // stop_loss / take_profit / trailing_stop rest until triggered in processTick
    this.orders.push(order);
    return { ok: true, order, fills };
  }

  cancel(orderId: string, reason = 'Cancelled by player.'): boolean {
    const o = this.orders.find((x) => x.id === orderId);
    if (!o || o.status !== 'open') return false;
    this.closeOrder(o, 'cancelled', reason);
    return true;
  }

  cancelAll(reason = 'Cancelled.') {
    for (const o of this.openOrders()) this.closeOrder(o, 'cancelled', reason);
  }

  /** Process resting orders against the newly revealed tick. Must be called exactly once per tick. */
  processTick() {
    for (const p of this.positions.values()) if (p.base !== undefined && p.quantity > QTY_EPS && this.valueOf(p) <= 0) this.wipe(p);
    for (const o of this.orders) {
      if (o.status !== 'open') continue;
      const q = this.market.quote(o.symbol);
      const remaining = o.quantity - o.filledQty;
      if (o.type === 'limit') {
        const limit = o.limitPrice!;
        const capQty = (this.cfg.maxParticipation * q.tickVolume) / limit;
        if (o.side === 'buy' ? q.ask <= limit : q.bid >= limit) {
          // An opening buy keeps its cash reserved; every other limit order closes what is held.
          const held = this.closes(o) ? this.position(o.symbol)?.quantity ?? 0 : Infinity;
          const qty = Math.min(remaining, capQty, held);
          if (qty > QTY_EPS) this.applyFill(o, o.side, qty, limit, 'maker', 0, 'order');
        }
        this.settleStatus(o);
      } else if (isProtective(o.type)) {
        if (o.type === 'trailing_stop' && !o.triggered) this.trail(o, q);
        const trig = o.triggerPrice!;
        if (!o.triggered) {
          const px = o.side === 'sell' ? q.bid : q.ask;
          // A sell guards a long and a buy guards a short, so a short's stop sits above the price.
          o.triggered = (o.type === 'take_profit') === (o.side === 'sell') ? px >= trig : px <= trig;
        }
        if (o.triggered) {
          const held = this.position(o.symbol)?.quantity ?? 0;
          const qty = Math.min(remaining, held);
          if (qty > QTY_EPS) {
            const f = simulateTakerFill(q, o.side, qty, this.cfg);
            this.applyFill(o, o.side, f.quantity, f.price, 'taker', f.slippageCost, o.type as FillReason);
          }
          if (o.status === 'open' && (o.filledQty >= o.quantity - QTY_EPS || !this.position(o.symbol))) {
            this.closeOrder(o, 'filled');
          }
        }
      }
    }
    this.trackExcursions();
  }

  /**
   * Deterministic end-of-match settlement: cancel all resting orders and value every
   * open position by liquidating at the final bid with the same impact model (no depth cap).
   */
  settle() {
    this.cancelAll('Cancelled at match settlement.');
    for (const p of this.openPositions()) {
      const q = this.market.quote(p.symbol);
      const side = this.closeSide(p);
      const f = simulateTakerFill(q, side, p.quantity, this.cfg, { uncapped: true });
      const order: Order = {
        clientOrderId: `settle-${p.symbol}`,
        symbol: p.symbol, side, type: 'market', quantity: p.quantity,
        id: `${this.id}-settle-${p.symbol}`, status: 'open', filledQty: 0, avgFillPrice: 0, reserved: 0,
        triggered: false, createdTick: this.market.tickIndex, updatedTick: this.market.tickIndex,
        reason: 'Match settlement valuation',
      };
      this.orders.push(order);
      this.applyFill(order, side, f.quantity, f.price, 'taker', f.slippageCost, 'settlement');
      this.closeOrder(order, 'filled', 'Match settlement valuation');
    }
  }

  // ---------------------------------------------------------------- network sync
  /**
   * Full serializable state. Online matches: the server (authoritative) sends this to the
   * owning player, whose client mirrors it into a local PaperAccount used for display and
   * instant order previews. The client copy never decides fills, balances or results.
   */
  /** Pay a bounty into the account. */
  award(amount: number) { this.cash += amount; this.bonus += amount; }

  exportState(): AccountState {
    return {
      ...(this.bonus ? { bonus: this.bonus } : {}),
      cash: this.cash, reserved: this.reserved, realizedPnl: this.realizedPnl, feesPaid: this.feesPaid, slippagePaid: this.slippagePaid,
      positions: [...this.positions.values()].map((p) => ({ ...p })),
      orders: this.orders.map((o) => ({ ...o })),
      fills: this.fills.map((f) => ({ ...f })),
      trades: this.trades.map((t) => ({ ...t })),
      cycles: [...this.cycles.entries()].map(([k, c]) => [k, { ...c }] as [string, Record<string, number | boolean>]),
      seq: [this.orderSeq, this.fillSeq, this.tradeSeq],
    };
  }

  /** Replace this account's state with an exported one (client mirror of the server's account). */
  importState(s: AccountState) {
    this.bonus = s.bonus ?? 0;
    this.cash = s.cash; this.reserved = s.reserved; this.realizedPnl = s.realizedPnl; this.feesPaid = s.feesPaid; this.slippagePaid = s.slippagePaid;
    this.positions.clear();
    for (const p of s.positions) this.positions.set(p.symbol, { ...p });
    this.orders.splice(0, this.orders.length, ...s.orders.map((o) => ({ ...o })));
    this.fills.splice(0, this.fills.length, ...s.fills.map((f) => ({ ...f })));
    this.trades.splice(0, this.trades.length, ...s.trades.map((t) => ({ ...t })));
    this.cycles = new Map(s.cycles.map(([k, c]) => [k, { ...(c as unknown as Cycle) }]));
    for (const o of s.orders) this.seenClientIds.add(o.clientOrderId);
    [this.orderSeq, this.fillSeq, this.tradeSeq] = s.seq;
  }

  // ---------------------------------------------------------------- internals
  /** Does this order reduce what is held? Selling a long, or buying back a short. */
  private closes(r: Pick<Order, 'symbol' | 'side' | 'short'>): boolean {
    if (r.side === 'sell') return !r.short;
    return !!this.position(r.symbol)?.short;
  }

  /** Move a trailing stop up behind a new best price (down, for a short). It never moves back. */
  private trail(o: Order, q: Quote) {
    const long = o.side === 'sell', px = long ? q.bid : q.ask;
    o.best = o.best === undefined ? px : long ? Math.max(o.best, px) : Math.min(o.best, px);
    o.triggerPrice = o.best * (long ? 1 - o.trailPct! : 1 + o.trailPct!);
  }

  /** The stake is gone: close the whole position for nothing. */
  private wipe(p: Position) {
    const tick = this.market.tickIndex;
    const order: Order = {
      clientOrderId: `wiped-${p.symbol}-${tick}`, symbol: p.symbol, side: this.closeSide(p), type: 'market', quantity: p.quantity,
      id: `${this.id}-o${++this.orderSeq}`, status: 'open', filledQty: 0, avgFillPrice: 0, reserved: 0, triggered: false, createdTick: tick, updatedTick: tick,
      reason: 'Wiped out: the price moved too far against this trade.',
    };
    this.orders.push(order);
    this.applyFill(order, order.side, p.quantity, this.closePrice(p), 'taker', 0, 'wiped');
    this.closeOrder(order, 'filled');
  }

  private validate(req: OrderRequest): string | null {
    if (!req.clientOrderId) return 'Missing client order id.';
    if (this.seenClientIds.has(req.clientOrderId)) return 'Duplicate order rejected (this order was already submitted).';
    if (!this.market.hasAsset(req.symbol)) return `Unknown asset ${req.symbol}.`;
    if (!(Number.isFinite(req.quantity) && req.quantity > 0)) return 'Quantity must be a positive number.';
    const q = this.market.quote(req.symbol);
    const refPrice = req.limitPrice ?? req.triggerPrice ?? q.mid;
    if (req.type === 'limit' && !(Number.isFinite(req.limitPrice) && req.limitPrice! > 0)) return 'Limit price must be a positive number.';
    if (req.type === 'trailing_stop' && !(Number.isFinite(req.trailPct) && req.trailPct! >= 0.001 && req.trailPct! <= 0.9)) return 'A trailing stop must follow between 0.1% and 90% behind the price.';
    if (req.type === 'stop_loss' || req.type === 'take_profit') {
      if (!(Number.isFinite(req.triggerPrice) && req.triggerPrice! > 0)) return 'Trigger price must be a positive number.';
    }
    const pos = this.position(req.symbol);
    if (req.short || req.boost !== undefined) {
      if (req.type !== 'market') return 'Bets on a fall and boosted trades open at the current price only.';
      if (req.short && req.side !== 'sell') return 'A bet on a fall opens with a sell.';
      if (req.short && !this.rules.short) return 'Betting on a fall is not available in this match.';
      if (req.boost !== undefined && !this.rules.boosts.includes(req.boost)) return this.rules.boosts.length ? `Boosts are ${this.rules.boosts.map((b) => `${b}x`).join(', ')}.` : 'Boosted trades are not available in this match.';
      if (!req.short && req.side !== 'buy') return 'Only a new trade can be boosted.';
      if (!pos && this.openOrders().some((o) => o.symbol === req.symbol && o.reserved > 0)) return `Cancel your waiting ${req.symbol} buy order first.`;
    }
    const closes = this.closes(req);
    if (pos && !closes) {
      if (!!req.short !== !!pos.short) return `You are betting ${pos.short ? 'on a fall' : 'on a rise'} in ${req.symbol}. Close that first, or flip it.`;
      if ((req.boost ?? 1) !== (pos.boost ?? 1)) return `Your ${req.symbol} trade runs ${pos.boost ? `at ${pos.boost}x` : 'with no boost'}. Add to it the same way, or close it first.`;
    }
    if (pos && closes && req.boost !== undefined) return 'Only a new trade can be boosted.';
    if (isProtective(req.type) && !closes) return 'Protective orders can only close a trade you have open.';
    if (closes) {
      const held = pos && this.closeSide(pos) === req.side ? pos.quantity : 0;
      if (held <= QTY_EPS) return `You have no ${req.symbol} to sell.`;
      if (req.quantity > held * (1 + 1e-9)) return `That is more ${req.symbol} than you have in this trade.`;
    }
    if (req.quantity * refPrice / (req.boost ?? 1) < this.cfg.minOrderNotional && !closes) return `Minimum order size is $${this.cfg.minOrderNotional}.`;
    return null;
  }

  private reject(order: Order, error: string): SubmitResult {
    order.status = 'rejected';
    order.reason = error;
    return { ok: false, error, order };
  }

  private finishImmediate(order: Order) {
    if (order.filledQty >= order.quantity - QTY_EPS) order.status = 'filled';
    else if (order.filledQty > QTY_EPS) order.status = 'partially_filled';
    else {
      order.status = 'cancelled';
      order.reason = order.reason ?? 'Not filled: insufficient modelled liquidity.';
    }
  }

  private settleStatus(order: Order) {
    if (order.status !== 'open') return;
    if (order.filledQty >= order.quantity - QTY_EPS) this.closeOrder(order, 'filled');
  }

  private closeOrder(o: Order, status: 'filled' | 'cancelled', reason?: string) {
    if (o.reserved > 0) {
      this.cash += o.reserved;
      this.reserved -= o.reserved;
      o.reserved = 0;
    }
    if (status === 'cancelled' && o.filledQty > QTY_EPS) o.status = 'partially_filled';
    else o.status = status;
    if (reason) o.reason = reason;
    o.updatedTick = this.market.tickIndex;
  }

  private applyFill(
    order: Order, side: Side, qty: number, price: number, liquidity: 'maker' | 'taker', slippageCost: number, reason: FillReason,
  ): Fill {
    if (qty <= QTY_EPS) throw new Error('Zero-quantity fill');
    if (order.filledQty + qty > order.quantity * (1 + 1e-9)) throw new Error(`Overfill on ${order.id}`);
    const feeRate = liquidity === 'maker' ? this.cfg.makerFeeRate : this.cfg.takerFeeRate;
    const notional = qty * price;
    let fee = notional * feeRate;
    const tick = this.market.tickIndex;
    let pos = this.positions.get(order.symbol);
    if (!pos) {
      pos = { symbol: order.symbol, quantity: 0, costBasis: 0, realizedPnl: 0 };
      this.positions.set(order.symbol, pos);
    }
    const opens = !this.closes(order);
    let moved = 0;
    if (opens) {
      const margin = !!(order.short || order.boost), stake = notional / (order.boost ?? 1);
      const cost = stake + fee;
      moved = cost;
      if (order.type === 'limit') {
        const perUnit = order.limitPrice! * (1 + this.cfg.takerFeeRate);
        const release = Math.min(order.reserved, qty * perUnit);
        order.reserved -= release;
        this.reserved -= release;
        this.cash += release - cost;
      } else {
        this.cash -= cost;
      }
      if (this.cash < -1e-6) throw new Error(`Negative cash on ${this.id}`);
      if (pos.quantity <= QTY_EPS) {
        pos.quantity = 0;
        pos.costBasis = 0;
        delete pos.short; delete pos.boost; delete pos.base;
        if (order.short) pos.short = true;
        if (order.boost) pos.boost = order.boost;
        if (margin) pos.base = 0;
        this.cycles.set(order.symbol, {
          openedTick: tick, openedTime: this.market.now, entryCost: 0, entryQty: 0, exitProceeds: 0, exitQty: 0, exitNotional: 0,
          fees: 0, maxQty: 0, maxCost: 0, equityAtOpen: this.equity(), maxAdverse: 0, maxFavourable: 0, usedProtective: false,
        });
      }
      pos.quantity += qty;
      pos.costBasis += cost;
      if (margin) pos.base! += order.short ? stake + notional : stake - notional;
      const c = this.cycles.get(order.symbol)!;
      c.entryCost += cost;
      c.entryQty += qty;
      c.entryNotional = (c.entryNotional ?? 0) + notional;
      c.fees += fee;
      c.maxQty = Math.max(c.maxQty, pos.quantity);
      c.maxCost = Math.max(c.maxCost, pos.costBasis);
    } else {
      const avg = pos.costBasis / pos.quantity;
      const all = qty >= pos.quantity - QTY_EPS;
      const removed = all ? pos.costBasis : avg * qty;
      let gross = notional;
      if (pos.base !== undefined) {
        const base = all ? pos.base : (pos.base / pos.quantity) * qty;
        gross = Math.max(0, pos.short ? base - notional : notional + base);
        pos.base -= base;
        fee = Math.min(fee, gross); // the stake is the most a trade can cost
      }
      const proceeds = gross - fee;
      moved = proceeds;
      const pnl = proceeds - removed;
      pos.quantity -= qty;
      pos.costBasis -= removed;
      pos.realizedPnl += pnl;
      this.realizedPnl += pnl;
      this.cash += proceeds;
      const c = this.cycles.get(order.symbol);
      if (c) {
        c.exitProceeds += proceeds;
        c.exitQty += qty;
        c.exitNotional += notional;
        c.fees += fee;
        if (isProtective(reason)) c.usedProtective = true;
      }
      if (pos.quantity <= QTY_EPS * Math.max(1, qty)) {
        pos.quantity = 0;
        pos.costBasis = 0;
        if (c) this.completeTrade(order.symbol, c, reason, pos);
        // OCO behaviour: remaining closing orders for a closed position are cancelled.
        for (const o of this.orders) {
          if (o !== order && o.status === 'open' && o.symbol === order.symbol && o.side === side && o.reserved === 0) this.closeOrder(o, 'cancelled', 'Position closed.');
        }
      }
    }
    this.feesPaid += fee;
    this.slippagePaid += slippageCost;
    order.avgFillPrice = (order.avgFillPrice * order.filledQty + price * qty) / (order.filledQty + qty);
    order.filledQty += qty;
    order.updatedTick = tick;
    const fill: Fill = {
      id: `${this.id}-f${++this.fillSeq}`, orderId: order.id, symbol: order.symbol, side, quantity: qty, price, fee, liquidity,
      slippageCost, reason, tick, time: this.market.now,
    };
    if (pos.short) fill.short = true;
    if (pos.base !== undefined) fill.cash = moved;
    // A trailing stop covers the whole position, also what was added later.
    if (opens) for (const o of this.orders) if (o.status === 'open' && o.type === 'trailing_stop' && o.symbol === order.symbol) o.quantity = o.filledQty + pos.quantity;
    this.fills.push(fill);
    this.onFill?.(fill);
    return fill;
  }

  private completeTrade(symbol: string, c: Cycle, closedBy: FillReason, pos: Position) {
    this.cycles.delete(symbol);
    const netPnl = c.exitProceeds - c.entryCost;
    const t: CompletedTrade = {
      id: `${this.id}-t${++this.tradeSeq}`,
      symbol,
      openedTick: c.openedTick,
      closedTick: this.market.tickIndex,
      openedTime: c.openedTime,
      closedTime: this.market.now,
      entryCost: c.entryCost,
      exitProceeds: c.exitProceeds,
      fees: c.fees,
      netPnl,
      netReturn: c.entryCost > 0 ? netPnl / c.entryCost : 0,
      maxAdverse: Math.min(c.maxAdverse, c.entryCost > 0 ? netPnl / c.entryCost : 0),
      maxFavourable: Math.max(c.maxFavourable, c.entryCost > 0 ? netPnl / c.entryCost : 0),
      avgEntryPrice: c.entryQty > 0 ? (pos.base === undefined ? c.entryCost : c.entryNotional ?? 0) / c.entryQty : 0,
      avgExitPrice: c.exitQty > 0 ? c.exitNotional / c.exitQty : 0,
      maxQuantity: c.maxQty,
      peakExposure: c.equityAtOpen > 0 ? c.maxCost / c.equityAtOpen : 0,
      closedBy,
      usedProtectiveOrder: c.usedProtective,
      ...(pos.short ? { short: true as const } : {}), ...(pos.boost ? { boost: pos.boost } : {}),
    };
    this.trades.push(t);
    this.onTradeCompleted?.(t);
  }

  private trackExcursions() {
    for (const [symbol, c] of this.cycles) {
      const p = this.positions.get(symbol);
      if (!p || p.quantity <= QTY_EPS || c.entryCost <= 0) continue;
      const mark = this.valueOf(p);
      const r = (mark + c.exitProceeds - c.entryCost) / c.entryCost;
      if (r < c.maxAdverse) c.maxAdverse = r;
      if (r > c.maxFavourable) c.maxFavourable = r;
    }
  }

  /** Returns a list of accounting violations (empty when consistent). */
  checkInvariants(): string[] {
    const errs: string[] = [];
    const tol = 1e-6 * Math.max(1, this.startingCapital);
    if (this.cash < -tol) errs.push(`negative cash ${this.cash}`);
    if (this.reserved < -tol) errs.push(`negative reserved ${this.reserved}`);
    let reservedSum = 0;
    for (const o of this.orders) {
      if (o.filledQty > o.quantity * (1 + 1e-9)) errs.push(`overfilled order ${o.id}`);
      if (o.status === 'open') reservedSum += o.reserved;
      else if (o.reserved > tol) errs.push(`closed order ${o.id} still holds reserve`);
    }
    if (Math.abs(reservedSum - this.reserved) > tol) errs.push(`reserved mismatch ${reservedSum} vs ${this.reserved}`);
    let basis = 0;
    for (const p of this.positions.values()) {
      if (p.quantity < -QTY_EPS) errs.push(`negative position ${p.symbol}`);
      basis += p.costBasis;
      if ((p.short || p.boost) && p.quantity > QTY_EPS && p.base === undefined) errs.push(`missing base ${p.symbol}`);
    }
    for (const [k, v] of Object.entries({ cash: this.cash, equity: this.equity() })) if (!Number.isFinite(v)) errs.push(`${k} is not a number`);
    if (this.equity() < -tol) errs.push(`negative equity ${this.equity()}`);
    const lhs = this.cash + this.reserved + basis;
    const rhs = this.startingCapital + this.realizedPnl + this.bonus;
    if (Math.abs(lhs - rhs) > tol) errs.push(`accounting identity broken: ${lhs} != ${rhs}`);
    const fillIds = new Set(this.fills.map((f) => f.id));
    if (fillIds.size !== this.fills.length) errs.push('duplicate fill ids');
    const tradePnl = this.trades.reduce((a, t) => a + t.netPnl, 0);
    const closedRealized = [...this.positions.values()].filter((p) => p.quantity <= QTY_EPS).reduce((a, p) => a + p.realizedPnl, 0);
    if (this.openPositions().length === 0 && Math.abs(tradePnl - closedRealized) > tol) errs.push(`trade pnl ${tradePnl} != realized ${closedRealized}`);
    return errs;
  }
}

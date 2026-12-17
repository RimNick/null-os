import type { ExecutionConfig } from '../config';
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

/** Serializable PaperAccount state (see exportState/importState). */
export type AccountState = {
  cash: number; reserved: number; realizedPnl: number; feesPaid: number; slippagePaid: number;
  positions: Position[]; orders: Order[]; fills: Fill[]; trades: CompletedTrade[];
  cycles: Array<[string, Record<string, number | boolean>]>;
  seq: [number, number, number];
};

/**
 * Paper-trading account with spot-only (no leverage, no shorting) accounting.
 *
 * Accounting identity maintained at all times (checked by checkInvariants):
 *   cash + reserved + sum(position.costBasis) == startingCapital + realizedPnl
 * where costBasis includes buy fees and realizedPnl is net of sell fees.
 */
export class PaperAccount {
  readonly id: string;
  readonly startingCapital: number;
  private cfg: ExecutionConfig;
  private market: MarketView;

  cash: number;
  reserved = 0;
  realizedPnl = 0;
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

  constructor(id: string, startingCapital: number, market: MarketView, cfg: ExecutionConfig) {
    this.id = id;
    this.startingCapital = startingCapital;
    this.cash = startingCapital;
    this.market = market;
    this.cfg = cfg;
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

  positionValue(): number {
    let v = 0;
    for (const p of this.openPositions()) v += p.quantity * this.market.quote(p.symbol).bid;
    return v;
  }

  /** Mark-to-bid equity: what positions are worth at the touch, before liquidation impact. */
  equity(): number {
    return this.cash + this.reserved + this.positionValue();
  }

  unrealizedPnl(): number {
    let u = 0;
    for (const p of this.openPositions()) u += p.quantity * this.market.quote(p.symbol).bid - p.costBasis;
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
      if (req.side === 'buy') {
        const f = simulateTakerFill(quote, 'buy', req.quantity, this.cfg);
        const cost = f.quantity * f.price * (1 + this.cfg.takerFeeRate);
        if (cost > this.cash + 1e-9) return this.reject(order, 'Insufficient available balance for this order including fees and slippage.');
        fills.push(this.applyFill(order, 'buy', f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        if (f.partial) order.reason = 'Partially filled: remainder cancelled due to insufficient modelled liquidity.';
      } else {
        const held = this.position(req.symbol)?.quantity ?? 0;
        const qty = Math.min(req.quantity, held);
        const f = simulateTakerFill(quote, 'sell', qty, this.cfg);
        fills.push(this.applyFill(order, 'sell', f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        if (f.partial) order.reason = 'Partially filled: remainder cancelled due to insufficient modelled liquidity.';
      }
      this.finishImmediate(order);
    } else if (req.type === 'limit') {
      const limit = req.limitPrice!;
      if (req.side === 'buy') {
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
        if (quote.bid >= limit) {
          const held = this.position(req.symbol)?.quantity ?? 0;
          const f = simulateTakerFill(quote, 'sell', Math.min(req.quantity, held), this.cfg, { worstPrice: limit });
          if (f.quantity > QTY_EPS) fills.push(this.applyFill(order, 'sell', f.quantity, f.price, 'taker', f.slippageCost, 'order'));
        }
      }
      this.settleStatus(order);
    }
    // stop_loss / take_profit rest until triggered in processTick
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
    for (const o of this.orders) {
      if (o.status !== 'open') continue;
      const q = this.market.quote(o.symbol);
      const remaining = o.quantity - o.filledQty;
      if (o.type === 'limit') {
        const limit = o.limitPrice!;
        const capQty = (this.cfg.maxParticipation * q.tickVolume) / limit;
        if (o.side === 'buy' && q.ask <= limit) {
          const qty = Math.min(remaining, capQty);
          if (qty > QTY_EPS) this.applyFill(o, 'buy', qty, limit, 'maker', 0, 'order');
        } else if (o.side === 'sell' && q.bid >= limit) {
          const held = this.position(o.symbol)?.quantity ?? 0;
          const qty = Math.min(remaining, capQty, held);
          if (qty > QTY_EPS) this.applyFill(o, 'sell', qty, limit, 'maker', 0, 'order');
        }
        this.settleStatus(o);
      } else if (o.type === 'stop_loss' || o.type === 'take_profit') {
        const trig = o.triggerPrice!;
        if (!o.triggered) {
          o.triggered = o.type === 'stop_loss' ? q.bid <= trig : q.bid >= trig;
        }
        if (o.triggered) {
          const held = this.position(o.symbol)?.quantity ?? 0;
          const qty = Math.min(remaining, held);
          if (qty > QTY_EPS) {
            const f = simulateTakerFill(q, 'sell', qty, this.cfg);
            this.applyFill(o, 'sell', f.quantity, f.price, 'taker', f.slippageCost, o.type);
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
      const f = simulateTakerFill(q, 'sell', p.quantity, this.cfg, { uncapped: true });
      const order: Order = {
        clientOrderId: `settle-${p.symbol}`,
        symbol: p.symbol, side: 'sell', type: 'market', quantity: p.quantity,
        id: `${this.id}-settle-${p.symbol}`, status: 'open', filledQty: 0, avgFillPrice: 0, reserved: 0,
        triggered: false, createdTick: this.market.tickIndex, updatedTick: this.market.tickIndex,
        reason: 'Match settlement valuation',
      };
      this.orders.push(order);
      this.applyFill(order, 'sell', f.quantity, f.price, 'taker', f.slippageCost, 'settlement');
      this.closeOrder(order, 'filled', 'Match settlement valuation');
    }
  }

  // ---------------------------------------------------------------- network sync
  /**
   * Full serializable state. Online matches: the server (authoritative) sends this to the
   * owning player, whose client mirrors it into a local PaperAccount used for display and
   * instant order previews. The client copy never decides fills, balances or results.
   */
  exportState(): AccountState {
    return {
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
  private validate(req: OrderRequest): string | null {
    if (!req.clientOrderId) return 'Missing client order id.';
    if (this.seenClientIds.has(req.clientOrderId)) return 'Duplicate order rejected (this order was already submitted).';
    if (!this.market.hasAsset(req.symbol)) return `Unknown asset ${req.symbol}.`;
    if (!(Number.isFinite(req.quantity) && req.quantity > 0)) return 'Quantity must be a positive number.';
    const q = this.market.quote(req.symbol);
    const refPrice = req.limitPrice ?? req.triggerPrice ?? q.mid;
    if (req.type === 'limit' && !(Number.isFinite(req.limitPrice) && req.limitPrice! > 0)) return 'Limit price must be a positive number.';
    if ((req.type === 'stop_loss' || req.type === 'take_profit')) {
      if (!(Number.isFinite(req.triggerPrice) && req.triggerPrice! > 0)) return 'Trigger price must be a positive number.';
      if (req.side !== 'sell') return 'Protective orders close long positions and must be sells (short selling is disabled).';
    }
    if (req.side === 'sell') {
      const held = this.position(req.symbol)?.quantity ?? 0;
      if (held <= QTY_EPS) return 'No position to sell. Short selling is disabled.';
      if (req.quantity > held * (1 + 1e-9)) return 'Sell quantity exceeds position size. Short selling is disabled.';
    }
    if (req.quantity * refPrice < this.cfg.minOrderNotional && !(req.side === 'sell')) return `Minimum order size is $${this.cfg.minOrderNotional}.`;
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
    const fee = notional * feeRate;
    const tick = this.market.tickIndex;
    let pos = this.positions.get(order.symbol);
    if (!pos) {
      pos = { symbol: order.symbol, quantity: 0, costBasis: 0, realizedPnl: 0 };
      this.positions.set(order.symbol, pos);
    }
    if (side === 'buy') {
      const cost = notional + fee;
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
        this.cycles.set(order.symbol, {
          openedTick: tick, openedTime: this.market.now, entryCost: 0, entryQty: 0, exitProceeds: 0, exitQty: 0, exitNotional: 0,
          fees: 0, maxQty: 0, maxCost: 0, equityAtOpen: this.equity(), maxAdverse: 0, maxFavourable: 0, usedProtective: false,
        });
      }
      pos.quantity += qty;
      pos.costBasis += cost;
      const c = this.cycles.get(order.symbol)!;
      c.entryCost += cost;
      c.entryQty += qty;
      c.fees += fee;
      c.maxQty = Math.max(c.maxQty, pos.quantity);
      c.maxCost = Math.max(c.maxCost, pos.costBasis);
    } else {
      const proceeds = notional - fee;
      const avg = pos.costBasis / pos.quantity;
      const removed = qty >= pos.quantity - QTY_EPS ? pos.costBasis : avg * qty;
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
        if (reason === 'stop_loss' || reason === 'take_profit') c.usedProtective = true;
      }
      if (pos.quantity <= QTY_EPS * Math.max(1, qty)) {
        pos.quantity = 0;
        pos.costBasis = 0;
        if (c) this.completeTrade(order.symbol, c, reason);
        // OCO behaviour: remaining sell orders for a closed position are cancelled.
        for (const o of this.orders) {
          if (o !== order && o.status === 'open' && o.symbol === order.symbol && o.side === 'sell') this.closeOrder(o, 'cancelled', 'Position closed.');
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
    this.fills.push(fill);
    this.onFill?.(fill);
    return fill;
  }

  private completeTrade(symbol: string, c: Cycle, closedBy: FillReason) {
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
      avgEntryPrice: c.entryQty > 0 ? (c.entryCost - 0) / c.entryQty : 0,
      avgExitPrice: c.exitQty > 0 ? c.exitNotional / c.exitQty : 0,
      maxQuantity: c.maxQty,
      peakExposure: c.equityAtOpen > 0 ? c.maxCost / c.equityAtOpen : 0,
      closedBy,
      usedProtectiveOrder: c.usedProtective,
    };
    this.trades.push(t);
    this.onTradeCompleted?.(t);
  }

  private trackExcursions() {
    for (const [symbol, c] of this.cycles) {
      const p = this.positions.get(symbol);
      if (!p || p.quantity <= QTY_EPS || c.entryCost <= 0) continue;
      const mark = p.quantity * this.market.quote(symbol).bid;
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
    }
    const lhs = this.cash + this.reserved + basis;
    const rhs = this.startingCapital + this.realizedPnl;
    if (Math.abs(lhs - rhs) > tol) errs.push(`accounting identity broken: ${lhs} != ${rhs}`);
    const fillIds = new Set(this.fills.map((f) => f.id));
    if (fillIds.size !== this.fills.length) errs.push('duplicate fill ids');
    const tradePnl = this.trades.reduce((a, t) => a + t.netPnl, 0);
    const closedRealized = [...this.positions.values()].filter((p) => p.quantity <= QTY_EPS).reduce((a, p) => a + p.realizedPnl, 0);
    if (this.openPositions().length === 0 && Math.abs(tradePnl - closedRealized) > tol) errs.push(`trade pnl ${tradePnl} != realized ${closedRealized}`);
    return errs;
  }
}

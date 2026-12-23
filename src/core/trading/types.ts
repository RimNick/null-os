export type Side = 'buy' | 'sell';
export type OrderType = 'market' | 'limit' | 'stop_loss' | 'take_profit' | 'trailing_stop';
export type OrderStatus = 'open' | 'filled' | 'partially_filled' | 'cancelled' | 'rejected';
export type FillReason = 'order' | 'stop_loss' | 'take_profit' | 'trailing_stop' | 'wiped' | 'settlement';

export type OrderRequest = {
  /** Client-generated idempotency key. Re-submitting the same key is rejected (duplicate protection). */
  clientOrderId: string;
  symbol: string;
  side: Side;
  type: OrderType;
  quantity: number;
  /** Limit price for limit orders. */
  limitPrice?: number;
  /** Trigger price for stop-loss / take-profit orders (evaluated against the price the trade would close at). Set by the account for trailing stops. */
  triggerPrice?: number;
  /** 0.3.40 trailing_stop only (it always covers the whole position): how far behind the best price the stop follows, as a fraction (0.05 = 5%). */
  trailPct?: number;
  /** 0.3.40 market orders with side 'sell' only: open (or add to) a short, a bet that the price falls. */
  short?: true;
  /** 0.3.40 opening market orders only: multiply the result (see TradeRules.boosts). Absent = no boost. */
  boost?: number;
};

export type Order = OrderRequest & {
  id: string;
  status: OrderStatus;
  filledQty: number;
  avgFillPrice: number;
  /** Cash reserved for the unfilled part of a buy limit order. */
  reserved: number;
  triggered: boolean;
  /** 0.3.40 trailing_stop: best closing price seen since the order was placed. */
  best?: number;
  createdTick: number;
  updatedTick: number;
  reason?: string;
};

export type Fill = {
  id: string;
  orderId: string;
  symbol: string;
  side: Side;
  quantity: number;
  price: number;
  fee: number;
  liquidity: 'maker' | 'taker';
  /** Cost versus mid price (spread + impact) in USD. Always >= 0 for taker fills. */
  slippageCost: number;
  reason: FillReason;
  /** 0.3.40: this fill opened or closed a short. */
  short?: true;
  /** 0.3.40 shorts and boosted trades: cash that actually left or came back (not the boosted size). */
  cash?: number;
  tick: number;
  time: number;
};

export type Position = {
  symbol: string;
  quantity: number;
  /** Total cost basis of the open quantity, including buy fees. */
  costBasis: number;
  /** Realised P&L across the life of this symbol (all cycles). */
  realizedPnl: number;
  /** 0.3.40: a bet on the price falling. `quantity` stays positive. */
  short?: true;
  /** 0.3.40: result multiplier (absent = none). */
  boost?: number;
  /**
   * 0.3.40: fixed dollars in the position's value: value = quantity x bid + base (long), base - quantity x ask (short).
   * A boosted long borrows (base < 0). A short holds its stake plus the sale proceeds (base > 0). Absent = plain long.
   */
  base?: number;
};

/** Which way a fill moved the position: true when it opened or added to it, false when it reduced it. */
export const isEntry = (f: Pick<Fill, 'side' | 'short'>) => (f.side === 'buy') !== !!f.short;

export type CompletedTrade = {
  id: string;
  symbol: string;
  openedTick: number;
  closedTick: number;
  openedTime: number;
  closedTime: number;
  /** Sum of buy notional + buy fees in the cycle. */
  entryCost: number;
  /** Sum of sell notional - sell fees in the cycle. */
  exitProceeds: number;
  fees: number;
  netPnl: number;
  /** netPnl / entryCost */
  netReturn: number;
  /** Most negative mark-to-bid return reached while the position was open (<= 0). */
  maxAdverse: number;
  /** Most positive mark-to-bid return reached while open (>= 0). */
  maxFavourable: number;
  avgEntryPrice: number;
  avgExitPrice: number;
  maxQuantity: number;
  /** Peak cost basis as a fraction of account equity when it was opened. */
  peakExposure: number;
  closedBy: FillReason;
  usedProtectiveOrder: boolean;
  /** 0.3.40: a bet on the price falling, and the boost it ran at. netReturn is on the stake, not the boosted size. */
  short?: true;
  boost?: number;
};

export type SubmitResult = { ok: true; order: Order; fills: Fill[] } | { ok: false; error: string; order?: Order };

export type Estimate = {
  fillableQty: number;
  avgPrice: number;
  notional: number;
  fee: number;
  /** Opening: what leaves your cash (stake + fee). Closing: what comes back after the fee. */
  total: number;
  slippageBps: number;
  partial: boolean;
};

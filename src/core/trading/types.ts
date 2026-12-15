export type Side = 'buy' | 'sell';
export type OrderType = 'market' | 'limit' | 'stop_loss' | 'take_profit';
export type OrderStatus = 'open' | 'filled' | 'partially_filled' | 'cancelled' | 'rejected';
export type FillReason = 'order' | 'stop_loss' | 'take_profit' | 'settlement';

export type OrderRequest = {
  /** Client-generated idempotency key. Re-submitting the same key is rejected (duplicate protection). */
  clientOrderId: string;
  symbol: string;
  side: Side;
  type: OrderType;
  quantity: number;
  /** Limit price for limit orders. */
  limitPrice?: number;
  /** Trigger price for stop-loss / take-profit orders (evaluated against the bid). */
  triggerPrice?: number;
};

export type Order = OrderRequest & {
  id: string;
  status: OrderStatus;
  filledQty: number;
  avgFillPrice: number;
  /** Cash reserved for the unfilled part of a buy limit order. */
  reserved: number;
  triggered: boolean;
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
};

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
};

export type SubmitResult = { ok: true; order: Order; fills: Fill[] } | { ok: false; error: string; order?: Order };

export type Estimate = {
  fillableQty: number;
  avgPrice: number;
  notional: number;
  fee: number;
  /** For buys: notional + fee. For sells: notional - fee. */
  total: number;
  slippageBps: number;
  partial: boolean;
};

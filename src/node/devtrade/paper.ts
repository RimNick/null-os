/**
 * PAPER BOOK (0.3.22, Developer tab default mode). Simulated USDT balance traded against Binance's real public prices:
 * market orders fill at the current ask (buy) or bid (sell), limit orders wait until the price crosses them.
 * Binance's standard spot fee (0.1%) is charged on every fill. No exchange account or key is involved.
 */
export const PAPER_FEE = 0.001;
export const PAPER_START_USDT = 1000;

export type PaperOrder = { id: number; clientId: string; symbol: string; side: 'buy' | 'sell'; type: 'market' | 'limit'; qty: number; price: number; status: 'open' | 'filled' | 'cancelled'; time: number; filledQty: number; quoteQty: number; fee: number };
export type PaperState = { usdt: number; coins: Record<string, number>; orders: PaperOrder[]; seq: number; reset: number };

export const newPaper = (now = Date.now()): PaperState => ({ usdt: PAPER_START_USDT, coins: {}, orders: [], seq: 0, reset: now });

export type PaperFill = { order: PaperOrder; qty: number; quoteQty: number; feeUsd: number };

function fill(s: PaperState, o: PaperOrder, px: number): PaperFill | null {
  const quote = o.qty * px;
  const fee = quote * PAPER_FEE;
  if (o.side === 'buy') {
    if (s.usdt + 1e-9 < quote + fee) return null;
    s.usdt -= quote + fee;
    s.coins[o.symbol] = (s.coins[o.symbol] ?? 0) + o.qty;
  } else {
    const have = s.coins[o.symbol] ?? 0;
    if (have + 1e-12 < o.qty) return null;
    s.coins[o.symbol] = have - o.qty;
    if (s.coins[o.symbol] < 1e-12) delete s.coins[o.symbol];
    s.usdt += quote - fee;
  }
  o.status = 'filled'; o.filledQty = o.qty; o.quoteQty = quote; o.fee = fee;
  return { order: o, qty: o.qty, quoteQty: quote, feeUsd: fee };
}

/** Place an order. Throws a readable message when it cannot be placed. */
export function paperPlace(s: PaperState, p: { clientId: string; symbol: string; side: 'buy' | 'sell'; type: 'market' | 'limit'; qty?: number; quoteUsd?: number; price?: number }, q: { bid: number; ask: number }, now = Date.now()): PaperFill | PaperOrder {
  const dup = s.orders.find((o) => o.clientId === p.clientId);
  if (dup) throw new Error('This order was already sent.');
  const ref = p.type === 'limit' ? Number(p.price) : p.side === 'buy' ? q.ask : q.bid;
  const qty = p.qty !== undefined ? Number(p.qty) : Number(p.quoteUsd) / ref / (p.side === 'buy' ? 1 + PAPER_FEE : 1);
  if (!(qty > 0) || !(ref > 0)) throw new Error('Enter an amount above zero.');
  const o: PaperOrder = { id: ++s.seq, clientId: p.clientId, symbol: p.symbol, side: p.side, type: p.type, qty, price: p.type === 'limit' ? ref : 0, status: 'open', time: now, filledQty: 0, quoteQty: 0, fee: 0 };
  if (p.side === 'sell' && (s.coins[p.symbol] ?? 0) + 1e-12 < qty) throw new Error(`You only have ${s.coins[p.symbol] ?? 0} ${p.symbol} in the paper account.`);
  if (p.side === 'buy' && s.usdt + 1e-9 < qty * ref * (1 + PAPER_FEE)) throw new Error(`Not enough paper USDT (you have $${s.usdt.toFixed(2)}).`);
  s.orders.push(o);
  if (s.orders.length > 300) s.orders.splice(0, s.orders.length - 300);
  const crosses = p.type === 'market' || (p.side === 'buy' ? q.ask <= ref : q.bid >= ref);
  if (crosses) {
    const f = fill(s, o, p.type === 'market' ? ref : p.side === 'buy' ? q.ask : q.bid);
    if (!f) { o.status = 'cancelled'; throw new Error('Not enough balance.'); }
    return f;
  }
  return o;
}

/** Fill waiting limit orders whose price was reached. */
export function paperTick(s: PaperState, quote: (symbol: string) => { bid: number; ask: number } | undefined): PaperFill[] {
  const out: PaperFill[] = [];
  for (const o of s.orders) {
    if (o.status !== 'open') continue;
    const q = quote(o.symbol);
    if (!q) continue;
    if (o.side === 'buy' ? q.ask <= o.price : q.bid >= o.price) {
      const f = fill(s, o, o.price);
      if (f) out.push(f); else o.status = 'cancelled';
    }
  }
  return out;
}

export function paperCancel(s: PaperState, id: number): boolean {
  const o = s.orders.find((x) => x.id === id && x.status === 'open');
  if (!o) return false;
  o.status = 'cancelled';
  return true;
}

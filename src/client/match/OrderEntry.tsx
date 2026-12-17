import { useEffect, useMemo, useRef, useState } from 'react';
import type { LocalMatch } from '../../core/match/match';
import type { OrderType, Side } from '../../core/trading/types';
import { price as fmtPrice, qty as fmtQty, usd } from '../format';
import { emitAudio } from '../audio/hooks';

const newIntent = () => `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Order entry. Every order type is available in every display mode (equal tool access).
 * Duplicate protection: one idempotency key per order "intent"; repeated clicks on the
 * same intent are rejected by the engine, and the button is locked while submitting.
 */
export type OrderCommand = { n: number; action: 'buy' | 'sell' | 'submit' | 'portion'; f?: number };

export function OrderEntry({ match, symbol, version, notify, command }: { match: LocalMatch; symbol: string; version: number; notify: (msg: string, kind?: 'info' | 'error') => void; command?: OrderCommand | null }) {
  const acct = match.player.account;
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [amount, setAmount] = useState('1000'); // USD for buys, quantity for sells
  const [px, setPx] = useState('');
  const [attachSl, setAttachSl] = useState(false);
  const [slPct, setSlPct] = useState('2');
  const [attachTp, setAttachTp] = useState(false);
  const [tpPct, setTpPct] = useState('4');
  const [busy, setBusy] = useState(false);
  const intent = useRef(newIntent());
  const amountRef = useRef<HTMLInputElement>(null);
  const live = match.phase === 'live';
  const q = match.market.quote(symbol);
  const pos = acct.position(symbol);
  const protective = type === 'stop_loss' || type === 'take_profit';
  const effSide: Side = protective ? 'sell' : side;

  // Reset intent and sensible defaults when the instrument or order shape changes.
  useEffect(() => { intent.current = newIntent(); }, [symbol, side, type, amount, px]);
  useEffect(() => {
    setPx('');
    if (effSide === 'sell' && pos) setAmount(fmtQty(pos.quantity).replace(/,/g, ''));
  }, [symbol, effSide]); // eslint-disable-line react-hooks/exhaustive-deps

  const priceNum = Number(px) || (type === 'take_profit' ? q.bid * 1.03 : type === 'stop_loss' ? q.bid * 0.98 : type === 'limit' ? (effSide === 'buy' ? q.bid : q.ask) : q.mid);
  const quantity = useMemo(() => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) return 0;
    if (effSide === 'buy') return a / (type === 'limit' ? priceNum : q.ask);
    return a;
  }, [amount, effSide, type, priceNum, q.ask, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const est = quantity > 0 && type !== 'limit' ? acct.estimate(symbol, effSide, quantity) : null;
  const fee = type === 'limit' ? quantity * priceNum * match.config.execution.makerFeeRate : est?.fee ?? 0;

  const setPortion = (f: number) => {
    if (effSide === 'buy') {
      const maxQ = acct.maxBuyQuantity(symbol);
      const usdMax = type === 'limit' ? acct.cash / (1 + match.config.execution.takerFeeRate) : maxQ * q.ask;
      setAmount(String(Math.floor(usdMax * f * 100) / 100));
    } else if (pos) {
      setAmount(String(f === 1 ? pos.quantity : pos.quantity * f));
    }
  };

  const submit = () => {
    if (busy) return;
    setBusy(true);
    const req = {
      clientOrderId: intent.current,
      symbol,
      side: effSide,
      type,
      quantity: effSide === 'sell' && pos && Number(amount) >= pos.quantity * 0.99999 ? pos.quantity : quantity,
      limitPrice: type === 'limit' ? priceNum : undefined,
      triggerPrice: protective ? priceNum : undefined,
    };
    const res = match.submitOrder(req);
    if (!res.ok) {
      emitAudio('order.rejected');
      notify(res.error, 'error');
    } else {
      emitAudio(res.fills.length ? 'order.filled' : 'order.submitted');
      const f = res.order;
      const msg = res.fills.length
        ? `${f.side === 'buy' ? 'Bought' : 'Sold'} ${fmtQty(f.filledQty)} ${symbol} @ ${fmtPrice(f.avgFillPrice)}${f.status === 'partially_filled' ? ' (partial fill)' : ''}`
        : `${type.replace('_', '-')} order placed for ${symbol}`;
      notify(msg + (f.reason && f.status === 'partially_filled' ? `. ${f.reason}` : ''));
      if (effSide === 'buy' && type === 'market' && res.fills.length) {
        emitAudio('trade.entry');
        const held = acct.position(symbol)?.quantity ?? 0;
        const bid = match.market.quote(symbol).bid;
        if (attachSl && Number(slPct) > 0) {
          const r = match.submitOrder({ clientOrderId: newIntent(), symbol, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: bid * (1 - Number(slPct) / 100) });
          if (!r.ok) notify(`Stop-loss not placed: ${r.error}`, 'error');
        }
        if (attachTp && Number(tpPct) > 0) {
          const r = match.submitOrder({ clientOrderId: newIntent(), symbol, side: 'sell', type: 'take_profit', quantity: held, triggerPrice: bid * (1 + Number(tpPct) / 100) });
          if (!r.ok) notify(`Take-profit not placed: ${r.error}`, 'error');
        }
      }
    }
    intent.current = newIntent();
    setTimeout(() => setBusy(false), 300);
  };

  // Keyboard shortcut commands from the match screen.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const portionRef = useRef(setPortion);
  portionRef.current = setPortion;
  useEffect(() => {
    if (!command) return;
    if (command.action === 'buy') { setSide('buy'); if (protective) setType('market'); }
    else if (command.action === 'sell') {
      if (!pos) { notify(`No ${symbol} position to sell.`, 'error'); return; }
      setSide('sell');
    } else if (command.action === 'portion' && command.f) portionRef.current(command.f);
    else if (command.action === 'submit') {
      if (!live) notify(match.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.', 'error');
      else if (quantity <= 0) notify('Enter an amount first.', 'error');
      else submitRef.current();
    }
  }, [command?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="panel order-entry" aria-label="Order entry">
      <div className="panel-h"><h3>Order · {symbol}</h3><span className="mono dim">{fmtPrice(q.bid)} / {fmtPrice(q.ask)}</span></div>
      <div className="oe-body">
        <div className="oe-side">
          <button className={`oe-buy ${effSide === 'buy' ? 'on' : ''}`} onClick={() => { setSide('buy'); if (protective) setType('market'); }}>Buy <kbd>B</kbd></button>
          <button className={`oe-sell ${effSide === 'sell' ? 'on' : ''}`} onClick={() => setSide('sell')} disabled={!pos}>Sell <kbd>S</kbd></button>
        </div>
        <div className="seg oe-types">
          {(['market', 'limit', 'stop_loss', 'take_profit'] as OrderType[]).map((t) => (
            <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)} disabled={(t === 'stop_loss' || t === 'take_profit') && !pos}>
              {t === 'market' ? 'Market' : t === 'limit' ? 'Limit' : t === 'stop_loss' ? 'Stop' : 'Take profit'}
            </button>
          ))}
        </div>
        {type !== 'market' && (
          <label className="oe-field">
            <span>{type === 'limit' ? 'Limit price' : 'Trigger price (bid)'}</span>
            <input className="mono" inputMode="decimal" value={px} placeholder={fmtPrice(priceNum)} onChange={(e) => setPx(e.target.value)} />
          </label>
        )}
        <label className="oe-field">
          <span>{effSide === 'buy' ? 'Amount (USD)' : `Quantity (${symbol})`}</span>
          <input ref={amountRef} className="mono" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && live && quantity > 0) { e.preventDefault(); submit(); } }} data-testid="order-amount" />
        </label>
        <div className="oe-portions">
          {[0.1, 0.25, 0.5, 1].map((f) => <button key={f} className="btn small" onClick={() => setPortion(f)} disabled={effSide === 'sell' && !pos}>{f === 1 ? 'Max' : `${f * 100}%`}</button>)}
        </div>
        {effSide === 'buy' && type === 'market' && (
          <div className="oe-protect">
            <label><input type="checkbox" checked={attachSl} onChange={(e) => setAttachSl(e.target.checked)} /> Stop-loss</label>
            <input className="mono" value={slPct} onChange={(e) => setSlPct(e.target.value)} disabled={!attachSl} aria-label="Stop-loss percent" /> <span className="faint">%</span>
            <label><input type="checkbox" checked={attachTp} onChange={(e) => setAttachTp(e.target.checked)} /> Take profit</label>
            <input className="mono" value={tpPct} onChange={(e) => setTpPct(e.target.value)} disabled={!attachTp} aria-label="Take-profit percent" /> <span className="faint">%</span>
          </div>
        )}
        <div className="oe-est mono">
          <div><span className="faint">Est. quantity</span><span>{quantity > 0 ? fmtQty(est?.fillableQty ?? quantity) : '—'}</span></div>
          <div><span className="faint">Est. price</span><span>{est ? fmtPrice(est.avgPrice) : fmtPrice(priceNum)}</span></div>
          <div><span className="faint">Fee ({type === 'limit' ? 'maker if resting' : 'taker'})</span><span>{usd(fee)}</span></div>
          {est && <div><span className="faint">Spread + impact</span><span>{est.slippageBps.toFixed(1)} bps</span></div>}
          {est?.partial && <div className="warn">Order exceeds {q.estimated ? 'estimated' : 'simulated'} liquidity: only part would fill.</div>}
          {q.estimated && <div className="faint" data-testid="estimated-note">Prices are historical. Spread, liquidity and slippage are estimated: no historical order book is used.{q.stale ? ' No recent trades: quote is the last genuine price.' : ''}</div>}
          <div><span className="faint">Available</span><span>{usd(acct.cash)}</span></div>
          {pos && <div><span className="faint">Position</span><span>{fmtQty(pos.quantity)} {symbol}</span></div>}
        </div>
        <button className={`btn oe-submit ${effSide}`} onClick={submit} disabled={!live || busy || quantity <= 0} data-testid="submit-order">
          {!live ? (match.phase === 'prep' ? 'Trading opens after preparation' : 'Match ended') : `${effSide === 'buy' ? 'Buy' : 'Sell'} ${symbol}`}
        </button>
      </div>
    </section>
  );
}

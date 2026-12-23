import { useEffect, useMemo, useRef, useState } from 'react';
import type { MatchView } from '../net/view';
import type { OrderType, Side } from '../../core/trading/types';
import { price as fmtPrice, qty as fmtQty, signedUsd, upDown, usd } from '../format';
import { emitAudio } from '../audio/hooks';
import { Term } from '../components/Term';
import { RollNum } from './fx';

const newIntent = () => `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export type OrderCommand = { n: number; action: 'buy' | 'sell' | 'submit' | 'portion'; f?: number };

const TYPE_LABEL: Record<OrderType, string> = { market: 'Now (market)', limit: 'At my price (limit)', stop_loss: 'Stop-loss', take_profit: 'Take profit', trailing_stop: 'Trailing stop' };

/**
 * Trade panel. Simple by default: Buy or Sell, how much, a plain-language preview and one big button.
 * "Advanced options" reveals every order type, limit/trigger prices, attached stop-loss/take-profit and the
 * detailed estimate. Every order type stays available to every player (equal tool access).
 * Duplicate protection: one idempotency key per order "intent"; the button is locked while submitting.
 */
export function OrderEntry({ match, symbol, version, notify, command, onSent, reducedMotion, advanced, setAdvanced }: {
  match: MatchView; symbol: string; version: number; notify: (msg: string, kind?: 'info' | 'error') => void;
  command?: OrderCommand | null; /** The player just sent an order from this panel. */ onSent?: () => void; reducedMotion?: boolean; advanced: boolean; setAdvanced: (v: boolean) => void;
}) {
  const acct = match.player.account;
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [amount, setAmount] = useState('1000'); // USD for buys, coin quantity for sells
  const [px, setPx] = useState('');
  const [attachSl, setAttachSl] = useState(false);
  const [slPct, setSlPct] = useState('2');
  const [attachTp, setAttachTp] = useState(false);
  const [tpPct, setTpPct] = useState('4');
  const [busy, setBusy] = useState(false);
  /** What the big button shows right after a press: a confirmation or a refusal. */
  const [said, setSaid] = useState<{ n: number; ok: boolean; side: Side; text: string } | null>(null);
  const saidTimer = useRef(0);
  useEffect(() => () => clearTimeout(saidTimer.current), []);
  const say = (ok: boolean, text: string) => {
    setSaid((x) => ({ n: (x?.n ?? 0) + 1, ok, side: effSide, text }));
    clearTimeout(saidTimer.current);
    saidTimer.current = window.setTimeout(() => setSaid(null), 900);
  };
  const intent = useRef(newIntent());
  const amountRef = useRef<HTMLInputElement>(null);
  const lastBuy = useRef<string | null>(null); // remembers the dollar amount across Buy/Sell switches
  const live = match.phase === 'live';
  const q = match.market.quote(symbol);
  const pos = acct.position(symbol);
  const asset = match.market.assets.find((a) => a.symbol === symbol);
  const effType: OrderType = advanced ? type : 'market';
  const protective = effType === 'stop_loss' || effType === 'take_profit';
  const effSide: Side = protective ? 'sell' : side;
  const fees = match.config.execution;

  useEffect(() => { intent.current = newIntent(); }, [symbol, side, effType, amount, px]);
  useEffect(() => { if (side === 'buy' && !protective) lastBuy.current = amount; }, [amount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPx('');
    if (effSide === 'sell') setAmount(pos ? String(+pos.quantity.toPrecision(10)) : '0');
    else setAmount(lastBuy.current ?? String(Math.min(1000, Math.floor(acct.cash))));
  }, [symbol, effSide]); // eslint-disable-line react-hooks/exhaustive-deps
  // A position that is sold in full (or closed elsewhere) switches the panel back to Buy.
  useEffect(() => { if (!pos && side === 'sell' && !protective) setSide('buy'); }, [pos, side, protective]);

  const priceNum = Number(px) || (effType === 'take_profit' ? q.bid * 1.03 : effType === 'stop_loss' ? q.bid * 0.98 : effType === 'limit' ? (effSide === 'buy' ? q.bid : q.ask) : q.mid);
  const quantity = useMemo(() => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) return 0;
    if (effSide === 'buy') return a / (effType === 'limit' ? priceNum : q.ask);
    return Math.min(a, pos?.quantity ?? 0);
  }, [amount, effSide, effType, priceNum, q.ask, pos?.quantity, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const est = quantity > 0 && effType !== 'limit' ? acct.estimate(symbol, effSide, quantity) : null;
  const fee = effType === 'limit' ? quantity * priceNum * fees.makerFeeRate : est?.fee ?? 0;
  const maxBuyUsd = effType === 'limit' ? acct.cash / (1 + fees.makerFeeRate) : acct.maxBuyQuantity(symbol) * q.ask;
  const share = effSide === 'buy' ? (maxBuyUsd > 0 ? Number(amount) / maxBuyUsd : 0) : pos ? quantity / pos.quantity : 0;

  const overCash = effSide === 'buy' && Number(amount) > maxBuyUsd + 0.005;
  const setPortion = (f: number) => {
    if (effSide === 'buy') setAmount(String(Math.max(0, Math.floor(maxBuyUsd * f * 100) / 100)));
    else if (pos) setAmount(String(+(f >= 1 ? pos.quantity : pos.quantity * f).toPrecision(f >= 1 ? 10 : 6)));
  };

  const submit = () => {
    if (busy || quantity <= 0 || overCash) return;
    setBusy(true);
    const all = effSide === 'sell' && pos && quantity >= pos.quantity * 0.99999;
    const req = {
      clientOrderId: intent.current, symbol, side: effSide, type: effType,
      quantity: all ? pos!.quantity : quantity,
      limitPrice: effType === 'limit' ? priceNum : undefined,
      triggerPrice: protective ? priceNum : undefined,
    };
    onSent?.();
    const res = match.submitOrder(req);
    if (!res.ok) {
      emitAudio('order.rejected');
      notify(res.error, 'error');
      say(false, 'Not placed');
    } else {
      emitAudio(res.fills.length ? 'order.filled' : 'order.submitted');
      const f = res.order;
      const msg = res.fills.length
        ? `${f.side === 'buy' ? 'Bought' : 'Sold'} ${fmtQty(f.filledQty)} ${symbol} at ${fmtPrice(f.avgFillPrice)}${f.status === 'partially_filled' ? ' (only part could fill)' : ''}`
        : effType === 'limit' ? `Limit order placed: ${effSide} ${symbol} at ${fmtPrice(priceNum)}` : `${effType === 'stop_loss' ? 'Stop-loss' : 'Take profit'} set for ${symbol} at ${fmtPrice(priceNum)}`;
      say(true, res.fills.length ? (f.side === 'buy' ? `Bought ${symbol}` : `Sold ${symbol}`) : effType === 'market' ? 'Order sent' : 'Order placed');
      // One message is enough: a full buy is labelled on the chart, and selling everything shows the finished trade's result.
      const told = f.side === 'buy' ? !reducedMotion && f.status === 'filled' : !acct.position(symbol);
      if (!res.fills.length || !told) notify(msg + (f.reason && f.status === 'partially_filled' ? `. ${f.reason}` : ''));
      if (effSide === 'buy' && effType === 'market' && res.fills.length) {
        emitAudio('trade.entry');
        // Keep the remembered amount spendable for the next buy.
        const mx = acct.maxBuyQuantity(symbol) * match.market.quote(symbol).ask;
        if (Number(amount) > mx) setAmount(String(Math.max(0, Math.floor(mx * 100) / 100)));
        const held = acct.position(symbol)?.quantity ?? 0;
        const bid = match.market.quote(symbol).bid;
        if (advanced && attachSl && Number(slPct) > 0) {
          const r = match.submitOrder({ clientOrderId: newIntent(), symbol, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: bid * (1 - Number(slPct) / 100) });
          if (!r.ok) notify(`Stop-loss not placed: ${r.error}`, 'error');
        }
        if (advanced && attachTp && Number(tpPct) > 0) {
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
      if (!pos) { notify(`You don't own any ${symbol} to sell.`, 'error'); return; }
      setSide('sell');
    } else if (command.action === 'portion' && command.f) portionRef.current(command.f);
    else if (command.action === 'submit') {
      if (!live) notify(match.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.', 'error');
      else if (quantity <= 0) notify('Choose an amount first.', 'error');
      else if (overCash) notify(`Not enough cash. The most you can buy is about ${usd(Math.max(0, maxBuyUsd))}.`, 'error');
      else submitRef.current();
    }
  }, [command?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- preview sentence
  const preview = (() => {
    if (quantity <= 0) return effSide === 'sell' && !pos ? `You don't own any ${symbol} yet.` : 'Choose how much to trade.';
    const qtyTxt = `${fmtQty(est?.fillableQty ?? quantity)} ${symbol}`;
    if (effType === 'limit') {
      return effSide === 'buy'
        ? `Waits until ${symbol} drops to ${fmtPrice(priceNum)}, then buys ${qtyTxt} for about ${usd(quantity * priceNum)}. Fee about ${usd(fee)} if it fills.`
        : `Waits until ${symbol} rises to ${fmtPrice(priceNum)}, then sells ${qtyTxt} for about ${usd(quantity * priceNum)}. Fee about ${usd(fee)} if it fills.`;
    }
    if (effType === 'stop_loss') return `If the price falls to ${fmtPrice(priceNum)}, sell ${qtyTxt} automatically to stop the loss growing.`;
    if (effType === 'take_profit') return `If the price rises to ${fmtPrice(priceNum)}, sell ${qtyTxt} automatically to lock in the gain.`;
    if (!est) return '';
    if (effSide === 'buy') {
      if (overCash) return `That's more than you can spend. The most you can buy right now is about ${usd(Math.max(0, maxBuyUsd))} (press Max).`;
      return `You'll buy about ${qtyTxt} for ${usd(est.notional)}. Fee about ${usd(est.fee)}. You'd have ${usd(Math.max(0, acct.cash - est.total))} cash left.`;
    }
    const part = pos ? est.fillableQty / pos.quantity : 0;
    const cost = pos ? pos.costBasis * part : 0;
    const pnl = est.total - cost;
    return `You'll sell ${qtyTxt}${part > 0.9999 ? ' (all of it)' : ''} for about ${usd(est.total)} after a ${usd(est.fee)} fee. That's ${signedUsd(pnl)} (${upDown(cost ? pnl / cost : 0, 1)}) on what you paid.`;
  })();

  const disabledWhy = !live ? (match.phase === 'prep' ? 'Trading opens after preparation' : 'Match ended') : null;
  const cta = disabledWhy ?? (effType === 'market'
    ? effSide === 'buy' ? `Buy ${Number(amount) > 0 ? usd(Number(amount), Number(amount) >= 100 ? 0 : 2) + ' of ' : ''}${symbol}` : `Sell ${share > 0.9999 ? 'all ' : ''}${symbol}`
    : effType === 'limit' ? `Place limit ${effSide}` : `Set ${effType === 'stop_loss' ? 'stop-loss' : 'take profit'}`);

  return (
    <section className="panel order-entry trade-panel" aria-label="Trade" data-tour="trade">
      <div className="tp-head">
        <div><div className="tp-sym">{symbol} <span className="faint">{asset?.name}</span></div>
          <RollNum key={symbol} value={q.mid} format={fmtPrice} disabled={reducedMotion} className="tp-px mono" /></div>
        <div className="tp-hold faint">{pos ? <>You own <b className="mono">{fmtQty(pos.quantity)}</b></> : <>You own none</>}<br /><Term k="cash">Cash</Term> <b className="mono">{usd(acct.cash)}</b></div>
      </div>

      <div className="tp-body">
        <div className={`tp-side ${effSide}`}>
          <button className={`tp-buy ${effSide === 'buy' ? 'on' : ''}`} onClick={() => { setSide('buy'); if (protective) setType('market'); }}>Buy</button>
          <button className={`tp-sell ${effSide === 'sell' ? 'on' : ''}`} onClick={() => setSide('sell')} disabled={!pos} title={pos ? '' : `You don't own any ${symbol} yet`}>Sell</button>
        </div>

        {advanced && (
          <div className="tp-adv-type">
            <span className="tp-label">When</span>
            <div className="seg tp-types">
              {(['market', 'limit', 'stop_loss', 'take_profit'] as OrderType[]).map((t) => (
                <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)} disabled={(t === 'stop_loss' || t === 'take_profit') && !pos}>
                  {t === 'market' ? 'Now' : t === 'limit' ? 'Limit' : t === 'stop_loss' ? 'Stop' : 'Target'}
                </button>
              ))}
            </div>
            <span className="faint tp-type-note"><Term k={effType === 'market' ? 'market' : effType === 'limit' ? 'limit' : effType === 'stop_loss' ? 'stop' : 'target'}>{TYPE_LABEL[effType]}</Term></span>
            {effType !== 'market' && (
              <label className="tp-field">
                <span className="tp-label">{effType === 'limit' ? 'My price' : 'Trigger price'}</span>
                <input className="mono" inputMode="decimal" value={px} placeholder={fmtPrice(priceNum)} onChange={(e) => setPx(e.target.value)} />
              </label>
            )}
          </div>
        )}

        <label className="tp-field">
          <span className="tp-label">How much? <span className="faint">{effSide === 'buy' ? 'in dollars' : `in ${symbol}`}</span></span>
          <div className="tp-amount">
            {effSide === 'buy' && <span className="tp-cur">$</span>}
            <input ref={amountRef} className="mono" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && live && quantity > 0 && !overCash) { e.preventDefault(); submit(); } }} data-testid="order-amount" />
          </div>
        </label>
        <input type="range" className="tp-slider" min={0} max={100} step={1} value={Math.round(Math.max(0, Math.min(1, share)) * 100)}
          onChange={(e) => setPortion(Number(e.target.value) / 100)} disabled={effSide === 'sell' && !pos} aria-label="Share of available amount"
          style={{ ['--fill' as string]: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }} />
        <div className="tp-portions">
          {[0.25, 0.5, 1].map((f) => (
            <button key={f} className={`btn small ${Math.abs(share - f) < 0.005 ? 'on' : ''}`} onClick={() => setPortion(f)} disabled={effSide === 'sell' && !pos}>
              {f === 1 ? (effSide === 'buy' ? 'Max' : 'All') : `${f * 100}%`}
            </button>
          ))}
        </div>

        {advanced && effSide === 'buy' && effType === 'market' && (
          <div className="tp-protect">
            <label><input type="checkbox" checked={attachSl} onChange={(e) => setAttachSl(e.target.checked)} /> <Term k="stop">Stop-loss</Term> at</label>
            <span><input className="mono" value={slPct} onChange={(e) => setSlPct(e.target.value)} disabled={!attachSl} aria-label="Stop-loss percent" /> % below</span>
            <label><input type="checkbox" checked={attachTp} onChange={(e) => setAttachTp(e.target.checked)} /> <Term k="target">Take profit</Term> at</label>
            <span><input className="mono" value={tpPct} onChange={(e) => setTpPct(e.target.value)} disabled={!attachTp} aria-label="Take-profit percent" /> % above</span>
          </div>
        )}

        <div className={`tp-preview ${effSide} ${overCash ? 'over' : ''}`} data-testid="trade-preview" aria-live="polite">
          {preview}
          {est?.partial && <div className="warn">Only part of this order can fill: it is bigger than the {q.estimated ? 'estimated' : 'simulated'} liquidity.</div>}
          {q.estimated && <div className="faint tp-est" data-testid="estimated-note"><Term k="estimated">Prices are historical; spread, liquidity and slippage are estimated</Term>.{q.stale ? ' No recent trades: this is the last real price.' : ''}</div>}
        </div>

        {advanced && (
          <div className="oe-est mono tp-details">
            <div><span className="faint">Coins</span><span>{quantity > 0 ? fmtQty(est?.fillableQty ?? quantity) : '—'}</span></div>
            <div><span className="faint">Average price</span><span>{est ? fmtPrice(est.avgPrice) : fmtPrice(priceNum)}</span></div>
            <div><span className="faint"><Term k={effType === 'limit' ? 'maker' : 'taker'}>Fee ({effType === 'limit' ? 'maker' : 'taker'})</Term></span><span>{usd(fee)}</span></div>
            {est && <div><span className="faint"><Term k="spread">Spread</Term> + <Term k="slippage">slippage</Term></span><span>{est.slippageBps.toFixed(1)} bps</span></div>}
            <div><span className="faint">Bid / ask</span><span>{fmtPrice(q.bid)} / {fmtPrice(q.ask)}</span></div>
          </div>
        )}

        <button className={`btn oe-submit tp-submit ${said ? said.side : effSide} ${said ? (said.ok ? 'said-ok' : 'said-no') : ''}`} onClick={submit} disabled={!live || (!said && (quantity <= 0 || overCash))} data-testid="submit-order">
          {said
            ? <span className="tp-said" key={said.n}><i aria-hidden>{said.ok ? '✓' : '!'}</i>{said.text}</span>
            : <span className="tp-cta">{cta}</span>}
        </button>

        <button className="tp-adv-toggle" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} data-testid="advanced-toggle">
          {advanced ? '▾ Hide advanced options' : '▸ Advanced options'} <span className="faint">limit price, stop-loss, take profit, details</span>
        </button>
      </div>
    </section>
  );
}

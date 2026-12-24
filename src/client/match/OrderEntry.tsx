import { Coin } from '../components/Coin';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MatchView } from '../net/view';
import type { OrderType, Side } from '../../core/trading/types';
import { price as fmtPrice, qty as fmtQty, signedPct, signedUsd, upDown, usd } from '../format';
import { emitAudio } from '../audio/hooks';
import { Term } from '../components/Term';
import { RollNum } from './fx';
import { positionTag } from './tradeWords';
import { useCharge } from './useCharge';
import './hands.css';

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
  command?: OrderCommand | null; /** The player just sent an order from this panel, charged this far (0 = a tap). */ onSent?: (power: number) => void; reducedMotion?: boolean; advanced: boolean; setAdvanced: (v: boolean) => void;
}) {
  const acct = match.player.account;
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [boostPick, setBoostPick] = useState(1);
  const usual = acct.startingCapital / 10; // what a buy starts at: a tenth of the starting money
  const [typed, setAmount] = useState(String(usual)); // USD to open a trade, coin quantity to close one
  const [px, setPx] = useState('');
  const [attachSl, setAttachSl] = useState(false);
  const [slPct, setSlPct] = useState('2');
  const [attachTp, setAttachTp] = useState(false);
  const [tpPct, setTpPct] = useState('4');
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
  const protective = effType === 'stop_loss' || effType === 'take_profit' || effType === 'trailing_stop';
  const trailing = effType === 'trailing_stop';
  // Where shorts are on, the right-hand button is Down: it bets on a fall, or sells what you hold.
  const canShort = match.rules.short;
  const closeSide: Side = pos ? acct.closeSide(pos) : 'sell';
  const effSide: Side = protective ? closeSide : side;
  const short = pos ? !!pos.short : effSide === 'sell' && canShort;
  const opening = pos ? effSide !== closeSide : effSide === 'buy' || short;
  const boost = pos ? pos.boost ?? 1 : match.rules.boosts.includes(boostPick) ? boostPick : 1;
  /** Shorts and boosted trades have their own stake, preview and wipe-out price. */
  const margin = opening && (short || boost > 1);
  const fees = match.config.execution;
  const [busy, setBusy] = useState(false);
  const maxBuyUsd = margin ? Math.max(0, Math.min(acct.cash, boost > 1 ? acct.boostRoom() : Infinity)) : effType === 'limit' ? acct.cash / (1 + fees.makerFeeRate) : acct.maxBuyQuantity(symbol) * q.ask;
  /** Holding the big button puts in more. Everything in the panel shows the amount it has reached. */
  const { charge, bind } = useCharge({
    on: live && opening && effType === 'market' && !busy && Number(typed) > 0, base: Number(typed), max: Math.floor(maxBuyUsd * 100) / 100,
    key: `${symbol}:${effSide}:${boost}`, onRelease: (c) => submitRef.current(c.k),
  });
  const amount = charge ? String(charge.amount) : typed;
  useEffect(() => { if (charge?.full) emitAudio('order.submitted', { gain: 0.6 }); }, [charge?.full]);

  useEffect(() => { intent.current = newIntent(); }, [symbol, side, effType, amount, px, boost]);
  useEffect(() => { if (opening && !protective) lastBuy.current = typed; }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPx('');
    if (!opening) setAmount(pos ? String(+pos.quantity.toPrecision(10)) : '0');
    else setAmount(lastBuy.current ?? String(Math.min(usual, Math.floor(acct.cash))));
  }, [symbol, effSide, opening]); // eslint-disable-line react-hooks/exhaustive-deps
  // A position that is sold in full (or closed elsewhere) switches the panel back to Buy.
  const had = useRef<string | null>(null);
  useEffect(() => {
    const now = pos ? symbol : null;
    if (!pos && side === 'sell' && !protective && (!canShort || had.current === symbol)) setSide('buy');
    if (!pos && protective) setType('market');
    // These open at the current price only.
    if (margin && type === 'limit') setType('market');
    had.current = now;
  }, [pos, side, protective, symbol, canShort, margin, type]);

  const priceNum = Number(px) || (effType === 'take_profit' ? (short ? q.ask * 0.97 : q.bid * 1.03) : effType === 'stop_loss' ? (short ? q.ask * 1.02 : q.bid * 0.98) : effType === 'limit' ? (effSide === 'buy' ? q.bid : q.ask) : q.mid);
  const trailNum = Math.min(90, Math.max(0.1, Number(px) || 5));
  const openEst = margin && Number(amount) > 0 ? acct.estimateOpen(symbol, short, boost, Number(amount)) : null;
  const quantity = useMemo(() => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) return 0;
    if (openEst) return openEst.fillableQty;
    if (opening) return a / (effType === 'limit' ? priceNum : q.ask);
    return Math.min(a, pos?.quantity ?? 0);
  }, [amount, effSide, effType, priceNum, q.ask, pos?.quantity, version, opening, boost]); // eslint-disable-line react-hooks/exhaustive-deps

  const est = quantity > 0 && effType !== 'limit' ? openEst ?? (pos && !opening ? acct.estimateClose(pos, quantity) : acct.estimate(symbol, effSide, quantity)) : null;
  const fee = effType === 'limit' ? quantity * priceNum * fees.makerFeeRate : est?.fee ?? 0;
  const share = opening ? (maxBuyUsd > 0 ? Number(amount) / maxBuyUsd : 0) : pos ? quantity / pos.quantity : 0;

  const overCash = opening && Number(amount) > maxBuyUsd + 0.005;
  // "Max" stays the maximum while prices move, so a trade never gets refused for being a few cents over.
  const maxed = useRef(false);
  useEffect(() => { if (maxed.current && opening) setAmount(String(Math.max(0, Math.floor(maxBuyUsd * 100) / 100))); }, [maxBuyUsd, opening]);
  const setPortion = (f: number) => {
    maxed.current = f >= 1;
    if (opening) setAmount(String(Math.max(0, Math.floor(maxBuyUsd * f * 100) / 100)));
    else if (pos) setAmount(String(+(f >= 1 ? pos.quantity : pos.quantity * f).toPrecision(f >= 1 ? 10 : 6)));
  };

  const submit = (power = 0) => {
    if (busy || quantity <= 0 || overCash) return;
    setBusy(true);
    maxed.current = false;
    const all = !opening && pos && quantity >= pos.quantity * 0.99999;
    const req = {
      clientOrderId: intent.current, symbol, side: effSide, type: effType,
      quantity: all ? pos!.quantity : quantity,
      limitPrice: effType === 'limit' ? priceNum : undefined,
      ...(protective && !trailing ? { triggerPrice: priceNum } : {}), ...(trailing ? { trailPct: trailNum / 100 } : {}),
      ...(margin && short ? { short: true as const } : {}), ...(margin && boost > 1 ? { boost } : {}),
    };
    onSent?.(power);
    const res = match.submitOrder(req);
    if (!res.ok) {
      emitAudio('order.rejected');
      notify(res.error, 'error');
      say(false, 'Not placed');
    } else {
      emitAudio(res.fills.length ? 'order.filled' : 'order.submitted');
      const f = res.order;
      const did = opening ? (short ? 'Bet on a fall in' : 'Bought') : short ? 'Closed' : 'Sold';
      const msg = res.fills.length
        ? `${did} ${fmtQty(f.filledQty)} ${symbol} at ${fmtPrice(f.avgFillPrice)}${f.status === 'partially_filled' ? ' (only part could fill)' : ''}`
        : effType === 'limit' ? `Limit order placed: ${effSide} ${symbol} at ${fmtPrice(priceNum)}` : trailing ? `Trailing stop set for ${symbol}, ${trailNum}% behind the best price` : `${effType === 'stop_loss' ? 'Stop-loss' : 'Take profit'} set for ${symbol} at ${fmtPrice(priceNum)}`;
      say(true, res.fills.length ? (opening && short ? `Down on ${symbol}` : `${did} ${symbol}`) : effType === 'market' ? 'Order sent' : 'Order placed');
      // One message is enough: a full buy is labelled on the chart, and selling everything shows the finished trade's result.
      const told = opening ? !reducedMotion && f.status === 'filled' : !acct.position(symbol);
      if (!res.fills.length || !told) notify(msg + (f.reason && f.status === 'partially_filled' ? `. ${f.reason}` : ''));
      if (opening && effType === 'market' && res.fills.length) {
        emitAudio('trade.entry');
        // Keep the remembered amount spendable for the next buy.
        const mx = margin ? Math.min(acct.cash, boost > 1 ? acct.boostRoom() : Infinity) : acct.maxBuyQuantity(symbol) * match.market.quote(symbol).ask;
        if (Number(typed) > mx) { maxed.current = true; setAmount(String(Math.max(0, Math.floor(mx * 100) / 100))); }
        const now = acct.position(symbol);
        const held = now?.quantity ?? 0, out = short ? 'buy' as const : 'sell' as const, way = short ? -1 : 1;
        const bid = now ? acct.closePrice(now) : 0;
        if (advanced && attachSl && Number(slPct) > 0) {
          const r = match.submitOrder({ clientOrderId: newIntent(), symbol, side: out, type: 'stop_loss', quantity: held, triggerPrice: bid * (1 - way * Number(slPct) / 100) });
          if (!r.ok) notify(`Stop-loss not placed: ${r.error}`, 'error');
        }
        if (advanced && attachTp && Number(tpPct) > 0) {
          const r = match.submitOrder({ clientOrderId: newIntent(), symbol, side: out, type: 'take_profit', quantity: held, triggerPrice: bid * (1 + way * Number(tpPct) / 100) });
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
      if (!pos && !canShort) { notify(`You don't own any ${symbol} to sell.`, 'error'); return; }
      setSide('sell'); if (protective) setType('market');
    } else if (command.action === 'portion' && command.f) portionRef.current(command.f);
    else if (command.action === 'submit') {
      if (!live) notify(match.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.', 'error');
      else if (quantity <= 0) notify('Choose an amount first.', 'error');
      else if (overCash) notify(`Not enough cash. The most you can put in is about ${usd(Math.max(0, maxBuyUsd))}.`, 'error');
      else submitRef.current();
    }
  }, [command?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- preview sentence
  const preview = (() => {
    if (quantity <= 0) return !opening && !pos ? `You don't own any ${symbol} yet.` : 'Choose how much to trade.';
    const qtyTxt = `${fmtQty(est?.fillableQty ?? quantity)} ${symbol}`;
    if (effType === 'limit') {
      if (short) return `Waits until ${symbol} drops to ${fmtPrice(priceNum)}, then closes ${fmtQty(quantity)} ${symbol} of your bet on a fall.`;
      return effSide === 'buy'
        ? `Waits until ${symbol} drops to ${fmtPrice(priceNum)}, then buys ${qtyTxt} for about ${usd(quantity * priceNum)}. Fee about ${usd(fee)} if it fills.`
        : `Waits until ${symbol} rises to ${fmtPrice(priceNum)}, then sells ${qtyTxt} for about ${usd(quantity * priceNum)}. Fee about ${usd(fee)} if it fills.`;
    }
    if (trailing) return `Follows the best price ${trailNum}% behind it and closes your ${symbol} trade when the price turns back that far. Now at ${fmtPrice((short ? q.ask : q.bid) * (1 + (short ? 1 : -1) * trailNum / 100))}.`;
    if (short && protective) return `If the price ${(effType === 'stop_loss') ? 'rises' : 'falls'} to ${fmtPrice(priceNum)}, your bet on a fall closes automatically to ${effType === 'stop_loss' ? 'stop the loss growing' : 'lock in the gain'}.`;
    if (effType === 'stop_loss') return `If the price falls to ${fmtPrice(priceNum)}, sell ${qtyTxt} automatically to stop the loss growing.`;
    if (effType === 'take_profit') return `If the price rises to ${fmtPrice(priceNum)}, sell ${qtyTxt} automatically to lock in the gain.`;
    if (!est) return '';
    if (openEst) {
      if (overCash) return boost > 1 && acct.boostRoom() < acct.cash
        ? `At most ${Math.round(match.rules.boostShare * 100)}% of your money can be in boosted trades at once. You can put in about ${usd(maxBuyUsd)} more (press Max).`
        : `That's more cash than you have. The most you can put in is about ${usd(maxBuyUsd)} (press Max).`;
      const each = usd(openEst.stake * boost / 100, openEst.stake * boost >= 1000 ? 0 : 2);
      return <><span className="tp-each">Every 1% {symbol} {short ? 'falls' : 'rises'} makes you about <b>{each}</b>. Every 1% it {short ? 'rises' : 'falls'} costs you the same. </span>Fee about {usd(openEst.fee)}.
        <span className="tp-wipe"><Term k="wiped">Wiped out</Term> at <b className="mono">{fmtPrice(openEst.wipePrice)}</b> ({signedPct(openEst.wipePrice / q.mid - 1, boost >= 5 ? 1 : 0)}). You can lose {usd(openEst.total)} at most.</span></>;
    }
    if (opening) {
      if (overCash) return `That's more than you can spend. The most you can buy right now is about ${usd(Math.max(0, maxBuyUsd))} (press Max).`;
      return `You'll buy about ${qtyTxt} for ${usd(est.notional)}. Fee about ${usd(est.fee)}. You'd have ${usd(Math.max(0, acct.cash - est.total))} cash left.`;
    }
    const part = pos ? est.fillableQty / pos.quantity : 0;
    const cost = pos ? pos.costBasis * part : 0;
    const pnl = est.total - cost;
    if (pos?.base !== undefined) return `Closes ${part > 0.9999 ? 'your whole' : `${Math.round(part * 100)}% of your`} ${symbol} trade. You get back about ${usd(est.total)} after a ${usd(est.fee)} fee. That's ${signedUsd(pnl)} (${signedPct(cost ? pnl / cost : 0, 1)}) on what you put in.`;
    return `You'll sell ${qtyTxt}${part > 0.9999 ? ' (all of it)' : ''} for about ${usd(est.total)} after a ${usd(est.fee)} fee. That's ${signedUsd(pnl)} (${upDown(cost ? pnl / cost : 0, 1)}) on what you paid.`;
  })();

  const disabledWhy = !live ? (match.phase === 'prep' ? 'Trading opens after preparation' : 'Match ended') : null;
  const cta = disabledWhy ?? (effType === 'market'
    ? margin ? `${short ? 'Down' : 'Up'}${boost > 1 ? ` ${boost}x` : ''}: ${Number(amount) > 0 ? `${usd(Number(amount), Number(amount) >= 100 ? 0 : 2)} on ` : ''}${symbol}`
    : opening ? `Buy ${Number(amount) > 0 ? usd(Number(amount), Number(amount) >= 100 ? 0 : 2) + ' of ' : ''}${symbol}` : pos?.base !== undefined ? `Close ${share > 0.9999 ? 'all ' : ''}${symbol}` : `Sell ${share > 0.9999 ? 'all ' : ''}${symbol}`
    : effType === 'limit' ? `Place limit ${opening ? 'buy' : 'close'}` : `Set ${trailing ? 'trailing stop' : effType === 'stop_loss' ? 'stop-loss' : 'take profit'}`);
  const fresh = canShort && !pos;
  /** What the "If it moves" table is worked out from: the money going into a trade that opens now. */
  const payout = opening && effType === 'market' && !overCash && Number(amount) > 0 ? Number(amount) : 0;

  return (
    <section className="panel order-entry trade-panel" aria-label="Trade" data-tour="trade">
      <div className="tp-head">
        <Coin symbol={symbol} size={40} />
        <div className="tp-what"><div className="tp-sym">{symbol} <span className="faint">{asset?.name}</span></div>
          <RollNum key={symbol} value={q.mid} format={fmtPrice} disabled={reducedMotion} className="tp-px mono" /></div>
        <div className="tp-hold faint">{pos ? positionTag(pos) ? <><b>{positionTag(pos)}</b> with <b className="mono">{usd(pos.costBasis, 0)}</b></> : <>You own <b className="mono">{fmtQty(pos.quantity)}</b></> : <>You own none</>}<br /><Term k="cash">Cash</Term> <b className="mono">{usd(acct.cash)}</b></div>
      </div>

      <div className="tp-body">
        <div className={`tp-side ${effSide}`}>
          <button className={`tp-buy ${effSide === 'buy' ? 'on' : ''}`} onClick={() => { setSide('buy'); if (protective) setType('market'); }} data-testid="side-buy">{fresh ? <>Up<small>buy it</small></> : pos?.short ? 'Close' : pos && canShort ? 'Add' : 'Buy'}</button>
          <button className={`tp-sell ${effSide === 'sell' ? 'on' : ''}`} onClick={() => { setSide('sell'); if (protective) setType('market'); }} disabled={!pos && !canShort} title={pos || canShort ? '' : `You don't own any ${symbol} yet`} data-testid="side-sell">{fresh ? <>Down<small>bet on a fall</small></> : pos?.short ? 'Add' : pos?.boost ? 'Close' : 'Sell'}</button>
        </div>

        {opening && match.rules.boosts.length > 0 && (effType === 'market' || boost > 1) && (
          <div className="tp-boost" role="radiogroup" aria-label="Boost">
            <span className="tp-label"><Term k="boost">Boost</Term></span>
            <div className="seg">
              {[1, ...match.rules.boosts].map((b) => (
                <button key={b} role="radio" aria-checked={boost === b} className={boost === b ? 'on' : ''} disabled={!!pos && boost !== b} onClick={() => setBoostPick(b)} data-testid={`boost-${b}`}
                  title={pos && boost !== b ? 'Add to a trade at the boost it already has, or close it first' : ''}>{b === 1 ? 'Off' : `${b}x`}</button>
              ))}
            </div>
          </div>
        )}

        {advanced && (
          <div className="tp-adv-type">
            <span className="tp-label">When</span>
            <div className="seg tp-types">
              {(['market', 'limit', 'stop_loss', 'take_profit', ...(match.trailing ? ['trailing_stop'] : [])] as OrderType[]).map((t) => (
                <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)} disabled={t === 'limit' ? margin : t !== 'market' && !pos}>
                  {t === 'market' ? 'Now' : t === 'limit' ? 'Limit' : t === 'stop_loss' ? 'Stop' : t === 'take_profit' ? 'Target' : 'Trail'}
                </button>
              ))}
            </div>
            <span className="faint tp-type-note"><Term k={effType === 'market' ? 'market' : effType === 'limit' ? 'limit' : effType === 'stop_loss' ? 'stop' : trailing ? 'trail' : 'target'}>{TYPE_LABEL[effType]}</Term></span>
            {effType !== 'market' && (
              <label className="tp-field">
                <span className="tp-label">{effType === 'limit' ? 'My price' : trailing ? 'Percent behind the best price' : 'Trigger price'}</span>
                <input className="mono" inputMode="decimal" value={px} placeholder={trailing ? String(trailNum) : fmtPrice(priceNum)} onChange={(e) => setPx(e.target.value)} />
              </label>
            )}
          </div>
        )}

        <label className="tp-field">
          <span className="tp-label">How much? <span className="faint">{opening ? 'in dollars' : `in ${symbol}`}</span></span>
          <div className="tp-amount">
            {opening && <span className="tp-cur">$</span>}
            <input ref={amountRef} className="mono" inputMode="decimal" value={amount} onChange={(e) => { maxed.current = false; setAmount(e.target.value); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && live && quantity > 0 && !overCash) { e.preventDefault(); if (!e.repeat) submit(); } }} data-testid="order-amount" />
          </div>
        </label>
        <input type="range" className="tp-slider" min={0} max={100} step={1} value={Math.round(Math.max(0, Math.min(1, share)) * 100)}
          onChange={(e) => setPortion(Number(e.target.value) / 100)} disabled={!opening && !pos} aria-label="Share of available amount"
          style={{ ['--fill' as string]: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }} />
        <div className="tp-portions">
          {[0.25, 0.5, 1].map((f) => (
            <button key={f} className={`btn small ${Math.abs(share - f) < 0.005 ? 'on' : ''}`} onClick={() => setPortion(f)} disabled={!opening && !pos}>
              {f === 1 ? (opening ? 'Max' : 'All') : `${f * 100}%`}
            </button>
          ))}
        </div>

        {advanced && opening && effType === 'market' && (
          <div className="tp-protect">
            <label><input type="checkbox" checked={attachSl} onChange={(e) => setAttachSl(e.target.checked)} /> <Term k="stop">Stop-loss</Term> at</label>
            <span><input className="mono" value={slPct} onChange={(e) => setSlPct(e.target.value)} disabled={!attachSl} aria-label="Stop-loss percent" /> % {short ? 'above' : 'below'}</span>
            <label><input type="checkbox" checked={attachTp} onChange={(e) => setAttachTp(e.target.checked)} /> <Term k="target">Take profit</Term> at</label>
            <span><input className="mono" value={tpPct} onChange={(e) => setTpPct(e.target.value)} disabled={!attachTp} aria-label="Take-profit percent" /> % {short ? 'below' : 'above'}</span>
          </div>
        )}

        <div className={`tp-preview ${effSide} ${overCash ? 'over' : ''}`} data-testid="trade-preview" aria-live="polite">
          {preview}
          {est?.partial && <div className="warn">Only part of this order can fill: it is bigger than the {q.estimated ? 'estimated' : 'simulated'} liquidity.</div>}
          {q.estimated && <div className="faint tp-est" data-testid="estimated-note"><Term k="estimated">Prices are historical; spread, liquidity and slippage are estimated</Term>.{q.stale ? ' No recent trades: this is the last real price.' : ''}</div>}
        </div>

        {payout > 0 && !advanced && (
          <div className="tp-pay" data-testid="payout">
            <span className="tp-label">If {symbol} moves <span className="faint">before fees</span></span>
            <div className="tp-pay-row">{[-0.05, -0.02, 0.02, 0.05].map((mv) => {
              const won = Math.max(-1, mv * boost * (short ? -1 : 1)) * payout;
              return <div key={mv} className={won > 0 ? 'win' : 'lose'}><span>{mv > 0 ? '+' : '−'}{Math.abs(mv * 100)}%</span><b className="mono">{won > 0 ? '+' : '−'}{usd(Math.abs(won), Math.abs(won) >= 100 ? 0 : 2)}</b></div>;
            })}</div>
          </div>
        )}

        {advanced && (
          <div className="oe-est mono tp-details">
            <div><span className="faint">Coins</span><span>{quantity > 0 ? fmtQty(est?.fillableQty ?? quantity) : '—'}</span></div>
            <div><span className="faint">Average price</span><span>{est ? fmtPrice(est.avgPrice) : fmtPrice(priceNum)}</span></div>
            <div><span className="faint"><Term k={effType === 'limit' ? 'maker' : 'taker'}>Fee ({effType === 'limit' ? 'maker' : 'taker'})</Term></span><span>{usd(fee)}</span></div>
            {est && <div><span className="faint"><Term k="spread">Spread</Term> + <Term k="slippage">slippage</Term></span><span>{est.slippageBps.toFixed(1)} bps</span></div>}
            <div><span className="faint">Bid / ask</span><span>{fmtPrice(q.bid)} / {fmtPrice(q.ask)}</span></div>
          </div>
        )}

        <div className={`tp-fire ${effSide} ${charge ? 'charging' : ''} ${charge?.full ? 'full' : ''} ${charge?.away ? 'away' : ''}`} style={charge ? { ['--k' as string]: charge.k } : undefined}>
          {charge && !charge.away && !reducedMotion && <span className="tp-pull" aria-hidden>{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 137.5}deg`, ['--d' as string]: `${(i % 8) * -0.09}s` }} />)}</span>}
          <button className={`btn oe-submit tp-submit ${said ? said.side : effSide} ${said ? (said.ok ? 'said-ok' : 'said-no') : ''}`} {...bind} onClick={() => submit()} disabled={!live || (!said && (quantity <= 0 || overCash))} data-testid="submit-order">
            {charge && <span className="tp-power" aria-hidden><i /><u /><u /><u />{!charge.away && <em>{cta}</em>}</span>}
            {said
              ? <span className="tp-said" key={said.n}><i aria-hidden>{said.ok ? '✓' : '!'}</i>{said.text}</span>
              : <span className="tp-cta">{charge?.away ? 'Let go to cancel' : cta}</span>}
          </button>
          {opening && effType === 'market' && live && Number(amount) > 0 && <small className="tp-hint">{charge ? (charge.away ? 'Nothing goes in' : charge.full ? 'Everything you can put in' : `Let go to ${short ? 'bet on the fall' : 'buy'}`) : `Tap to ${short ? 'bet' : 'buy'}. Hold to put in more.`}</small>}
        </div>

        <button className="tp-adv-toggle" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} data-testid="advanced-toggle">
          <b>{advanced ? 'Hide advanced options' : 'Advanced options'}</b><span className="faint">limits, stops, targets</span>
        </button>
      </div>
    </section>
  );
}

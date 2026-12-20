import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CandleChart, type ChartIndicators, type ChartMarker } from '../match/Chart';
import { NullMark } from '../components/Logo';
import { price as fmtPrice, qty as fmtQty, signedPct, signedUsd, simTime, usd } from '../format';
import { AUTOPILOT_MODELS, AUTOPILOT_ORDER, type AutopilotModelKey } from '../../core/match/autopilot';
import { devBridge, LIVE_PHRASE, type DevOrder, type DevStatus, type Kline, type Limits, type Venue } from '../dev/devApi';
import { LiveMarket, LivePilot } from '../dev/LiveMarket';
import { loadDevMemories, saveDevMemories } from '../state/local';
import { describeMemory, type ModelMemory } from '../../core/match/edge';
import type { Fill } from '../../core/trading/types';
import './devtrading.css';

/**
 * 0.3.22 DEVELOPER TAB: real trading on Binance, for the developer only. Same layout as a match (coins, chart, trade
 * panel, tabs underneath), in its own amber colours so it is never mistaken for the game. Everything that touches money
 * runs in the main process behind the risk guard; this screen only asks.
 */
type Toast = { id: number; text: string; error?: boolean };
type Confirm = { summary: string; token: string; venue: Venue; source: 'manual' | 'autopilot'; after?: (filledQty: number) => void };
type Tab = 'coins' | 'orders' | 'history' | 'autopilot';
const VENUE_LABEL: Record<Venue, string> = { paper: 'Paper', testnet: 'Testnet', live: 'LIVE' };
const VENUE_NOTE: Record<Venue, string> = {
  paper: 'Simulated $1,000 at real Binance prices. No exchange account is used.',
  testnet: 'Orders go to the Binance Spot Testnet with fake money. Testnet prices are not the real market.',
  live: 'REAL MONEY. Orders go to your Binance account.',
};
export const AUTOPILOT_WARNING = 'In testing, NULL\'s Autopilot models did not reliably make a profit on real market history once fees were counted. Treat them as experiments, not as a way to make money.';

const newId = () => `nd${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function DevTradingScreen({ onExit, reducedMotion }: { onExit: () => void; reducedMotion: boolean }) {
  const dev = devBridge()!;
  const [st, setSt] = useState<DevStatus | null>(null);
  const [symbol, setSymbol] = useState('BTC');
  const [tf, setTf] = useState<60 | 300 | 900>(60);
  const [klines, setKlines] = useState<Kline[]>([]);
  const [tab, setTab] = useState<Tab>('coins');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [safety, setSafety] = useState(false);
  const [picking, setPicking] = useState(false);
  const [find, setFind] = useState('');
  const [arming, setArming] = useState<null | { kind: 'venue' } | { kind: 'model'; model: string }>(null);
  const toastId = useRef(0);
  const notify = useCallback((text: string, error = false) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, error }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 6000 : 3500);
  }, []);

  useEffect(() => {
    let off = () => {};
    void dev.open().then((s) => { setSt(s); off = dev.onUpdate(setSt); });
    return () => { off(); void dev.close(); };
  }, [dev]);

  // Chart: Binance candles for the chosen coin, refreshed every 20 s; the last candle follows the live price between.
  useEffect(() => {
    let alive = true;
    const iv = tf === 60 ? '1m' : tf === 300 ? '5m' : '15m';
    const load = () => dev.klines(symbol, iv).then((k) => { if (alive) setKlines(k); }).catch(() => undefined);
    void load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, [dev, symbol, tf, st?.venue, st?.watch.join()]);

  // ---------------------------------------------------------------- Autopilot (paper-only unless switched on)
  const market = useRef<LiveMarket | null>(null);
  const pilots = useRef(new Map<string, LivePilot>());
  const [, setPilotTick] = useState(0);
  const mirror = useRef(new Map<string, Map<string, number>>()); // model -> coin -> quantity it bought on the exchange
  const stRef = useRef(st); stRef.current = st;
  // The coins with live prices right now. A changed coin list rebuilds the market (0.3.25), restarting any running
  // models on fresh paper accounts; what they learned is saved first and carried over.
  const marketSyms = st?.unlocked ? st.watch.filter((s) => st.quotes[s]) : [];
  const marketKey = marketSyms.join();
  const builtKey = useRef('');
  useEffect(() => {
    if (!marketSyms.length || builtKey.current === marketKey) return;
    builtKey.current = marketKey;
    const running = [...pilots.current.keys()] as AutopilotModelKey[];
    if (running.length) saveLearning();
    pilots.current.clear();
    const vols = Object.fromEntries(marketSyms.map((s) => [s, st?.stats[s]?.volume24h ?? 0]));
    const m = new LiveMarket(marketSyms, vols);
    market.current = m;
    void seedAll(marketSyms, (s) => dev.klines(s, '1m')).then((all) => {
      if (market.current !== m) return; // the list changed again meanwhile
      m.seed(all);
      for (const k of running) startPilot(k, m);
      setPilotTick((n) => n + 1);
    });
  }, [dev, marketKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = market.current;
    if (!m || !m.ready || !st) return;
    if (m.push(st.quotes, st.stats, st.updatedAt)) {
      for (const p of pilots.current.values()) p.step();
      if (m.tickIndex % 60 === 0) saveLearning(); // every 5 minutes
      setPilotTick((n) => n + 1);
    }
  }, [st?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // 0.3.24: keep what the models learn on live prices across restarts.
  const saveLearning = useCallback((only?: string) => {
    const out: Record<string, ModelMemory> = {};
    for (const [k, p] of pilots.current) { if (only && k !== only) continue; const mem = p.learned(); if (mem) out[k] = mem; }
    saveDevMemories(out);
  }, []);
  useEffect(() => {
    const onExit = () => saveLearning();
    window.addEventListener('beforeunload', onExit);
    return () => { window.removeEventListener('beforeunload', onExit); saveLearning(); };
  }, [saveLearning]);

  const forward = useCallback(async (model: string, f: Fill) => {
    const s = stRef.current;
    if (!s || !s.autopilotToExchange.includes(model) || s.venue === 'paper') return;
    const held = mirror.current.get(model) ?? new Map<string, number>();
    mirror.current.set(model, held);
    let order: DevOrder;
    if (f.side === 'buy') order = { symbol: f.symbol, side: 'buy', type: 'market', quoteUsd: Math.min(f.price * f.quantity, s.limits.maxOrderUsd), source: 'autopilot', model, clientId: newId() };
    else {
      const have = held.get(f.symbol) ?? 0;
      const p = pilots.current.get(model)?.account.position(f.symbol);
      const share = p ? f.quantity / (p.quantity + f.quantity) : 1; // part of the model's position it just sold
      const q = have * share;
      if (!(q > 0)) return;
      order = { symbol: f.symbol, side: 'sell', type: 'market', quantity: q, source: 'autopilot', model, clientId: newId() };
    }
    const pv = await dev.preview(order);
    if (!pv.ok) { notify(`${model}: not sent to Binance. ${pv.message}`, true); return; }
    const after = (filled: number) => { held.set(f.symbol, Math.max(0, (held.get(f.symbol) ?? 0) + (f.side === 'buy' ? filled : -filled))); };
    if (s.limits.confirmEachOrder || pv.venue === 'live') { setConfirm({ summary: `${AUTOPILOT_MODELS[model as AutopilotModelKey]?.label ?? model} wants to: ${pv.summary}`, token: pv.token, venue: pv.venue, source: 'autopilot', after }); return; }
    const r = await dev.place({ token: pv.token });
    if (r.ok) after(r.order.filledQty);
    notify(`${model}: ${r.message}`, !r.ok);
  }, [dev, notify]);

  const togglePilot = (k: AutopilotModelKey) => {
    const m = market.current;
    if (!m?.ready) { notify('Prices are still loading.'); return; }
    if (pilots.current.has(k)) { saveLearning(k); pilots.current.delete(k); if (st?.autopilotToExchange.includes(k)) void dev.setAutopilot(k, false); }
    else startPilot(k, m);
    setPilotTick((n) => n + 1);
  };
  function startPilot(k: AutopilotModelKey, m: LiveMarket) {
    const p = new LivePilot(k, { model: k, memory: loadDevMemories()[k] }, m);
    p.onFill = (f) => void forward(k, f);
    pilots.current.set(k, p);
  }

  // ---------------------------------------------------------------- orders
  const send = async (order: DevOrder) => {
    const pv = await dev.preview(order);
    if (!pv.ok) { notify(pv.message, true); return; }
    if (st?.limits.confirmEachOrder || pv.venue === 'live') { setConfirm({ summary: pv.summary, token: pv.token, venue: pv.venue, source: 'manual' }); return; }
    const r = await dev.place({ token: pv.token });
    notify(r.message, !r.ok);
  };
  const doConfirm = async () => {
    if (!confirm) return;
    const c = confirm; setConfirm(null);
    const r = await dev.place({ token: c.token });
    if (r.ok) c.after?.(r.order.filledQty);
    notify(r.message, !r.ok);
  };

  if (!st) return <div className="match devtrade"><div className="dev-loading">Opening the Developer tab…</div></div>;
  if (!st.unlocked) return (
    <div className="match devtrade"><div className="dev-loading"><h2>Developer access is not unlocked on this PC</h2><p className="dim">Sign in with the developer account on the official server.</p><button className="btn" onClick={onExit}>Back</button></div></div>
  );

  const q = st.quotes[symbol];
  const bal = (a: string) => st.balances.find((b) => b.asset === a);
  const usdt = bal('USDT')?.free ?? 0;
  const holding = bal(symbol);
  const live = st.venue === 'live';
  const candles = klines.map((k) => ({ ...k, volume: k.volume * k.close }));
  if (candles.length && q) { const c = candles[candles.length - 1]; const mid = (q.bid + q.ask) / 2; c.close = mid; c.high = Math.max(c.high, mid); c.low = Math.min(c.low, mid); }
  const markers: ChartMarker[] = [...st.recent].filter((o) => o.symbol === symbol && o.filledQty > 0).map((o) => ({ id: o.id, time: o.time, kind: o.side === 'buy' ? 'entry' : 'exit', price: o.price, quantity: o.filledQty, reason: 'order' }));
  const loss = Math.max(0, -st.dayPnlUsd);

  return (
    <div className={`match devtrade venue-${st.venue} ${st.kill.on ? 'killed' : ''}`} data-testid="dev-screen">
      <header className="m-top">
        <div className="m-brand"><NullMark size={24} /><span className="dev-badge">DEVELOPER</span><span className="dev-sub">Real trading · Binance Spot</span></div>
        <div className="seg dev-venue" role="radiogroup" aria-label="Trading mode" data-testid="dev-venue">
          {(['paper', 'testnet', 'live'] as Venue[]).map((v) => (
            <button key={v} className={`${st.venue === v ? 'on' : ''} v-${v}`} onClick={async () => {
              if (v === st.venue) return;
              if (v === 'live') { setArming({ kind: 'venue' }); return; }
              const r = await dev.setVenue(v); notify(r.message, !r.ok);
            }}>{VENUE_LABEL[v]}</button>
          ))}
        </div>
        <div className="m-score">
          <div className="m-stat big"><span className="caps">{live ? 'Account value' : st.venue === 'testnet' ? 'Testnet value' : 'Paper value'}</span><span className="mono">{usd(st.equityUsd)}</span></div>
          <div className="m-stat big"><span className="caps">Today (trades here)</span><span className={`mono ${st.dayPnlUsd > 0 ? 'up' : st.dayPnlUsd < 0 ? 'down' : ''}`}>{signedUsd(st.dayPnlUsd)}</span></div>
          <div className="m-stat"><span className="caps">Daily loss limit</span>
            <span className="dev-meter" title={`Buying stops for the rest of the UTC day once today's loss reaches ${usd(st.limits.dailyLossUsd)}`}><i style={{ width: `${Math.min(100, (loss / st.limits.dailyLossUsd) * 100)}%` }} /></span>
            <span className="mono faint">{usd(loss)} of {usd(st.limits.dailyLossUsd)}</span></div>
        </div>
        <div className="m-tools">
          <button className="btn small ghost" onClick={() => setSafety(true)} data-testid="dev-safety">Safety &amp; keys</button>
          <button className={`btn small dev-kill ${st.kill.on ? 'on' : ''}`} data-testid="dev-kill" onClick={() => void dev.setKill(!st.kill.on)} title={st.kill.on ? 'Trading is stopped. Click to allow trading again.' : 'Cancel every open order and stop all trading, including Autopilot'}>
            {st.kill.on ? 'Kill switch ON · resume' : 'KILL SWITCH'}
          </button>
          <button className="btn small ghost" onClick={onExit}>Exit</button>
        </div>
      </header>

      <div className={`dev-banner venue-${st.venue}`} data-testid="dev-banner">
        <b>{VENUE_LABEL[st.venue]}</b> {VENUE_NOTE[st.venue]}
        {st.kill.on && <> · <b>Kill switch on:</b> no orders are sent.</>}
        {st.dailyLimitHit && !st.kill.on && <> · <b>Daily loss limit reached:</b> buying is off until 00:00 UTC.</>}
        {st.error && <span className="dev-err"> · {st.error}</span>}
      </div>

      <aside className="m-left">
        <section className="panel discover">
          <div className="panel-h"><h3>Coins</h3><span className="faint">{st.watch.length} vs USDT · {st.marketSource}</span>
            <button className="btn small" onClick={() => setPicking(true)} data-testid="dev-coins-edit">Choose coins</button></div>
          {st.watch.length > 12 && <input className="dev-coin-search" placeholder="Find a coin" value={find} onChange={(e) => setFind(e.target.value.toUpperCase())} data-testid="dev-coin-search" />}
          <div className="asset-list">
            {st.watch.filter((s) => !find || s.includes(find)).map((s) => {
              const x = st.quotes[s]; const ch = st.stats[s]?.change24h ?? 0;
              return (
                <div key={s} className={`asset-row ${s === symbol ? 'on' : ''} ${bal(s) ? 'held' : ''}`} onClick={() => setSymbol(s)}>
                  <span aria-hidden />
                  <div className="asset-id"><b>{s}</b><span className="faint">{bal(s) ? `${fmtQty((bal(s)!.free + bal(s)!.locked))} held` : ''}</span></div>
                  <div className="asset-px mono">{x ? fmtPrice((x.bid + x.ask) / 2) : '…'}</div>
                  <div className={`asset-ch mono ${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}`}>{signedPct(ch)}</div>
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      <main className="m-center panel">
        <div className="chart-bar">
          <div className="chart-sym"><b>{symbol}</b> <span className="faint">/ USDT</span></div>
          <div className="mono chart-px">{q ? fmtPrice((q.bid + q.ask) / 2) : '…'} <span className="faint">bid {q ? fmtPrice(q.bid) : '…'} · ask {q ? fmtPrice(q.ask) : '…'}</span></div>
          <div className="chart-tools"><div className="seg">{([60, 300, 900] as const).map((t) => <button key={t} className={tf === t ? 'on' : ''} onClick={() => setTf(t)}>{t / 60} min</button>)}</div></div>
        </div>
        <CandleChart candles={candles} timeframeSec={tf} indicators={IND} markers={markers} headlines={[]} sessionOpen={candles[0]?.time ?? 0} reducedMotion={reducedMotion} themeKey="dev" />
      </main>

      <aside className="m-right">
        <DevOrderPanel st={st} symbol={symbol} usdt={usdt} holding={holding ? holding.free : 0} onSend={send} />
        <div className="panel dev-ap-card">
          <div className="ap-card-h"><span className="caps">Autopilot</span><b>{pilots.current.size ? [...pilots.current.keys()].map((k) => AUTOPILOT_MODELS[k as AutopilotModelKey].label).join(', ') : 'Off'}</b>
            <button className="btn ghost sm" onClick={() => setTab('autopilot')}>Open</button></div>
          <p className="faint">Paper-only until you send a model's trades to Binance yourself.</p>
        </div>
      </aside>

      <section className="m-bottom panel">
        <div className="tabs">
          <button className={tab === 'coins' ? 'on' : ''} onClick={() => setTab('coins')}>Balances <span className="tab-n">{st.balances.length}</span></button>
          <button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>Waiting orders <span className="tab-n">{st.openOrders.length}</span></button>
          <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Orders this session <span className="tab-n">{st.recent.length}</span></button>
          <button className={tab === 'autopilot' ? 'on' : ''} onClick={() => setTab('autopilot')} data-testid="dev-autopilot-tab">Autopilot {pilots.current.size > 0 && <span className="tab-n new">{pilots.current.size} on</span>}</button>
        </div>
        <div className="tab-body">
          {tab === 'coins' && (
            <table className="grid"><thead><tr><th>Asset</th><th>Free</th><th>In orders</th><th>Worth (USDT)</th><th /></tr></thead><tbody>
              {st.balances.map((b) => (
                <tr key={b.asset}><td><b>{b.asset}</b></td><td className="mono">{fmtQty(b.free)}</td><td className="mono">{fmtQty(b.locked)}</td><td className="mono">{usd(b.usd)}</td>
                  <td>{b.asset !== 'USDT' && st.quotes[b.asset] && b.free > 0 && <button className="btn small" onClick={() => void send({ symbol: b.asset, side: 'sell', type: 'market', quantity: b.free, source: 'manual', clientId: newId() })}>Sell all</button>}</td></tr>
              ))}
              {!st.balances.length && <tr><td colSpan={5} className="faint">{st.venue === 'paper' ? 'Paper account is empty.' : 'No balances yet (or the account is still loading).'}</td></tr>}
            </tbody></table>
          )}
          {tab === 'orders' && (
            <table className="grid"><thead><tr><th>Coin</th><th>Side</th><th>Kind</th><th>Amount</th><th>Filled</th><th>Price</th><th /></tr></thead><tbody>
              {st.openOrders.map((o) => (
                <tr key={o.id}><td><b>{o.symbol}</b></td><td>{o.side}</td><td>{o.type}</td><td className="mono">{fmtQty(o.qty)}</td><td className="mono">{fmtQty(o.filledQty)}</td><td className="mono">{fmtPrice(o.price)}</td>
                  <td><button className="btn small" onClick={() => void dev.cancel(o.id).then((ok) => notify(ok ? 'Order cancelled.' : 'Could not cancel that order.', !ok))}>Cancel</button></td></tr>
              ))}
              {!st.openOrders.length && <tr><td colSpan={7} className="faint">No waiting orders.</td></tr>}
            </tbody></table>
          )}
          {tab === 'history' && (
            <table className="grid"><thead><tr><th>Time (UTC)</th><th>Coin</th><th>Side</th><th>Status</th><th>Filled</th><th>Avg price</th><th>USDT</th><th>By</th></tr></thead><tbody>
              {st.recent.map((o) => (
                <tr key={o.id}><td className="mono">{simTime(o.time)}</td><td><b>{o.symbol}</b></td><td>{o.side}</td><td>{o.status}</td><td className="mono">{fmtQty(o.filledQty)}</td><td className="mono">{fmtPrice(o.price)}</td><td className="mono">{usd(o.quoteQty)}</td><td className="faint">{o.source ?? ''}</td></tr>
              ))}
              {!st.recent.length && <tr><td colSpan={8} className="faint">No orders yet this session.</td></tr>}
            </tbody></table>
          )}
          {tab === 'autopilot' && (
            <div className="dev-ap" data-testid="dev-autopilot">
              <p className="dev-warn" data-testid="dev-autopilot-warning"><b>Read this first.</b> {AUTOPILOT_WARNING}</p>
              <div className="dev-ap-models">
                {AUTOPILOT_ORDER.map((k) => {
                  const p = pilots.current.get(k);
                  const toEx = st.autopilotToExchange.includes(k);
                  const eq = p ? p.account.equity() : 0;
                  return (
                    <div key={k} className={`dev-ap-model ${p ? 'on' : ''} ${toEx ? 'to-ex' : ''}`}>
                      <div className="dev-ap-h"><b>{AUTOPILOT_MODELS[k].label}</b>
                        <button className={`btn small ${p ? 'primary' : ''}`} onClick={() => togglePilot(k)} data-testid={`dev-ap-${k}`}>{p ? 'Stop' : 'Run on paper'}</button></div>
                      {p && <div className="mono">Paper {usd(eq)} <span className={eq > 1000 ? 'up' : eq < 1000 ? 'down' : ''}>({signedUsd(eq - 1000)})</span> · {p.account.trades.length} trades</div>}
                      {p && (
                        <label className="dev-ap-ex" title={st.venue === 'paper' ? 'Switch to Testnet or Live first' : undefined}>
                          <input type="checkbox" checked={toEx} disabled={st.venue === 'paper' || st.kill.on} onChange={async (e) => {
                            if (!e.target.checked) { const r = await dev.setAutopilot(k, false); notify(r.message, !r.ok); return; }
                            if (live) { setArming({ kind: 'model', model: k }); return; }
                            const r = await dev.setAutopilot(k, true); notify(r.message, !r.ok);
                          }} /> Send its trades to Binance ({st.venue === 'paper' ? 'testnet or live only' : VENUE_LABEL[st.venue]})
                        </label>
                      )}
                      {p && <div className="dev-ap-last faint">{p.thoughts[p.thoughts.length - 1]?.text ?? 'Watching the market…'}</div>}
                      <DevLearned mem={p ? p.learned() : loadDevMemories()[k]} />
                    </div>
                  );
                })}
              </div>
              <p className="faint">Each model trades its own $1,000 of paper money on live Binance prices (history before you opened this tab comes from 1-minute candles). With "Send its trades to Binance" on, each of its buys is copied as a market order of up to your order cap, and its sells sell what it bought there, all through your limits, kill switch and confirmations. Switching mode, the kill switch or the daily limit puts every model back to paper-only.</p>
            </div>
          )}
        </div>
      </section>

      {confirm && (
        <div className="dev-modal" role="dialog" aria-modal="true" data-testid="dev-confirm">
          <div className={`dev-modal-box venue-${confirm.venue}`}>
            <div className="caps">{confirm.venue === 'live' ? 'Real money order' : 'Confirm order'}</div>
            <h2>{confirm.summary}</h2>
            {confirm.venue === 'live' && <p className="dev-warn">This spends real money on your Binance account. Market orders fill at whatever price is available.</p>}
            <div className="dev-modal-row"><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" onClick={() => void doConfirm()} data-testid="dev-confirm-yes">Confirm</button></div>
          </div>
        </div>
      )}
      {arming && <ArmLive kind={arming.kind} onCancel={() => setArming(null)} onArm={async (phrase) => {
        const r = arming.kind === 'venue' ? await dev.setVenue('live', phrase) : await dev.setAutopilot(arming.model, true, phrase);
        notify(r.message, !r.ok); if (r.ok) setArming(null);
      }} />}
      {picking && <CoinPicker current={st.watch} top={(n) => dev.topCoins(n)} onClose={() => setPicking(false)} onSave={async (list) => {
        await dev.setWatch(list); setPicking(false); setFind('');
        notify(`Now watching ${Math.min(list.length, MAX_WATCH)} coins.${pilots.current.size ? ' Running models restart on fresh paper money; what they learned is kept.' : ''}`);
      }} />}
      {safety && <SafetyPanel st={st} onClose={() => setSafety(false)} notify={notify} />}
      <div className="toast-stack">{toasts.map((t) => <div key={t.id} className={`toast ${t.error ? 'error' : ''}`}>{t.text}</div>)}</div>
    </div>
  );
}

const IND: ChartIndicators = { ema20: true, ema50: false, bollinger: false, volume: true };

function DevOrderPanel({ st, symbol, usdt, holding, onSend }: { st: DevStatus; symbol: string; usdt: number; holding: number; onSend: (o: DevOrder) => Promise<void> }) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [type, setType] = useState<'market' | 'limit'>('market');
  const [amount, setAmount] = useState('10');
  const [px, setPx] = useState('');
  const [busy, setBusy] = useState(false);
  const intent = useRef(newId());
  useEffect(() => { intent.current = newId(); }, [symbol, side, type, amount, px]);
  useEffect(() => { setAmount(side === 'buy' ? String(Math.min(10, st.limits.maxOrderUsd)) : String(+holding.toPrecision(8))); setPx(''); }, [symbol, side]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = st.quotes[symbol];
  const a = Number(amount);
  const limitPx = Number(px);
  const est = useMemo(() => {
    if (!q || !(a > 0)) return null;
    const p = type === 'limit' && limitPx > 0 ? limitPx : side === 'buy' ? q.ask : q.bid;
    return side === 'buy' ? { usd: a, coins: a / p } : { usd: a * p, coins: a };
  }, [q, a, side, type, limitPx]);
  const submit = async () => {
    setBusy(true);
    try {
      const base = { symbol, side, type, source: 'manual' as const, clientId: intent.current };
      if (side === 'buy') await onSend(type === 'market' ? { ...base, quoteUsd: a } : { ...base, quantity: a / limitPx, price: limitPx });
      else await onSend({ ...base, quantity: a, price: type === 'limit' ? limitPx : undefined });
    } finally { setBusy(false); intent.current = newId(); }
  };
  return (
    <div className="panel order-entry dev-order" data-testid="dev-order">
      <div className="seg oe-side">
        <button className={side === 'buy' ? 'on buy' : ''} onClick={() => setSide('buy')}>Buy</button>
        <button className={side === 'sell' ? 'on sell' : ''} onClick={() => setSide('sell')}>Sell</button>
      </div>
      <div className="seg"><button className={type === 'market' ? 'on' : ''} onClick={() => setType('market')}>Now (market)</button><button className={type === 'limit' ? 'on' : ''} onClick={() => setType('limit')}>At my price (limit)</button></div>
      <label className="dev-field"><span className="caps">{side === 'buy' ? 'Spend (USDT)' : `Sell (${symbol})`}</span>
        <input className="mono" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" data-testid="dev-amount" /></label>
      {type === 'limit' && <label className="dev-field"><span className="caps">Limit price</span><input className="mono" value={px} placeholder={q ? fmtPrice(side === 'buy' ? q.bid : q.ask) : ''} onChange={(e) => setPx(e.target.value)} inputMode="decimal" /></label>}
      <div className="dev-est faint">
        {est ? <>{side === 'buy' ? `About ${fmtQty(est.coins)} ${symbol}` : `About ${usd(est.usd)}`} before Binance's fee (0.1% standard).</> : 'Enter an amount.'}
        <br />Available: {side === 'buy' ? usd(usdt) : `${fmtQty(holding)} ${symbol}`} · Order cap {usd(st.limits.maxOrderUsd)} · Position cap {usd(st.limits.maxPositionUsd)}
      </div>
      <button className={`btn big ${side === 'buy' ? 'buy' : 'sell'} dev-go venue-${st.venue}`} disabled={busy || !q || !(a > 0) || (type === 'limit' && !(limitPx > 0)) || st.kill.on} onClick={() => void submit()} data-testid="dev-submit">
        {st.kill.on ? 'Kill switch on' : `${side === 'buy' ? 'Buy' : 'Sell'} ${symbol}${st.venue === 'live' ? ' · real money' : st.venue === 'testnet' ? ' · testnet' : ' · paper'}`}
      </button>
    </div>
  );
}

function ArmLive({ kind, onCancel, onArm }: { kind: 'venue' | 'model'; onCancel: () => void; onArm: (phrase: string) => Promise<void> }) {
  const [phrase, setPhrase] = useState('');
  return (
    <div className="dev-modal" role="dialog" aria-modal="true" data-testid="dev-arm">
      <div className="dev-modal-box venue-live">
        <div className="caps">{kind === 'venue' ? 'Switch on live trading' : 'Let this model trade real money'}</div>
        <h2>{kind === 'venue' ? 'Orders will use real money on your Binance account.' : 'This model\'s trades will be copied to your real Binance account.'}</h2>
        <ul className="dim">
          <li>Your limits, the kill switch and "confirm each order" all still apply.</li>
          <li>The program checks with Binance that your key cannot withdraw funds before live mode turns on.</li>
          <li>Live mode switches itself off when NULL closes; it always opens in paper or testnet.</li>
          {kind === 'model' && <li>{AUTOPILOT_WARNING}</li>}
        </ul>
        <label className="dev-field"><span className="caps">Type {LIVE_PHRASE}</span><input value={phrase} onChange={(e) => setPhrase(e.target.value)} autoFocus data-testid="dev-arm-phrase" /></label>
        <div className="dev-modal-row"><button className="btn" onClick={onCancel}>Cancel</button><button className="btn danger" disabled={phrase !== LIVE_PHRASE} onClick={() => void onArm(phrase)} data-testid="dev-arm-yes">Switch on</button></div>
      </div>
    </div>
  );
}

function SafetyPanel({ st, onClose, notify }: { st: DevStatus; onClose: () => void; notify: (t: string, e?: boolean) => void }) {
  const dev = devBridge()!;
  const [lim, setLim] = useState<Limits>(st.limits);
  const [kv, setKv] = useState<'testnet' | 'live'>('testnet');
  const [apiKey, setApiKey] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const saveKeys = async () => {
    setBusy(true);
    try { const r = await dev.saveKeys(kv, apiKey, secret); notify(r.message, !r.ok); if (r.ok) { setApiKey(''); setSecret(''); } }
    finally { setBusy(false); }
  };
  return (
    <div className="dev-modal" role="dialog" aria-modal="true" data-testid="dev-safety-panel">
      <div className="dev-modal-box wide">
        <div className="dev-modal-h"><h2>Safety &amp; keys</h2><button className="btn small ghost" onClick={onClose}>Close</button></div>
        <section>
          <h3>Limits</h3>
          <div className="dev-limits">
            <label className="dev-field"><span className="caps">Largest single buy (USDT)</span><input className="mono" value={lim.maxOrderUsd} onChange={(e) => setLim({ ...lim, maxOrderUsd: Number(e.target.value) })} /></label>
            <label className="dev-field"><span className="caps">Largest holding of one coin (USDT)</span><input className="mono" value={lim.maxPositionUsd} onChange={(e) => setLim({ ...lim, maxPositionUsd: Number(e.target.value) })} /></label>
            <label className="dev-field"><span className="caps">Daily loss limit (USDT)</span><input className="mono" value={lim.dailyLossUsd} onChange={(e) => setLim({ ...lim, dailyLossUsd: Number(e.target.value) })} /></label>
            <label className="dev-check"><input type="checkbox" checked={lim.confirmEachOrder} onChange={(e) => setLim({ ...lim, confirmEachOrder: e.target.checked })} /> Confirm each order (live orders always ask)</label>
          </div>
          <button className="btn small" onClick={async () => { const l = await dev.setLimits(lim); setLim(l); notify('Limits saved.'); }} data-testid="dev-save-limits">Save limits</button>
        </section>
        <section>
          <h3>Binance API keys</h3>
          <p className="faint">Keys are checked with Binance, then encrypted by Windows on this PC only. They are never shown again, never sent to the NULL server and never written to logs. Make the key with <b>withdrawals off</b> (a live key that can withdraw is refused) and, if you can, restrict it to your IP address.</p>
          <div className="dev-keyrows">
            {(['testnet', 'live'] as const).map((v) => (
              <div key={v} className="dev-keyrow"><b>{v === 'testnet' ? 'Testnet' : 'Live'}</b>
                <span className="mono faint">{st.keys[v].saved ? `saved · ${st.keys[v].hint}` : 'none'}</span>
                {st.keys[v].saved && <button className="btn small ghost" onClick={async () => { await dev.forgetKeys(v); notify(`${v} key removed from this PC.`); }}>Remove</button>}
              </div>
            ))}
          </div>
          {!st.encryption && <p className="dev-warn">This PC cannot encrypt secrets right now, so keys cannot be saved.</p>}
          <div className="seg"><button className={kv === 'testnet' ? 'on' : ''} onClick={() => setKv('testnet')}>Testnet key</button><button className={kv === 'live' ? 'on' : ''} onClick={() => setKv('live')}>Live key</button></div>
          <p className="faint">{kv === 'testnet' ? 'Make one at testnet.binance.vision (sign in with GitHub → Generate HMAC key). Testnet funds are fake.' : 'Binance → Account → API Management → Create API → System generated. Turn on "Enable Spot & Margin Trading" only.'}</p>
          <label className="dev-field"><span className="caps">API key</span><input className="mono" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false} data-testid="dev-apikey" /></label>
          <label className="dev-field"><span className="caps">Secret key</span><input className="mono" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" spellCheck={false} data-testid="dev-secret" /></label>
          <button className="btn small primary" disabled={busy || !apiKey || !secret || !st.encryption} onClick={() => void saveKeys()} data-testid="dev-save-keys">{busy ? 'Checking with Binance…' : `Check and save ${kv} key`}</button>
        </section>
        <section>
          <h3>Paper account</h3>
          <button className="btn small ghost" onClick={async () => { await dev.resetPaper(); notify('Paper account reset to $1,000.'); }}>Reset paper account to $1,000</button>
        </section>
      </div>
    </div>
  );
}

/** 0.3.24: what a model has learned on live prices so far (saved on this PC, survives restarts). */
function DevLearned({ mem }: { mem: ModelMemory | null | undefined }) {
  const lines = mem ? describeMemory(mem).slice(1) : [];
  const trades = mem ? Math.round(Object.values(mem.signals).reduce((s, r) => s + r.n, 0)) : 0;
  return (
    <div className="dev-ap-learned faint" data-testid="dev-ap-learned">
      <b>Learned on live prices:</b> {trades ? `about ${trades} closed trade${trades === 1 ? '' : 's'} remembered (saved on this PC, kept when you restart).` : 'nothing yet. It saves what it learns from every closed trade, and keeps it when you restart.'}
      {trades > 0 && lines.filter((l) => !l.startsWith('It has not')).map((l) => <div key={l}>{l}</div>)}
    </div>
  );
}

/** 0.3.25: most coins the tab can watch (kept in step with the main process's MAX_WATCH). */
const MAX_WATCH = 150;

/** Load 1-minute candles for many coins a few at a time, so a big list does not flood Binance. */
async function seedAll(syms: string[], get: (s: string) => Promise<Kline[]>, at = 6) {
  const out: Record<string, Kline[]> = {};
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(at, syms.length) }, async () => {
    while (i < syms.length) { const s = syms[i++]; out[s] = await get(s).catch(() => []); }
  }));
  return out;
}

/** 0.3.25: choose the coins the tab watches and the models trade: the most traded on Binance, or your own. */
function CoinPicker({ current, top, onClose, onSave }: { current: string[]; top: (n: number) => Promise<string[]>; onClose: () => void; onSave: (list: string[]) => void }) {
  const [list, setList] = useState<string[]>(current);
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const addCoins = () => {
    const more = add.toUpperCase().split(/[\s,]+/).map((s) => s.replace(/USDT$/, '')).filter((s) => /^[A-Z0-9]{2,12}$/.test(s));
    setList((l) => [...new Set([...l, ...more])].slice(0, MAX_WATCH)); setAdd('');
  };
  const useTop = async (n: number) => {
    setBusy(true); setErr('');
    try { const t = await top(n); if (t.length) setList(t); else setErr('Binance returned no coins.'); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="dev-modal" role="dialog" aria-modal="true" data-testid="dev-coin-picker">
      <div className="dev-modal-box dev-picker">
        <div className="caps">Coins to watch</div>
        <h2>{list.length} coin{list.length === 1 ? '' : 's'} <span className="faint">(up to {MAX_WATCH})</span></h2>
        <div className="dev-picker-top">
          <span className="faint">Most traded on Binance right now:</span>
          {[25, 50, 100, 150].map((n) => <button key={n} className="btn small" disabled={busy} onClick={() => void useTop(n)} data-testid={`dev-top-${n}`}>Top {n}</button>)}
        </div>
        <div className="dev-picker-add">
          <input placeholder="Add coins, e.g. PEPE, SUI, ARB" value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addCoins(); }} data-testid="dev-coin-add" />
          <button className="btn small" onClick={addCoins}>Add</button>
          <button className="btn small" onClick={() => setList([])}>Clear</button>
        </div>
        {err && <p className="dev-err">{err}</p>}
        <div className="dev-chips">{list.map((s) => <span key={s} className="dev-chip mono">{s}<button aria-label={`Remove ${s}`} onClick={() => setList((l) => l.filter((x) => x !== s))}>×</button></span>)}</div>
        <p className="faint">Stablecoins and leveraged tokens are left out of the top lists. Coins Binance does not trade against USDT are skipped. Changing the list restarts any running Autopilot models on fresh paper money; what they have learned is kept. More coins means more for the models to choose from, and the smaller ones cost more to trade.</p>
        <div className="dev-modal-row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!list.length} onClick={() => onSave(list)} data-testid="dev-coin-save">Save</button></div>
      </div>
    </div>
  );
}

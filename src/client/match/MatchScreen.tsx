import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocalMatch } from '../../core/match/match';
import { FORMATS } from '../../core/match/match';
import { SECTORS, type Sector } from '../../core/market/assets';
import { classifyTrade, type TradeTier } from '../../core/scoring/tiers';
import type { CompletedTrade } from '../../core/trading/types';
import { CandleChart, markersFromFills, type ChartIndicators } from './Chart';
import { MarketWire } from './MarketWire';
import { OrderEntry } from './OrderEntry';
import { DEPARTMENTS, observe } from './intelligence';
import { clock, compact, pct, price as fmtPrice, qty as fmtQty, signedPct, signedUsd, simTime, usd } from '../format';
import type { DisplayMode } from '../state/settings';
import { emitAudio } from '../audio/hooks';
import { NullMark } from '../components/Logo';

type SortKey = 'watch' | 'mcap' | 'volume' | 'volatility' | 'spread' | 'age' | 'gainers' | 'losers';
type Toast = { id: number; text: string; kind: 'info' | 'error' | TradeTier };

export function MatchScreen(props: {
  match: LocalMatch;
  mode: DisplayMode;
  setMode: (m: DisplayMode) => void;
  reducedMotion: boolean;
  onPersist: () => void;
  onSettled: () => void;
}) {
  const { match, mode } = props;
  const [version, setVersion] = useState(0);
  const [symbol, setSymbol] = useState(() => (match.market.hasAsset('BTC') ? 'BTC' : match.market.assets[0].symbol));
  const [tf, setTf] = useState(60);
  const [ind, setInd] = useState<ChartIndicators>({ ema20: true, ema50: false, bollinger: false, volume: true });
  const [watch, setWatch] = useState<string[]>(() => ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE'].filter((s) => match.market.hasAsset(s)));
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('watch');
  const [sector, setSector] = useState<Sector | 'all'>('all');
  const [bottomTab, setBottomTab] = useState<'positions' | 'orders' | 'history' | 'intel'>('positions');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [flash, setFlash] = useState<{ time: number; tier: TradeTier } | null>(null);
  const [settling, setSettling] = useState(false);
  const finalAnnounced = useRef(false);
  const toastId = useRef(0);

  const notify = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3200);
  }, []);

  // Trade completion feedback (tier-specific colour + audio hook). Trade tiers never award LP.
  useEffect(() => {
    match.player.account.onTradeCompleted = (t: CompletedTrade) => {
      if (t.closedBy === 'settlement') return;
      const tier = classifyTrade(t);
      emitAudio(`trade.exit.${tier}` as const);
      setFlash({ time: Date.now(), tier });
      notify(`${t.symbol} closed ${signedUsd(t.netPnl)} (${signedPct(t.netReturn)})`, tier);
    };
    match.onHeadlines = () => emitAudio('wire.headline');
    return () => { match.player.account.onTradeCompleted = undefined; match.onHeadlines = undefined; };
  }, [match, notify]);

  // Match clock: drives NULL Core and re-renders when the market or timer changes.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastRender = 0;
    let lastPersist = 0;
    let lastTick = match.market.tickIndex;
    const loop = (now: number) => {
      const dt = Math.min(1000, now - last);
      last = now;
      const prevPhase = match.phase;
      match.update(dt);
      if (prevPhase === 'prep' && match.phase === 'live') emitAudio('match.live.start');
      if (match.inFinalPhase && !finalAnnounced.current) { finalAnnounced.current = true; emitAudio('match.final_minute'); }
      if (match.market.tickIndex !== lastTick || now - lastRender > 250) {
        lastTick = match.market.tickIndex;
        lastRender = now;
        setVersion((v) => v + 1);
      }
      if (match.phase === 'live' && now - lastPersist > 2000) { lastPersist = now; props.onPersist(); }
      if (match.phase === 'settled') {
        emitAudio('match.end');
        setSettling(true);
        setTimeout(props.onSettled, props.reducedMotion ? 300 : 1600);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    emitAudio('match.prep.start');
    return () => cancelAnimationFrame(raf);
  }, [match]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = match.market;
  const acct = match.player.account;
  const equity = acct.equity();
  const ret = equity / acct.startingCapital - 1;
  const fmt = FORMATS[match.setup.format];

  // Live standings (placement by current return).
  const standings = useMemo(() => {
    const rows = match.competitors.map((c) => ({ c, r: c.account.equity() / c.account.startingCapital - 1 })).sort((a, b) => b.r - a.r);
    const teams = Array.from({ length: fmt.teams }, (_, t) => {
      const mem = rows.filter((x) => x.c.teamId === t);
      return { t, name: match.teamName(t), r: mem.reduce((s, x) => s + x.r, 0) / mem.length, members: mem };
    }).sort((a, b) => b.r - a.r);
    return { rows, teams, place: rows.findIndex((x) => x.c.isPlayer) + 1, teamPlace: teams.findIndex((x) => x.t === 0) + 1 };
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter on static asset fields first so stats are only computed for rows that can be shown,
  // and recompute only when the market tick changes (not on every 250 ms timer render).
  const tickKey = m.tickIndex;
  const market = useMemo(() => {
    let assets = m.assets;
    if (search) {
      const q = search.toLowerCase();
      assets = assets.filter((a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    } else if (sort === 'watch') assets = assets.filter((a) => watch.includes(a.symbol));
    if (sector !== 'all') assets = assets.filter((a) => a.sector === sector);
    const list = assets.map((a) => ({ a, s: m.stats(a.symbol) }));
    const by: Record<SortKey, (x: (typeof list)[number]) => number> = {
      watch: (x) => -watch.indexOf(x.a.symbol), mcap: (x) => x.s.marketCap, volume: (x) => x.s.volume24h, volatility: (x) => x.s.volatility1h,
      spread: (x) => -x.s.halfSpreadBps, age: (x) => (Number.isFinite(x.a.listingAgeDays) ? -x.a.listingAgeDays : -Infinity), gainers: (x) => x.s.changeSession, losers: (x) => -x.s.changeSession,
    };
    return list.sort((x, y) => by[sort](y) - by[sort](x));
  }, [tickKey, search, sort, sector, watch]); // eslint-disable-line react-hooks/exhaustive-deps

  const candles = useMemo(() => m.candles(symbol, tf, 400), [version, symbol, tf]); // eslint-disable-line react-hooks/exhaustive-deps
  const tierByExit = useMemo(() => new Map(acct.trades.filter((t) => t.symbol === symbol).map((t) => [t.closedTime, classifyTrade(t)])), [version, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => markersFromFills(acct.fills, symbol, tierByExit), [version, symbol, tierByExit]); // eslint-disable-line react-hooks/exhaustive-deps
  const headlines = m.headlines();
  const symbolHeadlines = useMemo(() => headlines.filter((h) => h.symbols.includes(symbol)), [headlines.length, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const intel = useMemo(() => (bottomTab === 'intel' && mode !== 'focus' ? observe(match, symbol) : []), [Math.floor(version / 8), bottomTab, symbol, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = m.stats(symbol);
  const asset = m.assets.find((a) => a.symbol === symbol)!;

  const timer = match.phase === 'prep' ? match.prepRemainingMs : match.liveRemainingMs;
  const historical = m.kind === 'historical';
  const capLabel = (v: number) => (v > 0 ? `${compact(v)}${historical ? ' est.' : ''}` : '—');
  const final = match.inFinalPhase;

  return (
    <div className={`match mode-${mode} ${final ? 'final' : ''}`} data-testid="match-screen">
      <header className="m-top">
        <div className="m-brand"><NullMark size={22} />
          {historical
            ? <><span className="tag hist" data-testid="market-kind" title={`Genuine historical prices and volumes: ${m.provenance.kind === 'historical' ? m.provenance.attribution : ''}. The date is hidden until the match ends.`}>Historical market</span>
                <span className="tag est" title="Spreads, depth, slippage and fills are estimated from genuine volume and volatility. Binance Public Data contains no historical order book.">Estimated fills</span></>
            : <span className="tag sim" data-testid="market-kind" title="Prices and news are generated by a deterministic simulator, not historical market data">Synthetic practice</span>}
        </div>
        <div className={`m-timer ${match.phase}`} data-testid="match-timer">
          <span className="caps">{match.phase === 'prep' ? 'Preparation' : final ? 'Final minute' : 'Match'}</span>
          <span className="mono t">{clock(timer)}</span>
          {match.phase === 'prep' && <button className="btn small" onClick={() => match.skipPrep()}>Ready</button>}
        </div>
        <div className="m-stat"><span className="caps">Equity</span><span className="mono">{usd(equity)}</span></div>
        <div className="m-stat"><span className="caps">Return</span><span className={`mono ${ret > 0 ? 'up' : ret < 0 ? 'down' : ''}`}>{signedPct(ret)}</span></div>
        <div className="m-stat"><span className="caps">Cash</span><span className="mono">{usd(acct.cash)}</span></div>
        {mode === 'advanced' && <div className="m-stat"><span className="caps">Fees + slippage</span><span className="mono">{usd(acct.feesPaid + acct.slippagePaid)}</span></div>}
        <div className="m-stat"><span className="caps">{fmt.label} · Placement</span><span className="mono">#{standings.place}/{match.competitors.length}{match.setup.format !== 'solo' && ` · Team #${standings.teamPlace}`}</span></div>
        <div className="m-stat"><span className="caps">Market time{historical ? ' (UTC)' : ''}</span><span className="mono">{simTime(m.now)} <span className="faint">{match.config.acceleration}×{historical ? ' · date hidden' : ' sim'}</span></span></div>
        <div className="m-conn" title="Local simulation. No server connection is used in this build."><span className="dot" /> Local · offline</div>
        <div className="seg m-modes" role="radiogroup" aria-label="Display mode">
          {(['focus', 'essential', 'advanced'] as DisplayMode[]).map((d) => <button key={d} className={mode === d ? 'on' : ''} onClick={() => props.setMode(d)}>{d[0].toUpperCase() + d.slice(1)}</button>)}
        </div>
      </header>

      <aside className="m-left">
        <section className="panel discover">
          <div className="panel-h"><h3>Markets</h3><span className="faint">{m.assets.length} assets</span></div>
          <div className="disc-controls">
            <input placeholder="Search assets" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search assets" data-testid="asset-search" />
            <div className="disc-row">
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
                <option value="watch">Watchlist</option><option value="mcap">Market cap</option><option value="volume">Volume</option>
                <option value="volatility">Volatility</option><option value="spread">Tightest spread</option><option value="age">Newest listings</option>
                <option value="gainers">Top gainers</option><option value="losers">Top losers</option>
              </select>
              {mode !== 'focus' && (
                <select value={sector} onChange={(e) => setSector(e.target.value as Sector | 'all')} aria-label="Sector">
                  <option value="all">All sectors</option>
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="asset-list">
            {market.slice(0, 120).map(({ a, s }) => (
              <div key={a.symbol} className={`asset-row ${a.symbol === symbol ? 'on' : ''}`} onClick={() => setSymbol(a.symbol)}>
                <button className={`star ${watch.includes(a.symbol) ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); setWatch((w) => (w.includes(a.symbol) ? w.filter((x) => x !== a.symbol) : [...w, a.symbol])); }} aria-label={`Toggle ${a.symbol} watchlist`}>★</button>
                <div className="asset-id"><b>{a.symbol}</b>{mode !== 'focus' && <span className="faint">{sort === 'mcap' ? capLabel(s.marketCap) : sort === 'volume' ? compact(s.volume24h) : sort === 'spread' ? `${(s.halfSpreadBps * 2).toFixed(1)}bp${historical ? ' est.' : ''}` : sort === 'age' ? (Number.isFinite(a.listingAgeDays) ? `${a.listingAgeDays}d` : '—') : sort === 'volatility' ? `σ ${pct(s.volatility1h, 1)}` : a.sector}</span>}</div>
                <div className="asset-px mono">{fmtPrice(s.price)}</div>
                <div className={`asset-ch mono ${s.changeSession > 0 ? 'up' : s.changeSession < 0 ? 'down' : ''}`}>{signedPct(s.changeSession)}</div>
              </div>
            ))}
            {market.length === 0 && <div className="faint pad">No assets match.</div>}
          </div>
        </section>
        {mode !== 'focus' && (
          <section className="panel standings">
            <div className="panel-h"><h3>{match.setup.format === 'solo' ? 'Standings' : 'Team standings'}</h3></div>
            <div className="stand-list">
              {match.setup.format === 'solo'
                ? standings.rows.map((x, i) => (
                    <div key={x.c.id} className={`stand-row ${x.c.isPlayer ? 'me' : ''}`}><span className="mono faint">{i + 1}</span><span className="nm">{x.c.name}{x.c.isBot && <span className="tag bot">Bot</span>}</span><span className={`mono ${x.r > 0 ? 'up' : x.r < 0 ? 'down' : ''}`}>{signedPct(x.r)}</span></div>
                  ))
                : standings.teams.map((t, i) => (
                    <div key={t.t} className={`stand-team ${t.t === 0 ? 'me' : ''}`}>
                      <div className="stand-row"><span className="mono faint">{i + 1}</span><span className="nm">{t.name}</span><span className={`mono ${t.r > 0 ? 'up' : t.r < 0 ? 'down' : ''}`}>{signedPct(t.r)}</span></div>
                      {t.t === 0 && t.members.map((x) => <div key={x.c.id} className="stand-member"><span>{x.c.name}{x.c.isBot && !x.c.isPlayer && <span className="tag bot">Sim</span>}</span><span className={`mono ${x.r > 0 ? 'up' : x.r < 0 ? 'down' : ''}`}>{signedPct(x.r)}</span></div>)}
                    </div>
                  ))}
            </div>
          </section>
        )}
      </aside>

      <main className="m-center panel">
        <div className="chart-bar">
          <div className="chart-sym"><b>{symbol}</b> <span className="faint">{asset.name} · {asset.sector}</span></div>
          <div className="mono chart-px">{fmtPrice(st.price)} <span className={st.changeSession > 0 ? 'up' : st.changeSession < 0 ? 'down' : ''}>{signedPct(st.changeSession)}</span></div>
          <div className="seg">{[60, 300, 900].map((t) => <button key={t} className={tf === t ? 'on' : ''} onClick={() => setTf(t)}>{t / 60}m</button>)}</div>
          <div className="seg">
            <button className={ind.ema20 ? 'on' : ''} onClick={() => setInd({ ...ind, ema20: !ind.ema20 })}>EMA 20</button>
            <button className={ind.ema50 ? 'on' : ''} onClick={() => setInd({ ...ind, ema50: !ind.ema50 })}>EMA 50</button>
            {mode === 'advanced' && <button className={ind.bollinger ? 'on' : ''} onClick={() => setInd({ ...ind, bollinger: !ind.bollinger })}>Bollinger</button>}
            <button className={ind.volume ? 'on' : ''} onClick={() => setInd({ ...ind, volume: !ind.volume })}>Volume</button>
          </div>
          {mode === 'advanced' && <div className="mono faint chart-adv">Spread {(st.halfSpreadBps * 2).toFixed(1)}bp{historical ? ' (est.)' : ''} · σ1h {pct(st.volatility1h, 2)} · Vol {compact(st.volume24h)}{historical && st.marketCap > 0 ? ` · Cap ${capLabel(st.marketCap)}` : ''}</div>}
        </div>
        <CandleChart candles={candles} timeframeSec={tf} indicators={ind} markers={markers} headlines={symbolHeadlines} sessionOpen={m.sessionOpenTime} flash={props.reducedMotion ? null : flash} />
      </main>

      <aside className="m-right">
        <MarketWire headlines={headlines} compact={mode === 'focus'} onSymbol={setSymbol} historical={historical} />
        <OrderEntry match={match} symbol={symbol} version={version} notify={notify} />
      </aside>

      <section className="m-bottom panel">
        <div className="tabs">
          <button className={bottomTab === 'positions' ? 'on' : ''} onClick={() => setBottomTab('positions')}>Positions ({acct.openPositions().length})</button>
          <button className={bottomTab === 'orders' ? 'on' : ''} onClick={() => setBottomTab('orders')}>Pending orders ({acct.openOrders().length})</button>
          <button className={bottomTab === 'history' ? 'on' : ''} onClick={() => setBottomTab('history')}>Trade history ({acct.trades.length})</button>
          {mode !== 'focus' && <button className={bottomTab === 'intel' ? 'on' : ''} onClick={() => setBottomTab('intel')}>Intelligence</button>}
          <span className="tabs-meta mono faint">Unrealised {signedUsd(acct.unrealizedPnl())} · Realised {signedUsd(acct.realizedPnl)} · Reserved {usd(acct.reserved)}</span>
        </div>
        <div className="tab-body">
          {bottomTab === 'positions' && (
            <table className="grid">
              <thead><tr><th>Asset</th><th>Quantity</th><th>Avg cost</th><th>Bid</th><th>Value</th><th>Unrealised</th><th>Protection</th><th /></tr></thead>
              <tbody>
                {acct.openPositions().map((p) => {
                  const q = m.quote(p.symbol);
                  const v = p.quantity * q.bid;
                  const u = v - p.costBasis;
                  const prot = acct.openOrders().filter((o) => o.symbol === p.symbol && (o.type === 'stop_loss' || o.type === 'take_profit'));
                  return (
                    <tr key={p.symbol} onClick={() => setSymbol(p.symbol)}>
                      <td><b>{p.symbol}</b></td><td className="mono">{fmtQty(p.quantity)}</td><td className="mono">{fmtPrice(p.costBasis / p.quantity)}</td><td className="mono">{fmtPrice(q.bid)}</td>
                      <td className="mono">{usd(v)}</td><td className={`mono ${u > 0 ? 'up' : u < 0 ? 'down' : ''}`}>{signedUsd(u)} ({signedPct(u / p.costBasis)})</td>
                      <td className="mono faint">{prot.map((o) => `${o.type === 'stop_loss' ? 'SL' : 'TP'} ${fmtPrice(o.triggerPrice!)}`).join(' · ') || '—'}</td>
                      <td><button className="btn small danger" disabled={match.phase !== 'live'} onClick={(e) => {
                        e.stopPropagation();
                        const r = match.submitOrder({ clientOrderId: `close-${p.symbol}-${m.tickIndex}`, symbol: p.symbol, side: 'sell', type: 'market', quantity: p.quantity });
                        if (!r.ok) notify(r.error, 'error');
                      }}>Close</button></td>
                    </tr>
                  );
                })}
                {acct.openPositions().length === 0 && <tr><td colSpan={8} className="faint">No open positions.</td></tr>}
              </tbody>
            </table>
          )}
          {bottomTab === 'orders' && (
            <table className="grid">
              <thead><tr><th>Asset</th><th>Type</th><th>Side</th><th>Quantity</th><th>Filled</th><th>Price</th><th>Status</th><th /></tr></thead>
              <tbody>
                {acct.openOrders().map((o) => (
                  <tr key={o.id}>
                    <td><b>{o.symbol}</b></td><td>{o.type.replace('_', '-')}{o.triggered ? ' (triggered)' : ''}</td><td>{o.side}</td><td className="mono">{fmtQty(o.quantity)}</td>
                    <td className="mono">{fmtQty(o.filledQty)}</td><td className="mono">{fmtPrice(o.limitPrice ?? o.triggerPrice ?? 0)}</td><td>{o.status}</td>
                    <td><button className="btn small" onClick={() => { if (match.cancelOrder(o.id)) { emitAudio('order.cancelled'); notify('Order cancelled.'); } }}>Cancel</button></td>
                  </tr>
                ))}
                {acct.openOrders().length === 0 && <tr><td colSpan={8} className="faint">No pending orders.</td></tr>}
              </tbody>
            </table>
          )}
          {bottomTab === 'history' && (
            <table className="grid">
              <thead><tr><th>Asset</th><th>Opened</th><th>Closed</th><th>Avg exit</th><th>Fees</th><th>Net P&amp;L</th><th>Max adverse</th><th>Closed by</th></tr></thead>
              <tbody>
                {[...acct.trades].reverse().map((t) => {
                  const tier = classifyTrade(t);
                  return (
                    <tr key={t.id}>
                      <td><span className={`tier-dot tier-${tier}`} /> <b>{t.symbol}</b></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td>
                      <td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className="mono">{usd(t.fees)}</td>
                      <td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)} ({signedPct(t.netReturn)})</td>
                      <td className="mono">{pct(t.maxAdverse)}</td><td>{t.closedBy.replace('_', '-')}</td>
                    </tr>
                  );
                })}
                {acct.trades.length === 0 && <tr><td colSpan={8} className="faint">No completed trades yet.</td></tr>}
              </tbody>
            </table>
          )}
          {bottomTab === 'intel' && mode !== 'focus' && (
            <div className="intel">
              {intel.map((o) => (
                <div key={o.dept} className="intel-card">
                  <div className="intel-h"><b>{o.dept}</b><span className="faint">{o.role}</span></div>
                  <div>{o.title}</div>
                  <div className="faint">{o.evidence}</div>
                  <div className="faint intel-ex">{o.explanation}</div>
                </div>
              ))}
              {mode === 'advanced' && (
                <div className="intel-card unavailable-depts">
                  <div className="intel-h"><b>Not in this build</b></div>
                  <div className="faint">{DEPARTMENTS.filter((d) => !d.implemented).map((d) => d.dept).join(' · ')}</div>
                </div>
              )}
              <div className="faint intel-note">Observations use only information available at this moment of the session. They are not predictions.</div>
            </div>
          )}
        </div>
      </section>

      <div className="toast-stack">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''} ${t.kind !== 'info' && t.kind !== 'error' ? `tier-toast tier-${t.kind}` : ''}`}>{t.text}</div>)}
      </div>

      {match.phase === 'prep' && (
        <div className="prep-banner">
          <span className="caps">Preparation</span> Research the market. Trading opens in <b className="mono">{clock(match.prepRemainingMs)}</b>.
        </div>
      )}
      {settling && (
        <div className="settle-overlay">
          <div className="settle-box">
            <div className="caps">Settlement</div>
            <h2>Match complete</h2>
            <p className="dim">Cancelling resting orders and valuing positions at final prices…</p>
          </div>
        </div>
      )}
    </div>
  );
}

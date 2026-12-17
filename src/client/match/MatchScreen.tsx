import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocalMatch } from '../../core/match/match';
import { FORMATS } from '../../core/match/match';
import { SECTORS, type Sector } from '../../core/market/assets';
import { classifyTrade, type TradeTier } from '../../core/scoring/tiers';
import type { CompletedTrade } from '../../core/trading/types';
import { CandleChart, markersFromFills, type ChartIndicators, type ChartLevel, type ChartStyle } from './Chart';
import { Confetti, FlashNum, Leaderboard, PnlTicker, ShortcutHelp } from './fx';
import type { OrderCommand } from './OrderEntry';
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
  prefs?: { chartStyle: ChartStyle; favorites: string[]; shortcuts: boolean; theme: string };
  setPrefs?: (p: Partial<{ chartStyle: ChartStyle; favorites: string[] }>) => void;
}) {
  const { match, mode } = props;
  const [version, setVersion] = useState(0);
  const [symbol, setSymbol] = useState(() => (match.market.hasAsset('BTC') ? 'BTC' : match.market.assets[0].symbol));
  const [tf, setTf] = useState(60);
  const [ind, setInd] = useState<ChartIndicators>({ ema20: true, ema50: false, bollinger: false, volume: true });
  const prefs = props.prefs ?? { chartStyle: 'candles' as ChartStyle, favorites: ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE'], shortcuts: true, theme: 'null' };
  // Favourites persist between matches (Settings); assets missing from this market are kept but not shown.
  const [watchAll, setWatchAll] = useState<string[]>(() => prefs.favorites);
  const watch = useMemo(() => watchAll.filter((s) => match.market.hasAsset(s)), [watchAll, match]);
  const setWatch = (f: (w: string[]) => string[]) => setWatchAll((w) => { const n = f(w); props.setPrefs?.({ favorites: n }); return n; });
  const [chartStyle, setChartStyleState] = useState<ChartStyle>(prefs.chartStyle);
  const setChartStyle = (c: ChartStyle) => { setChartStyleState(c); props.setPrefs?.({ chartStyle: c }); };
  const [cmd, setCmd] = useState<OrderCommand | null>(null);
  const [help, setHelp] = useState(false);
  const [confetti, setConfetti] = useState<{ n: number; colors: string[] }>({ n: 0, colors: [] });
  const searchRef = useRef<HTMLInputElement>(null);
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
      // Big wins: gold/amethyst quality, or a single trade worth 1.5%+ of starting capital.
      if (!props.reducedMotion && (tier === 'gold' || tier === 'amethyst' || t.netPnl >= 0.015 * match.player.account.startingCapital)) {
        const css = getComputedStyle(document.documentElement);
        const c = (v: string) => css.getPropertyValue(v).trim();
        setConfetti((k) => ({ n: k.n + 1, colors: tier === 'gold' ? [c('--gold'), '#fff3c4', c('--up')] : tier === 'amethyst' ? [c('--amethyst'), '#e9d8ff', c('--up')] : [c('--up'), c('--emerald'), '#ffffff'] }));
      }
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
    let lastCountdown = -1;
    const loop = (now: number) => {
      const dt = Math.min(1000, now - last);
      last = now;
      const prevPhase = match.phase;
      match.update(dt);
      if (prevPhase === 'prep' && match.phase === 'live') emitAudio('match.live.start');
      if (match.inFinalPhase && !finalAnnounced.current) { finalAnnounced.current = true; emitAudio('match.final_minute'); }
      if (match.phase === 'live') {
        const secs = Math.ceil(match.liveRemainingMs / 1000);
        if (secs <= 10 && secs >= 1 && secs !== lastCountdown) { lastCountdown = secs; emitAudio('match.countdown'); }
      }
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

  // Keyboard shortcuts (see fx.tsx SHORTCUTS). Ignored while typing, except Enter/Escape handled by fields.
  const kb = useRef({ symbol, list: [] as string[] });
  useEffect(() => {
    if (!prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
      if (e.key === 'Escape') {
        if (help) { setHelp(false); return; }
        if (el === searchRef.current) { setSearch(''); searchRef.current?.blur(); }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const cur = kb.current;
      const go = (fn: () => void) => { e.preventDefault(); fn(); };
      if (e.key === '?') go(() => setHelp((h) => !h));
      else if (k === 'b') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'buy' })));
      else if (k === 's') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'sell' })));
      else if (e.key === 'Enter') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'submit' })));
      else if (k === 'q' || k === 'w' || k === 'e' || k === 'r') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'portion', f: { q: 0.1, w: 0.25, e: 0.5, r: 1 }[k] })));
      else if (k === 'x') go(() => {
        const p = match.player.account.position(cur.symbol);
        if (!p) { notify(`No ${cur.symbol} position to close.`, 'error'); return; }
        const r = match.submitOrder({ clientOrderId: `close-${cur.symbol}-${match.market.tickIndex}`, symbol: cur.symbol, side: 'sell', type: 'market', quantity: p.quantity });
        if (!r.ok) { emitAudio('order.rejected'); notify(r.error, 'error'); } else { emitAudio('order.filled'); notify(`Closed ${cur.symbol} position.`); }
      });
      else if (k === 'f') go(() => setWatch((w) => (w.includes(cur.symbol) ? w.filter((x) => x !== cur.symbol) : [...w, cur.symbol])));
      else if (k === 'c') go(() => setChartStyle(chartStyleRef.current === 'candles' ? 'line' : 'candles'));
      else if (k === '/') go(() => searchRef.current?.focus());
      else if (k === '1' || k === '2' || k === '3') go(() => setTf({ '1': 60, '2': 300, '3': 900 }[k]));
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') go(() => {
        const L = cur.list;
        if (!L.length) return;
        const i = L.indexOf(cur.symbol);
        const n = e.key === 'ArrowDown' ? (i + 1) % L.length : (i - 1 + L.length) % L.length;
        setSymbol(L[i < 0 ? 0 : n]);
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prefs.shortcuts, help, match, notify]); // eslint-disable-line react-hooks/exhaustive-deps
  const chartStyleRef = useRef(chartStyle);
  chartStyleRef.current = chartStyle;
  const equity = acct.equity();
  const ret = equity / acct.startingCapital - 1;
  const fmt = FORMATS[match.setup.format];

  // Live standings (placement by current return). Re-ranked at most every 0.75 s so the slide animation stays readable.
  const standings = useMemo(() => {
    const rows = match.competitors.map((c) => ({ c, r: c.account.equity() / c.account.startingCapital - 1 })).sort((a, b) => b.r - a.r || a.c.id.localeCompare(b.c.id));
    const teams = Array.from({ length: fmt.teams }, (_, t) => {
      const mem = rows.filter((x) => x.c.teamId === t);
      return { t, name: match.teamName(t), r: mem.reduce((s, x) => s + x.r, 0) / mem.length, members: mem };
    }).sort((a, b) => b.r - a.r || a.t - b.t);
    const lbRows = match.setup.format === 'solo'
      ? rows.map((x) => ({ id: x.c.id, name: x.c.name, r: x.r, isPlayer: x.c.isPlayer, tag: x.c.isBot ? 'Bot' : undefined }))
      : teams.flatMap((t) => [
          { id: `team-${t.t}`, name: t.name, r: t.r, isPlayer: t.t === 0 },
          ...(t.t === 0 ? t.members.map((x) => ({ id: x.c.id, name: x.c.name, r: x.r, isPlayer: x.c.isPlayer, tag: x.c.isBot && !x.c.isPlayer ? 'Sim' : undefined, sub: true })) : []),
        ]);
    return { rows, teams, lbRows, place: rows.findIndex((x) => x.c.isPlayer) + 1, teamPlace: teams.findIndex((x) => x.t === 0) + 1 };
  }, [Math.floor(match.liveElapsedMs / 750), match.phase]); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [tickKey, search, sort, sector, watch]);
  kb.current = { symbol, list: market.slice(0, 120).map((x) => x.a.symbol) }; // eslint-disable-line react-hooks/exhaustive-deps

  const candles = useMemo(() => m.candles(symbol, tf, 400), [version, symbol, tf]); // eslint-disable-line react-hooks/exhaustive-deps
  const tierByExit = useMemo(() => new Map(acct.trades.filter((t) => t.symbol === symbol).map((t) => [t.closedTime, classifyTrade(t)])), [version, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => markersFromFills(acct.fills, symbol, tierByExit), [version, symbol, tierByExit]); // eslint-disable-line react-hooks/exhaustive-deps
  const headlines = m.headlines();
  const symbolHeadlines = useMemo(() => headlines.filter((h) => h.symbols.includes(symbol)), [headlines.length, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const intel = useMemo(() => (bottomTab === 'intel' && mode !== 'focus' ? observe(match, symbol) : []), [Math.floor(version / 8), bottomTab, symbol, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = m.stats(symbol);
  const levels = useMemo<ChartLevel[]>(() => {
    const out: ChartLevel[] = [];
    const p = acct.position(symbol);
    if (p) {
      const avg = p.costBasis / p.quantity;
      out.push({ price: avg, kind: 'avg', label: `AVG ${fmtPrice(avg)} ${signedPct(m.quote(symbol).bid / avg - 1)}` });
    }
    for (const o of acct.openOrders()) {
      if (o.symbol !== symbol) continue;
      if (o.type === 'stop_loss') out.push({ price: o.triggerPrice!, kind: 'stop', label: `SL ${fmtPrice(o.triggerPrice!)}` });
      else if (o.type === 'take_profit') out.push({ price: o.triggerPrice!, kind: 'target', label: `TP ${fmtPrice(o.triggerPrice!)}` });
      else if (o.type === 'limit') out.push({ price: o.limitPrice!, kind: 'limit', label: `${o.side === 'buy' ? 'BUY' : 'SELL'} LMT ${fmtPrice(o.limitPrice!)}` });
    }
    return out;
  }, [version, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const asset = m.assets.find((a) => a.symbol === symbol)!;

  const timer = match.phase === 'prep' ? match.prepRemainingMs : match.liveRemainingMs;
  const historical = m.kind === 'historical';
  const capLabel = (v: number) => (v > 0 ? `${compact(v)}${historical ? ' est.' : ''}` : '—');
  const final = match.inFinalPhase;
  const critical = match.phase === 'live' && match.liveRemainingMs <= 10_000;
  const progress = match.phase === 'prep' ? 1 - match.prepRemainingMs / (match.config.prepSeconds * 1000 || 1) : match.liveElapsedMs / (match.config.matchSeconds * 1000);

  return (
    <div className={`match mode-${mode} ${final ? 'final' : ''} ${critical ? 'critical' : ''}`} data-testid="match-screen">
      <header className="m-top">
        <div className="m-brand"><NullMark size={22} />
          {historical
            ? <><span className="tag hist" data-testid="market-kind" title={`Genuine historical prices and volumes: ${m.provenance.kind === 'historical' ? m.provenance.attribution : ''}. The date is hidden until the match ends.`}>Historical market</span>
                <span className="tag est" title="Spreads, depth, slippage and fills are estimated from genuine volume and volatility. Binance Public Data contains no historical order book.">Estimated fills</span></>
            : <span className="tag sim" data-testid="market-kind" title="Prices and news are generated by a deterministic simulator, not historical market data">Synthetic practice</span>}
        </div>
        <div className={`m-timer ${match.phase}`} data-testid="match-timer">
          <span className="caps">{match.phase === 'prep' ? 'Preparation' : final ? 'Final minute' : 'Match'}</span>
          <span className="mono t" key={critical ? Math.ceil(timer / 1000) : 'n'}>{clock(timer)}</span>
          <span className="m-progress" aria-hidden><i style={{ width: `${Math.min(100, progress * 100)}%` }} /></span>
          {match.phase === 'prep' && <button className="btn small" onClick={() => match.skipPrep()}>Ready</button>}
        </div>
        <div className="m-stat"><span className="caps">Equity</span><FlashNum value={equity} disabled={props.reducedMotion} className="mono">{usd(equity)}</FlashNum></div>
        <div className="m-stat"><span className="caps">Return</span><FlashNum value={ret} disabled={props.reducedMotion} className={`mono ${ret > 0 ? 'up' : ret < 0 ? 'down' : ''}`}>{signedPct(ret)}</FlashNum></div>
        <div className="m-stat"><span className="caps">Cash</span><span className="mono">{usd(acct.cash)}</span></div>
        {mode === 'advanced' && <div className="m-stat"><span className="caps">Fees + slippage</span><span className="mono">{usd(acct.feesPaid + acct.slippagePaid)}</span></div>}
        <div className="m-stat"><span className="caps">{fmt.label} · Placement</span><span className="mono">#{standings.place}/{match.competitors.length}{match.setup.format !== 'solo' && ` · Team #${standings.teamPlace}`}</span></div>
        <div className="m-stat"><span className="caps">Market time{historical ? ' (UTC)' : ''}</span><span className="mono">{simTime(m.now)} <span className="faint">{match.config.acceleration}×{historical ? ' · date hidden' : ' sim'}</span></span></div>
        <div className="m-conn" title="Local simulation. No server connection is used in this build."><span className="dot" /> Local · offline</div>
        {prefs.shortcuts && <button className="btn small ghost m-keys" onClick={() => setHelp(true)} title="Keyboard shortcuts (?)">⌨ ?</button>}
        <div className="seg m-modes" role="radiogroup" aria-label="Display mode">
          {(['focus', 'essential', 'advanced'] as DisplayMode[]).map((d) => <button key={d} className={mode === d ? 'on' : ''} onClick={() => props.setMode(d)}>{d[0].toUpperCase() + d.slice(1)}</button>)}
        </div>
      </header>

      <aside className="m-left">
        <section className="panel discover">
          <div className="panel-h"><h3>Markets</h3><span className="faint">{m.assets.length} assets</span></div>
          <div className="disc-controls">
            <div className="search-box">
              <input ref={searchRef} placeholder={`Search ${m.assets.length} assets  ( / )`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search assets" data-testid="asset-search"
                onKeyDown={(e) => { if (e.key === 'Enter' && market[0]) { setSymbol(market[0].a.symbol); e.currentTarget.blur(); } }} />
              {search && <button className="search-clear" onClick={() => setSearch('')} aria-label="Clear search">×</button>}
            </div>
            <div className="disc-row">
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
                <option value="watch">★ Favourites ({watch.length})</option><option value="mcap">Market cap</option><option value="volume">Volume</option>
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
                <div className="asset-id"><b>{search ? <Hl text={a.symbol} q={search} /> : a.symbol}</b>{mode !== 'focus' && <span className="faint">{sort === 'mcap' ? capLabel(s.marketCap) : sort === 'volume' ? compact(s.volume24h) : sort === 'spread' ? `${(s.halfSpreadBps * 2).toFixed(1)}bp${historical ? ' est.' : ''}` : sort === 'age' ? (Number.isFinite(a.listingAgeDays) ? `${a.listingAgeDays}d` : '—') : sort === 'volatility' ? `σ ${pct(s.volatility1h, 1)}` : a.sector}</span>}</div>
                <div className="asset-px mono">{fmtPrice(s.price)}</div>
                <div className={`asset-ch mono ${s.changeSession > 0 ? 'up' : s.changeSession < 0 ? 'down' : ''}`}>{signedPct(s.changeSession)}</div>
              </div>
            ))}
            {market.length === 0 && <div className="faint pad">{search ? `No assets match “${search}”.` : sort === 'watch' ? 'No favourites yet. Star an asset (or press F) to pin it here.' : 'No assets match.'}</div>}
            {market.length > 120 && <div className="faint pad small-note">Showing 120 of {market.length}. Search to narrow.</div>}
          </div>
        </section>
        {mode !== 'focus' && (
          <section className="panel standings">
            <div className="panel-h"><h3>{match.setup.format === 'solo' ? 'Standings' : 'Team standings'}</h3></div>
            <div className="stand-list">
              <Leaderboard rows={standings.lbRows} reducedMotion={props.reducedMotion} />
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
          <div className="seg chart-type" aria-label="Chart style">
            <button className={chartStyle === 'candles' ? 'on' : ''} onClick={() => setChartStyle('candles')} title="Candles (C)">Candles</button>
            <button className={chartStyle === 'line' ? 'on' : ''} onClick={() => setChartStyle('line')} title="Line (C)">Line</button>
          </div>
          <button className={`btn small fav-btn ${watch.includes(symbol) ? 'on' : ''}`} onClick={() => setWatch((w) => (w.includes(symbol) ? w.filter((x) => x !== symbol) : [...w, symbol]))} title="Favourite (F)">★</button>
          {mode === 'advanced' && <div className="mono faint chart-adv">Spread {(st.halfSpreadBps * 2).toFixed(1)}bp{historical ? ' (est.)' : ''} · σ1h {pct(st.volatility1h, 2)} · Vol {compact(st.volume24h)}{historical && st.marketCap > 0 ? ` · Cap ${capLabel(st.marketCap)}` : ''}</div>}
        </div>
        {mode !== 'focus' && <PnlTicker match={match} onSymbol={setSymbol} reducedMotion={props.reducedMotion} />}
        <CandleChart candles={candles} timeframeSec={tf} indicators={ind} markers={markers} headlines={symbolHeadlines} sessionOpen={m.sessionOpenTime} flash={props.reducedMotion ? null : flash}
          style={chartStyle} levels={levels} reducedMotion={props.reducedMotion} themeKey={prefs.theme} />
      </main>

      <aside className="m-right">
        <MarketWire headlines={headlines} compact={mode === 'focus'} onSymbol={setSymbol} historical={historical} />
        <OrderEntry match={match} symbol={symbol} version={version} notify={notify} command={cmd} />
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

      <Confetti fire={confetti.n} colors={confetti.colors} />
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      {critical && <div className="countdown-big mono" key={Math.ceil(timer / 1000)} aria-hidden>{Math.ceil(timer / 1000)}</div>}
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

/** Highlights the matched part of a search result. */
function Hl({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

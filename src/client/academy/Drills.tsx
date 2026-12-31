import { useEffect, useMemo, useState } from 'react';
import type { Candle } from '../../core/market/types';
import type { MarketSession } from '../../core/market/marketSession';
import { SimulatedMarketSession } from '../../core/market/session';
import { buildUniverse } from '../../core/market/assets';
import { DEFAULT_EXECUTION, DEFAULT_MARKET, historicalMatchConfigFor } from '../../core/config';
import { createRng } from '../../core/rng';
import { DRILL_REVEAL, drillTimeframe, gradeDrill, makeDrill, sessionCandles, type Drill, type DrillAction, type DrillKind, type DrillOutcome } from '../../core/learn/drills';
import { CandleChart, type ChartLevel, type ChartMarker } from './CandleChart';
import { historicalAvailable, historicalFactory, loadTape } from '../data/historical';
import { recordDrill, type AcademyProgress } from '../state/academy';
import { pct } from '../format';
import { emitAudio } from '../audio/hooks';
import { Emblem } from '../components/Reward';
import type { EmblemId } from '../art/emblems';

type Pool = { source: 'synthetic' | 'historical'; tf: number; bySymbol: Record<string, Candle[]>; seed: string };

/** Build a pool of candle series to cut drills from. Runs the session to its end once (no live play involved). */
async function buildPool(source: 'synthetic' | 'historical', packId: string | null): Promise<Pool> {
  const seed = `drills-${Date.now().toString(36)}`;
  let session: MarketSession;
  if (source === 'historical' && packId) {
    const tape = await loadTape(packId);
    session = historicalFactory(tape)(historicalMatchConfigFor('standard'));
  } else {
    session = new SimulatedMarketSession(seed, buildUniverse(), DEFAULT_MARKET, DEFAULT_EXECUTION);
  }
  const total = session.totalTicks * session.config.tickSeconds;
  const tf = drillTimeframe(total, session.config.tickSeconds);
  const ranked = [...session.assets].sort((a, b) => b.dailyVolume - a.dailyVolume).slice(0, 40).map((a) => a.symbol);
  const all = sessionCandles(session, ranked, tf);
  // Skip flat, illiquid series (many identical closes): they make poor drills.
  const bySymbol: Record<string, Candle[]> = {};
  for (const [s, c] of Object.entries(all)) {
    const distinct = new Set(c.map((x) => x.close)).size;
    if (c.length >= 70 && distinct / c.length > 0.7) bySymbol[s] = c;
  }
  return { source, tf, bySymbol, seed };
}

/** The four things to look at, in the order the Academy teaches them. */
const LOOK: Array<[EmblemId, string, string]> = [
  ['gains', 'Trend', 'Are the highs and lows rising or falling?'], ['target', 'Location', 'Is the price near a level it turned at before?'],
  ['candles', 'Confirmation', 'Do the last candles agree with you?'], ['chart', 'Room', 'How far can it go before the next level?'],
];
/** On PC the chart takes the height the window has left. The phone keeps its own size. */
const chartHeight = () => (document.documentElement.classList.contains('mobile') ? 380 : Math.round(Math.max(300, Math.min(720, (window.innerHeight - 480) / 1.2))));

const KIND_LABEL: Record<DrillKind | 'mixed', string> = { entry: 'Entries: buy or wait', exit: 'Exits: hold or sell', mixed: 'Mixed' };

export function DrillsView({ prog, setProg, historicalPackId, reducedMotion, openLesson }: { prog: AcademyProgress; setProg: (a: AcademyProgress) => void; historicalPackId: string | null; reducedMotion: boolean; openLesson: (title: string) => void }) {
  const histOk = !!historicalPackId && historicalAvailable();
  const [source, setSource] = useState<'synthetic' | 'historical'>(histOk ? 'historical' : 'synthetic');
  const [kind, setKind] = useState<DrillKind | 'mixed'>('mixed');
  const [helpers, setHelpers] = useState(true);
  const [pool, setPool] = useState<Pool | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tall, setTall] = useState(chartHeight);
  useEffect(() => { const f = () => setTall(chartHeight()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const [n, setN] = useState(0);
  const [outcome, setOutcome] = useState<DrillOutcome | null>(null);

  useEffect(() => {
    let live = true;
    setPool(null); setErr(null);
    const t = window.setTimeout(() => {
      buildPool(source, historicalPackId).then((p) => { if (live) setPool(p); }).catch((e) => { if (live) { setErr((e as Error).message); setSource('synthetic'); } });
    }, 30);
    return () => { live = false; clearTimeout(t); };
  }, [source, historicalPackId]);

  const drill: Drill | null = useMemo(() => {
    if (!pool) return null;
    const syms = Object.keys(pool.bySymbol);
    if (!syms.length) return null;
    const rng = createRng(`${pool.seed}:${n}`);
    for (let tries = 0; tries < 6; tries++) {
      const sym = rng.pick(syms);
      const k: DrillKind = kind === 'mixed' ? (rng.next() < 0.6 ? 'entry' : 'exit') : kind;
      const d = makeDrill(pool.bySymbol[sym], sym, k, rng, pool.source, pool.tf, `${pool.seed}:${n}`);
      if (d) return d;
    }
    return null;
  }, [pool, n, kind]);

  const choose = (a: DrillAction) => {
    if (!drill || outcome) return;
    const o = gradeDrill(drill, a);
    setOutcome(o);
    setProg(recordDrill(prog, { at: new Date().toISOString(), kind: drill.kind, symbol: drill.symbol, source: drill.source, action: a, process: o.process, r: o.buyR }));
    emitAudio(o.process === 'poor' ? 'trade.exit.crimson' : o.process === 'good' ? 'trade.exit.emerald' : 'trade.exit.silver');
  };
  const next = () => { setOutcome(null); setN(n + 1); emitAudio('ui.navigate'); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA' || !drill) return;
      if (outcome && (e.key === 'Enter' || e.key === 'n')) next();
      else if (!outcome && drill.kind === 'entry' && e.key === 'b') choose('buy');
      else if (!outcome && drill.kind === 'entry' && e.key === 'w') choose('wait');
      else if (!outcome && drill.kind === 'exit' && e.key === 'h') choose('hold');
      else if (!outcome && drill.kind === 'exit' && e.key === 's') choose('sell');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const i = drill?.decisionIndex ?? 0;
  const shown = outcome ? Math.min(drill!.candles.length, i + 1 + DRILL_REVEAL) : i + 1;
  const levels: ChartLevel[] = [];
  const markers: ChartMarker[] = [];
  if (drill) {
    if (drill.kind === 'exit' && drill.entryIndex !== null) {
      markers.push({ i: drill.entryIndex, kind: 'buy', label: 'You bought' });
      levels.push({ price: drill.entryPrice!, label: 'Your entry', kind: 'entry' });
      if (outcome) levels.push({ price: drill.stop, label: 'Trailing stop', kind: 'stop' });
    }
    if (drill.kind === 'entry' && outcome) {
      levels.push({ price: drill.stop, label: 'Stop', kind: 'stop' }, { price: drill.target, label: 'Target 2R', kind: 'target' });
      if (outcome.action === 'buy') markers.push({ i: Math.min(drill.candles.length - 1, i + 1), kind: 'buy', label: 'Your buy' });
      if (outcome.action === 'buy' && outcome.exitReason !== 'end') markers.push({ i: outcome.exitAt, kind: 'sell', label: outcome.exitReason === 'stop' ? 'Stopped' : 'Target' });
    }
    if (drill.kind === 'exit' && outcome?.action === 'sell') markers.push({ i, kind: 'sell', label: 'You sold' });
    if (drill.kind === 'exit' && outcome?.action === 'hold' && outcome.exitReason === 'stop') markers.push({ i: outcome.exitAt, kind: 'sell', label: 'Stopped' });
  }
  const pc = !document.documentElement.classList.contains('mobile');
  const tfLabel = pool ? (pool.tf >= 60 ? `${pool.tf / 60}-minute candles` : `${pool.tf}-second candles`) : '';

  return (
    <div className="dr" data-testid="drills">
      <div className="dr-bar">
        <div className="dr-seg" role="radiogroup" aria-label="Market">
          <button className={source === 'synthetic' ? 'on' : ''} onClick={() => setSource('synthetic')}>Practice market</button>
          <button className={source === 'historical' ? 'on' : ''} disabled={!histOk} onClick={() => setSource('historical')} title={histOk ? 'Genuine Binance prices from your prepared pack' : 'Prepare a historical pack in Settings → Market data (desktop app)'}>Real historical charts</button>
        </div>
        <div className="dr-seg" role="radiogroup" aria-label="Drill type">
          {(['mixed', 'entry', 'exit'] as const).map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setOutcome(null); setN(n + 1); }}>{KIND_LABEL[k]}</button>)}
        </div>
        <label className="dr-help"><input type="checkbox" checked={helpers} onChange={(e) => setHelpers(e.target.checked)} /> Average and RSI</label>
        <span className="faint dr-rec">Streak <b className="mono">{prog.drills.streak}</b> · Played <b className="mono">{prog.drills.played}</b></span>
      </div>
      {err && <div className="dr-err faint">Historical charts are unavailable ({err}). Using the practice market.</div>}
      <div className="dr-main">
        <section className="panel dr-chart">
          <div className="panel-h">
            <h3>{drill ? drill.symbol : 'Loading'}{drill && <span className="faint"> · {tfLabel}</span>}</h3>
            {drill && <span className={`tag ${drill.source === 'historical' ? 'hist' : 'sim'}`}>{drill.source === 'historical' ? 'Real historical prices · date hidden' : 'Practice market (simulated)'}</span>}
          </div>
          {!drill && <div className="pad faint dr-loading">{pool ? 'No drill could be cut from this market. Try another type.' : 'Preparing charts…'}</div>}
          {drill && <CandleChart candles={drill.candles.slice(0, i + 1 + DRILL_REVEAL)} visible={shown} revealFrom={outcome ? i + 1 : undefined} shade={outcome ? [i + 1, shown - 1] : undefined} showSma={helpers} showRsi={helpers} showVolume levels={levels} markers={markers} fixedRange={!!outcome} height={tall} reducedMotion={reducedMotion} />}
        </section>
        <aside className="panel pad dr-side">
          {drill && !outcome && <>
            <h3 className="dr-q">{drill.kind === 'entry' ? `You have cash. Would you buy ${drill.symbol} here?` : `You bought ${drill.symbol} at the marker (${pctFrom(drill)} since). Hold or sell?`}</h3>
            <p className="dim">{drill.kind === 'entry' ? 'If you buy, you get in at the next candle\'s open with a stop under support (or 1.5 ATR) and a target at twice the risk. Then the next ' : 'If you hold, your stop trails under the last swing low. The next '}{DRILL_REVEAL} candles are revealed.</p>
            <div className="dr-actions">
              {drill.kind === 'entry' ? <>
                <button className="btn buy big" onClick={() => choose('buy')} data-testid="drill-buy">Buy <kbd>B</kbd></button>
                <button className="btn big" onClick={() => choose('wait')} data-testid="drill-wait">Wait <kbd>W</kbd></button>
              </> : <>
                <button className="btn big" onClick={() => choose('hold')} data-testid="drill-hold">Hold <kbd>H</kbd></button>
                <button className="btn sell big" onClick={() => choose('sell')} data-testid="drill-sell">Sell <kbd>S</kbd></button>
              </>}
            </div>
            <p className="faint small-note">{pc ? 'The signals are shown after you decide.' : 'Think: trend, location, confirmation, room. The signals are shown after you decide.'}</p>
            {pc && <ul className="dr-look">{LOOK.map(([id, name, ask]) => <li key={name}><Emblem id={id} /><div><b>{name}</b><span>{ask}</span></div></li>)}</ul>}
          </>}
          {drill && outcome && <>
            <div className={`dr-grade ${outcome.process}`} data-testid="drill-grade">{outcome.process === 'good' ? 'Good call' : outcome.process === 'fine' ? 'Fair call' : 'Risky call'}</div>
            <p>{outcome.verdict}</p>
            <div className="dr-facts">
              {outcome.buyR !== null && <div><span className="caps faint">The buy</span><b className={`mono ${outcome.buyR >= 0 ? 'up' : 'down'}`}>{outcome.buyR >= 0 ? '+' : ''}{outcome.buyR.toFixed(1)}R</b></div>}
              {outcome.sellNowReturn !== undefined && <div><span className="caps faint">Sell then</span><b className={`mono ${outcome.sellNowReturn >= 0 ? 'up' : 'down'}`}>{signedPct(outcome.sellNowReturn)}</b></div>}
              {outcome.holdReturn !== undefined && <div><span className="caps faint">Hold</span><b className={`mono ${outcome.holdReturn >= 0 ? 'up' : 'down'}`}>{signedPct(outcome.holdReturn)}</b></div>}
              <div><span className="caps faint">Price after</span><b className={`mono ${outcome.moveAfter >= 0 ? 'up' : 'down'}`}>{signedPct(outcome.moveAfter)}</b></div>
            </div>
            <div className="caps faint dr-sig-h">What the chart said</div>
            <ul className="dr-signals">
              {drill.signals.map((s) => {
                const favours = drill.kind === 'entry' ? (s.lean > 0 ? 'buy' : s.lean < 0 ? 'wait' : 'neutral') : (s.lean > 0 ? 'sell' : s.lean < 0 ? 'hold' : 'neutral');
                return <li key={s.key} className={`lean-${s.lean}`}><b>{s.label}</b> <span className="tag">{favours === 'neutral' ? 'neutral' : `favours ${favours}`}</span><div className="faint">{s.detail}</div></li>;
              })}
            </ul>
            <div className="dr-next">
              <button className="link-btn" onClick={() => openLesson(outcome.lesson)}>Lesson: {outcome.lesson} →</button>
              <button className="btn primary" onClick={next} data-testid="drill-next">Next drill <kbd>Enter</kbd></button>
            </div>
          </>}
        </aside>
      </div>
      <p className="faint small-note">Drills grade your process (did the signals support your choice?) separately from the outcome, because any single trade can go either way. Signal rules are teaching rules of thumb, not advice. {prog.drills.played > 0 && `So far: ${prog.drills.good} good, ${prog.drills.fine} fair, ${prog.drills.poor} risky (${pct((prog.drills.good + prog.drills.fine) / prog.drills.played, 0)} sound calls).`}</p>
    </div>
  );
}

const signedPct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
const pctFrom = (d: Drill) => signedPct(d.candles[d.decisionIndex].close / d.entryPrice! - 1);

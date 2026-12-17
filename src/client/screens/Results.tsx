import { useEffect, useRef, useState } from 'react';
import type { MatchResult } from '../../core/match/match';
import { FORMATS } from '../../core/match/match';
import { rankLabel, type Rank } from '../../core/scoring/ranks';
import { ACHIEVEMENTS, type EmblemId } from '../state/profile';
import { Emblem } from '../components/art';
import { Particles } from '../components/Particles';
import { emitAudio } from '../audio/hooks';
import { pct, signedPct, signedUsd, simTime, usd, price as fmtPrice } from '../format';
import { CandleChart, type ChartStyle } from '../match/Chart';
import type { RecapEntry } from '../match/recap';

type Tab = 'overview' | 'recap' | 'lp' | 'trades' | 'highlights';
type Reveal = { openMs: number; endMs: number; dates: string[] } | { error: string } | null;

const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Historical sessions reveal their real date only now, after settlement. */
function useReveal(result: MatchResult): Reveal {
  const [rev, setRev] = useState<Reveal>(null);
  useEffect(() => {
    if (result.marketSource.kind !== 'historical' || !window.nullData) return;
    window.nullData.reveal(result.marketSource.packId).then(
      (s) => setRev({ openMs: s.openMs, endMs: s.endMs, dates: s.dates }),
      (e: Error) => setRev({ error: e.message }),
    );
  }, [result]);
  return rev;
}

function SessionSource({ result, reveal }: { result: MatchResult; reveal: Reveal }) {
  const p = result.provenance;
  if (p.kind !== 'historical') return <span className="tag sim">Synthetic practice</span>;
  return (
    <span className="session-source">
      <span className="tag hist">Historical market</span>{' '}
      {reveal && 'openMs' in reveal ? <b data-testid="revealed-date">{p.providerName} {p.market} · {day(reveal.openMs)} · {utc(reveal.openMs)}–{utc(reveal.endMs)} UTC</b> : <span className="faint">{p.providerName} {p.market}</span>}
    </span>
  );
}

const EVENT_LABEL: Record<string, string> = {
  crash: 'Market crash', rally: 'Sudden rally', false_breakout: 'False breakout', liquidity_crisis: 'Liquidity crisis', recovery: 'Recovery',
  economic_announcement: 'Economic announcement', exchange_development: 'Exchange development', volume_surge: 'Volume surge', noise: 'No material market effect',
};

export function Results(props: {
  result: MatchResult;
  emblem: EmblemId;
  rankBefore: Rank;
  rankAfter: Rank;
  promoted: boolean;
  demoted: boolean;
  newAchievements: string[];
  reducedMotion: boolean;
  onLobby: () => void;
  recap?: RecapEntry[];
  theme?: string;
  chartStyle?: ChartStyle;
}) {
  const r = props.result;
  const pl = r.player;
  const [stage, setStage] = useState<'sequence' | 'details'>(props.reducedMotion ? 'details' : 'sequence');
  const [tab, setTab] = useState<Tab>('overview');
  const reveal = useReveal(r);

  useEffect(() => {
    emitAudio(r.victory ? 'results.victory' : 'results.defeat');
    if (stage !== 'sequence') return;
    const t = setTimeout(() => setStage('details'), 3600);
    const k = () => setStage('details');
    window.addEventListener('keydown', k);
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (stage === 'sequence') {
    return (
      <div className={`outcome ${r.victory ? 'victory' : 'defeat'}`} onClick={() => setStage('details')} data-testid="outcome">
        <Particles color={r.victory ? '237,202,119' : '189,115,123'} count={r.victory ? 70 : 50} rise={r.victory ? 0.5 : 0.18} disabled={props.reducedMotion} />
        <div className="outcome-inner">
          <div className="outcome-emblem"><Emblem id={props.emblem} tier={r.victory ? 'Gold' : 'Grandmaster'} size={150} /></div>
          <h1>{r.victory ? 'Victory' : 'Defeat'}</h1>
          <div className="outcome-sub">
            Placed #{pl.placement} of {r.competitors.length}{pl.teamPlacement ? ` · Team #${pl.teamPlacement}` : ''} ·{' '}
            <span className={pl.lp.total >= 0 ? 'lp-pos' : 'lp-neg'}>{pl.lp.total >= 0 ? '+' : ''}{pl.lp.total} LP</span>
          </div>
        </div>
        <div className="startup-skip">Click or press any key to continue</div>
      </div>
    );
  }

  const m = pl.metrics;
  return (
    <div className={`results ${r.victory ? 'victory' : 'defeat'}`} data-testid="results">
      <header className="results-h">
        <div className="results-title">
          <Emblem id={props.emblem} tier={r.victory ? 'Gold' : 'Grandmaster'} size={56} />
          <div>
            <h1>{r.victory ? 'Victory' : 'Defeat'}</h1>
            <div className="dim">{FORMATS[r.format].label} · Placed #{pl.placement} of {r.competitors.length}{pl.teamPlacement ? ` · Team #${pl.teamPlacement} of ${r.teams.length}` : ''} · <SessionSource result={r} reveal={reveal} /> <span className="tag">Paper trading · local practice result</span></div>
            {r.provenance.kind === 'historical' && (
              <div className="faint small-note">{r.provenance.attribution}. Prices and volumes are genuine; fills, spreads and slippage were estimated (no historical order book).</div>
            )}
          </div>
        </div>
        <button className="btn primary" onClick={props.onLobby} data-testid="return-lobby">Return to lobby</button>
      </header>
      <nav className="tabs results-tabs">
        {(['overview', 'recap', 'lp', 'trades', 'highlights'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`tab-${t}`}>{t === 'lp' ? 'LP breakdown' : t === 'recap' ? 'Trade recap' : t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </nav>
      <div className="results-body">
        {tab === 'overview' && (
          <div className="ov">
            <div className="ov-stats">
              <Stat label="Portfolio return" value={signedPct(m.netReturn)} cls={m.netReturn > 0 ? 'up' : m.netReturn < 0 ? 'down' : ''} />
              <Stat label="Final equity" value={usd(m.finalEquity)} />
              <Stat label="Max drawdown" value={pct(m.maxDrawdown)} />
              <Stat label="Win rate" value={m.winRate === null ? '—' : pct(m.winRate, 0)} />
              <Stat label="Completed trades" value={String(m.completedTrades)} />
              <Stat label="Profit factor" value={m.profitFactor === null ? (m.grossProfit > 0 ? 'No losses' : '—') : m.profitFactor.toFixed(2)} />
              <Stat label="Fees + slippage" value={usd(m.feesPaid + m.slippagePaid)} />
              <Stat label="Average exposure" value={pct(m.avgExposure, 0)} />
            </div>
            <div className="panel ov-chart">
              <div className="panel-h"><h3>Portfolio performance</h3></div>
              <EquityChart curve={r.playerEquityCurve} start={m.startingCapital} />
            </div>
            <div className="panel ov-stand">
              <div className="panel-h"><h3>Final standings</h3></div>
              <table className="grid">
                <thead><tr><th>#</th><th>Competitor</th>{r.format !== 'solo' && <th>Team</th>}<th>Return</th><th>Drawdown</th><th>Trades</th></tr></thead>
                <tbody>
                  {[...r.competitors].sort((a, b) => a.placement - b.placement).map((c) => (
                    <tr key={c.id} className={c.isPlayer ? 'me' : ''}>
                      <td className="mono">{c.placement}</td><td>{c.name} {c.isBot && <span className="tag bot" title={c.strategy}>Sim bot</span>}</td>
                      {r.format !== 'solo' && <td>{r.teams[c.teamId].name}</td>}
                      <td className={`mono ${c.metrics.netReturn > 0 ? 'up' : c.metrics.netReturn < 0 ? 'down' : ''}`}>{signedPct(c.metrics.netReturn)}</td>
                      <td className="mono">{pct(c.metrics.maxDrawdown)}</td><td className="mono">{c.metrics.completedTrades}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {tab === 'recap' && <Recap entries={props.recap ?? []} theme={props.theme} chartStyle={props.chartStyle} />}
        {tab === 'lp' && <LpBreakdown {...props} />}
        {tab === 'trades' && (
          <table className="grid trades-table">
            <thead><tr><th>Tier</th><th>Asset</th><th>Opened</th><th>Closed</th><th>Avg exit</th><th>Net P&amp;L</th><th>Max adverse</th><th>Peak exposure</th><th>Closed by</th></tr></thead>
            <tbody>
              {pl.trades.map((t) => (
                <tr key={t.id}>
                  <td><span className={`tier-chip tier-${t.tier}`}>{t.tier}</span></td><td><b>{t.symbol}</b></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td>
                  <td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)} ({signedPct(t.netReturn)})</td>
                  <td className="mono">{pct(t.maxAdverse)}</td><td className="mono">{pct(t.peakExposure, 0)}</td><td>{t.closedBy.replace('_', '-')}</td>
                </tr>
              ))}
              {pl.trades.length === 0 && <tr><td colSpan={9} className="faint">No trades this match.</td></tr>}
            </tbody>
          </table>
        )}
        {tab === 'highlights' && <Highlights result={r} newAchievements={props.newAchievements} />}
      </div>
    </div>
  );
}

function Stat({ label, value, cls = '' }: { label: string; value: string; cls?: string }) {
  return <div className="stat"><div className="caps faint">{label}</div><div className={`mono stat-v ${cls}`}>{value}</div></div>;
}

function LpBreakdown(props: { result: MatchResult; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; reducedMotion: boolean }) {
  const lp = props.result.player.lp;
  const [shown, setShown] = useState(props.reducedMotion ? lp.modifiers.length : 0);
  const done = shown >= lp.modifiers.length;
  const timer = useRef<number>();
  useEffect(() => {
    if (done) { emitAudio('results.lp.total'); if (props.promoted) emitAudio('results.promotion'); return; }
    timer.current = window.setTimeout(() => { emitAudio('results.lp.modifier'); setShown((s) => s + 1); }, 650);
    return () => clearTimeout(timer.current);
  }, [shown, done, props.promoted]);
  return (
    <div className="lp">
      <div className="lp-list">
        {lp.modifiers.slice(0, shown).map((x) => (
          <div key={x.key} className="lp-row">
            <div><div>{x.label}</div><div className="faint">{x.detail}</div></div>
            <div className={`mono lp-pts ${x.points >= 0 ? 'lp-pos' : 'lp-neg'}`}>{x.points >= 0 ? '+' : ''}{x.points} LP</div>
          </div>
        ))}
        {!done && <button className="btn small" onClick={() => setShown(lp.modifiers.length)}>Skip</button>}
        {done && (
          <div className="lp-row lp-total">
            <div>Total{lp.clamped && <span className="faint"> (clamped to match limits)</span>}</div>
            <div className={`mono lp-pts ${lp.total >= 0 ? 'lp-pos' : 'lp-neg'}`}>{lp.total >= 0 ? '+' : ''}{lp.total} LP</div>
          </div>
        )}
      </div>
      {done && (
        <div className="panel rank-prog">
          <div className="caps faint">Rank progression</div>
          <div className="rank-line">
            <span>{rankLabel(props.rankBefore)} · {props.rankBefore.lp} LP</span>
            <span className="faint">→</span>
            <b>{rankLabel(props.rankAfter)} · {props.rankAfter.lp} LP</b>
            {props.promoted && <span className="tag up">Promoted</span>}
            {props.demoted && <span className="tag down">Demoted</span>}
          </div>
          {props.rankAfter.division !== null && <div className="lp-bar"><div style={{ width: `${Math.min(100, props.rankAfter.lp)}%` }} /></div>}
          <p className="faint">Proposed balancing values. Trade tiers do not award LP. Local practice LP is stored on this device only; ranked LP will come from verified server results.</p>
        </div>
      )}
    </div>
  );
}

function Highlights({ result, newAchievements }: { result: MatchResult; newAchievements: string[] }) {
  const t = result.player.trades;
  const best = [...t].sort((a, b) => b.netPnl - a.netPnl)[0];
  const worst = [...t].sort((a, b) => a.netPnl - b.netPnl)[0];
  const biggest = [...t].sort((a, b) => b.entryCost - a.entryCost)[0];
  const protectedExits = t.filter((x) => x.usedProtectiveOrder).length;
  return (
    <div className="hl">
      <div className="panel hl-col">
        <div className="panel-h"><h3>Important decisions</h3></div>
        <div className="hl-list">
          {best && best.netPnl > 0 && <div className="hl-item"><b>Best trade</b> {best.symbol} {signedUsd(best.netPnl)} <span className={`tier-chip tier-${best.tier}`}>{best.tier}</span></div>}
          {worst && worst.netPnl < 0 && <div className="hl-item"><b>Largest loss</b> {worst.symbol} {signedUsd(worst.netPnl)}</div>}
          {biggest && <div className="hl-item"><b>Largest position</b> {biggest.symbol} {usd(biggest.entryCost)} ({pct(biggest.peakExposure, 0)} of equity)</div>}
          <div className="hl-item"><b>Protective exits</b> {protectedExits} of {t.length} trades closed by stop-loss or take-profit</div>
          {t.length === 0 && <div className="faint">No trades were made this match.</div>}
        </div>
      </div>
      <div className="panel hl-col">
        <div className="panel-h"><h3>Significant market events</h3><span className="faint">Revealed after settlement</span></div>
        <div className="hl-list">
          {result.provenance.kind === 'historical' && <div className="faint">This match replayed genuine historical market data. Moves were real market behaviour, not generated events, and no news was shown.</div>}
          {result.events.filter((e) => e.type !== 'noise').map((e) => (
            <div key={e.id} className="hl-item"><span className="mono faint">{simTime(e.time)}</span> <b>{EVENT_LABEL[e.type]}</b> <span className="dim">“{e.title}”</span></div>
          ))}
          {result.events.length === 0 && result.provenance.kind !== 'historical' && <div className="faint">No events this session.</div>}
        </div>
      </div>
      {newAchievements.length > 0 && (
        <div className="panel hl-col">
          <div className="panel-h"><h3>Achievements earned</h3></div>
          <div className="hl-list">
            {newAchievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id)!; return <div key={id} className="hl-item"><b>{a.name}</b> <span className="dim">{a.description}</span></div>; })}
          </div>
        </div>
      )}
    </div>
  );
}

function EquityChart({ curve, start }: { curve: number[]; start: number }) {
  const w = 900, h = 220;
  const step = Math.max(1, Math.floor(curve.length / 450));
  const pts = curve.filter((_, i) => i % step === 0 || i === curve.length - 1);
  const hi = Math.max(start, ...pts), lo = Math.min(start, ...pts);
  const pad = (hi - lo) * 0.1 || 10;
  const y = (v: number) => h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * h;
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * w;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const end = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="equity-chart" preserveAspectRatio="none">
      <line x1="0" x2={w} y1={y(start)} y2={y(start)} stroke="rgba(181,190,185,0.35)" strokeDasharray="4 4" />
      <path d={`${d} L${w} ${h} L0 ${h} Z`} fill={end >= start ? 'rgba(186,255,134,0.07)' : 'rgba(189,115,123,0.08)'} />
      <path d={d} fill="none" stroke={end >= start ? '#baff86' : '#bd737b'} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const IND = { ema20: true, ema50: false, bollinger: false, volume: true };

/** Best and worst trade of the match, each on its asset's chart with entries/exits and the holding period shaded. */
function Recap({ entries, theme, chartStyle }: { entries: RecapEntry[]; theme?: string; chartStyle?: ChartStyle }) {
  if (!entries.length) return <div className="panel pad faint" data-testid="recap-empty">No completed trades this match, so there is nothing to recap. Your next trades will appear here with their entries and exits on the chart.</div>;
  return (
    <div className="recap" data-testid="recap">
      {entries.map((e) => (
        <section key={e.kind} className={`panel recap-card ${e.kind}`}>
          <div className="panel-h">
            <h3>{recapTitle(e)} · {e.trade.symbol}</h3>
            <span><span className={`tier-chip tier-${e.trade.tier}`}>{e.trade.tier}</span> <b className={`mono ${e.trade.netPnl > 0 ? 'up' : e.trade.netPnl < 0 ? 'down' : ''}`}>{signedUsd(e.trade.netPnl)} ({signedPct(e.trade.netReturn)})</b></span>
          </div>
          <div className="recap-chart">
            <CandleChart candles={e.candles} timeframeSec={e.timeframeSec} indicators={IND} markers={e.markers} headlines={[]} sessionOpen={e.sessionOpen} staticView style={chartStyle} themeKey={theme}
              highlights={[{ from: e.trade.openedTime, to: e.trade.closedTime, kind: e.kind, label: recapTitle(e) }]} />
          </div>
          <div className="recap-facts mono">
            <span><span className="faint">Held</span> {simTime(e.trade.openedTime)} → {simTime(e.trade.closedTime)}</span>
            <span><span className="faint">Entry</span> {fmtPrice(e.trade.avgEntryPrice)}</span>
            <span><span className="faint">Exit</span> {fmtPrice(e.trade.avgExitPrice)}</span>
            <span><span className="faint">Worst point</span> {pct(e.trade.maxAdverse)}</span>
            <span><span className="faint">Best point</span> {pct(e.trade.maxFavourable)}</span>
            <span><span className="faint">Fees</span> {usd(e.trade.fees)}</span>
            <span><span className="faint">Closed by</span> {e.trade.closedBy.replace('_', '-')}</span>
          </div>
          <p className="faint recap-note">{lesson(e)}</p>
        </section>
      ))}
    </div>
  );
}

const recapTitle = (e: RecapEntry) => (e.kind === 'best' ? (e.trade.netPnl > 0 ? 'Best trade' : 'Smallest loss') : e.trade.netPnl >= 0 ? 'Smallest win' : 'Worst trade');

/** Plain, factual reading of the trade (no advice, no predictions). */
function lesson(e: RecapEntry) {
  const t = e.trade;
  if (e.kind === 'best') {
    if (t.maxFavourable > t.netReturn + 0.01) return `This trade was up ${pct(t.maxFavourable)} at its best and closed at ${pct(t.netReturn)}: part of the move was given back before the exit.`;
    if (t.usedProtectiveOrder) return 'Protected with a stop-loss or take-profit order while it was open.';
    return `Closed close to its best point (${pct(t.maxFavourable)}).`;
  }
  if (t.maxAdverse < -0.03 && !t.usedProtectiveOrder) return `It fell as far as ${pct(t.maxAdverse)} with no stop-loss attached. A protective order caps how far a trade can run against you.`;
  if (t.fees > Math.abs(t.netPnl) * 0.5) return `Fees were ${usd(t.fees)}, a large share of the result: short in-and-out trades pay the spread and fees twice.`;
  return `Lowest point while open was ${pct(t.maxAdverse)}.`;
}

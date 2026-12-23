import { Coin } from '../components/Coin';
import { useMemo, useState } from 'react';
import type { MatchResult } from '../../core/match/match';
import type { Candle } from '../../core/market/types';
import { buildCoach, type CoachReport, type CoachTrade } from '../../core/learn/coach';
import { drillTimeframe } from '../../core/learn/drills';
import type { MatchView } from '../net/view';
import type { ReviewData } from '../match/review';
import { CandleChart } from './CandleChart';

export type CoachData = { report: CoachReport; candles: Record<string, Candle[]>; tf: number };

/** Build the Coach report after settlement (all candles are revealed by then). */
export function buildCoachFor(match: MatchView, result: MatchResult, review: ReviewData | null): CoachData {
  const mk = match.market;
  const tf = drillTimeframe(mk.totalTicks * mk.config.tickSeconds, mk.config.tickSeconds, 120);
  const candles: Record<string, Candle[]> = {};
  const candlesFor = (s: string) => (candles[s] ??= mk.candles(s, tf, 10_000));
  const missed = review?.topGainer && !review.topGainer.traded ? { symbol: review.topGainer.symbol, change: review.topGainer.change } : null;
  const report = buildCoach({ trades: result.player.trades, metrics: result.player.metrics, candlesFor, missedMover: missed });
  return { report, candles, tf };
}

/** Results → Coach tab. */
export function CoachPanel({ data, onLesson, onDrills }: { data: CoachData; onLesson: (title: string) => void; onDrills: () => void }) {
  const r = data.report;
  const [sel, setSel] = useState<CoachTrade | null>(r.best ?? r.worst ?? r.trades[0] ?? null);
  const chart = useMemo(() => {
    if (!sel) return null;
    const c = data.candles[sel.trade.symbol] ?? [];
    const from = Math.max(0, sel.entryIndex - 40);
    const to = Math.min(c.length, sel.exitIndex + 12);
    return { candles: c.slice(from, to), entry: sel.entryIndex + 1 - from, exit: sel.exitIndex - from };
  }, [sel, data]);
  return (
    <div className="coach" data-testid="coach">
      <section className="panel pad coach-head">
        <div className={`coach-grade g-${r.grade}`}>{r.grade}</div>
        <div>
          <h2>{r.headline}</h2>
          <p className="dim">The Coach checks every trade against the same fixed rules. No guesses about the future.</p>
        </div>
      </section>
      <div className="coach-cols">
        <section className="panel pad">
          <h3 className="coach-h up">What went well</h3>
          {r.strengths.length === 0 && <p className="faint">Nothing stood out this time. Every match is a chance to build one good habit.</p>}
          {r.strengths.map((s) => <div key={s.title} className="coach-note"><b>{s.title}</b><p className="dim">{s.detail}</p></div>)}
        </section>
        <section className="panel pad">
          <h3 className="coach-h gold">Work on</h3>
          {r.improve.length === 0 && <p className="faint">No major leaks. Keep it up.</p>}
          {r.improve.map((s) => <div key={s.title} className="coach-note"><b>{s.title}</b><p className="dim">{s.detail}</p>{s.lesson && <button className="link-btn" onClick={() => onLesson(s.lesson!)}>Lesson: {s.lesson} →</button>}</div>)}
        </section>
        <section className="panel pad">
          <h3 className="coach-h">Next steps</h3>
          <ol className="coach-steps">{r.nextSteps.map((s) => <li key={s}>{s}</li>)}</ol>
          <button className="btn primary small" onClick={onDrills}>Open chart drills</button>
        </section>
      </div>
      {r.trades.length > 0 && (
        <section className="panel coach-trades">
          <div className="panel-h"><h3>Trade by trade</h3><span className="faint">Entry read from the candles before you bought</span></div>
          <div className="coach-tgrid">
            <div className="coach-tlist">
              {r.trades.map((t) => (
                <button key={t.trade.id} className={`coach-trow ${sel === t ? 'on' : ''}`} onClick={() => setSel(t)}>
                  <span className={`coach-q q-${t.quality}`}>{t.quality === 'strong' ? 'Good entry' : t.quality === 'weak' ? 'Weak entry' : 'OK entry'}</span>
                  <span className="cell-coin"><Coin symbol={t.trade.symbol} size={24} /><b>{t.trade.symbol}</b></span>
                  {t === r.best && <span className="tag">Best</span>}{t === r.worst && <span className="tag">Worst</span>}
                  <span className={`mono ${t.trade.netPnl >= 0 ? 'up' : 'down'}`}>{t.trade.netPnl >= 0 ? '+' : '−'}${Math.abs(t.trade.netPnl).toFixed(2)}</span>
                </button>
              ))}
            </div>
            {sel && chart && (
              <div className="coach-detail">
                <CandleChart candles={chart.candles} showSma showVolume height={260} markers={[{ i: chart.entry, kind: 'buy', label: 'Buy' }, { i: Math.max(chart.entry, chart.exit), kind: 'sell', label: 'Sell' }]} />
                <ul className="coach-tnotes">
                  {sel.notes.length === 0 && <li className="faint">Nothing unusual about this trade.</li>}
                  {sel.notes.map((x) => <li key={x}>{x}</li>)}
                </ul>
                {sel.signals.length > 0 && <div className="coach-sigs">{sel.signals.map((s) => <span key={s.key} className={`coach-sig lean-${s.lean}`} title={s.detail}>{s.label}</span>)}</div>}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

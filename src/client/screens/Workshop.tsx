import { useState } from 'react';
import { matchConfigFor } from '../../core/config';
import { backtest, describeStrategy, STRATEGY_TEMPLATES, type BacktestResult, type EntryRule, type StrategySpec } from '../../core/workshop/strategy';
import { Spark } from '../components/Spark';
import { pct, price as fmtPrice, signedUsd, simTime, upDown } from '../format';

const newId = () => `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;

/**
 * Workshop (first version): build a trading strategy from plain rules and backtest it on simulated sessions.
 * Strategies never trade in ranked matches.
 */
export function WorkshopScreen({ strategies, setStrategies }: { strategies: StrategySpec[]; setStrategies: (s: StrategySpec[]) => void }) {
  const [selId, setSelId] = useState<string | null>(strategies[0]?.id ?? null);
  const sel = strategies.find((s) => s.id === selId) ?? null;
  const [result, setResult] = useState<{ id: string; r: BacktestResult; sessions: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState(3);

  const create = (spec: Omit<StrategySpec, 'id'>) => {
    const s = { ...spec, id: newId(), name: strategies.some((x) => x.name === spec.name) ? `${spec.name} ${strategies.length + 1}` : spec.name };
    setStrategies([s, ...strategies]);
    setSelId(s.id);
    setResult(null);
  };
  const update = (patch: Partial<StrategySpec>) => { if (sel) { setStrategies(strategies.map((s) => (s.id === sel.id ? { ...s, ...patch } : s))); setResult(null); } };
  const del = () => { if (!sel) return; const rest = strategies.filter((s) => s.id !== sel.id); setStrategies(rest); setSelId(rest[0]?.id ?? null); setResult(null); };
  const run = () => {
    if (!sel) return;
    setRunning(true);
    // Let the button repaint before the (synchronous, ~0.2 s per session) backtest runs.
    setTimeout(() => {
      const seeds = Array.from({ length: sessions }, (_, i) => `workshop-${i + 1}`);
      setResult({ id: sel.id, r: backtest(sel, matchConfigFor('standard'), seeds), sessions });
      setRunning(false);
    }, 30);
  };
  const res = result && sel && result.id === sel.id ? result.r : null;

  return (
    <div className="page workshop" data-testid="workshop">
      <header className="section-head"><div><h1>Workshop</h1><p>Turn an idea into simple rules and test it on simulated sessions. Strategies never trade for you in ranked matches.</p></div>
        {sel && <div className="section-end"><button className="btn" onClick={() => { setSelId(null); setResult(null); }}>New strategy</button></div>}</header>
      {!sel && (
        <div className="shop-start">
          <h2>{strategies.length ? 'Start another from a template' : 'Pick a template to start'}</h2>
          <div className="shop-tpls">
            {STRATEGY_TEMPLATES.map((t, i) => (
              <button key={t.label} onClick={() => create(t.spec)} data-testid="ws-template"><TemplateArt i={i} /><b>{t.label}</b><span>{t.blurb}</span><em>Use this template</em></button>
            ))}
          </div>
          {strategies.length > 0 ? <>
            <h2>Your strategies</h2>
            <div className="shop-mine">{strategies.map((s) => <button key={s.id} onClick={() => setSelId(s.id)}><b>{s.name}</b><span>{describeStrategy(s)[0]}</span></button>)}</div>
          </> : <ol className="shop-steps">
            <li><b>Set the rules</b><span>When to buy, how much, and when to get out.</span></li>
            <li><b>Run the backtest</b><span>The same sessions every time, so any change comes from your rules.</span></li>
            <li><b>Read the result</b><span>Check the win rate and the worst dip, not just the total.</span></li>
          </ol>}
        </div>
      )}
      {sel && <div className="ws-grid">
        <aside className="panel ws-list rise" style={{ ['--i' as string]: 0 }}>
          <div className="panel-h"><h3>My strategies</h3><span className="faint">{strategies.length}</span></div>
          <div className="ws-items">
            {strategies.map((s) => (
              <button key={s.id} className={`ws-item ${s.id === selId ? 'on' : ''}`} onClick={() => { setSelId(s.id); }}>
                <b>{s.name}</b><span className="faint">{describeStrategy(s)[0]}</span>
              </button>
            ))}
          </div>
        </aside>

          <section className="panel ws-edit rise" style={{ ['--i' as string]: 1 }} key={sel.id}>
            <div className="panel-h">
              <input className="ws-name" value={sel.name} onChange={(e) => update({ name: e.target.value })} aria-label="Strategy name" />
              <button className="btn small danger" onClick={del}>Delete</button>
            </div>
            <div className="pad ws-rules">
              <Rule n="1" title="Which coins">
                <span>Trade</span>
                <select value={sel.universe.kind === 'top' ? String(sel.universe.count) : 'top'} onChange={(e) => update({ universe: { kind: 'top', count: Number(e.target.value) } })}>
                  {[3, 6, 8, 12, 15, 25].map((n) => <option key={n} value={n}>the {n} biggest coins</option>)}
                </select>
              </Rule>
              <Rule n="2" title="When to buy">
                <span>Buy when a coin</span>
                <select value={sel.entry.kind} onChange={(e) => update({ entry: defaultEntry(e.target.value as EntryRule['kind']) })}>
                  <option value="momentum">has risen at least</option><option value="dip">has fallen at least</option>
                  <option value="breakout">makes a new high over</option><option value="trend">short average crosses above long average</option>
                </select>
                {(sel.entry.kind === 'momentum' || sel.entry.kind === 'dip') && <>
                  <Num value={sel.entry.pct} step={0.1} min={0.1} max={20} onChange={(v) => update({ entry: { ...(sel.entry as { kind: 'momentum'; minutes: number; pct: number }), pct: v } })} suffix="%" />
                  <span>in the last</span>
                  <Num value={sel.entry.minutes} step={1} min={1} max={120} onChange={(v) => update({ entry: { ...(sel.entry as { kind: 'momentum'; minutes: number; pct: number }), minutes: v } })} suffix="min" />
                </>}
                {sel.entry.kind === 'breakout' && <><Num value={sel.entry.minutes} step={5} min={5} max={120} onChange={(v) => update({ entry: { kind: 'breakout', minutes: v } })} suffix="min" /></>}
                {sel.entry.kind === 'trend' && <>
                  <span>short</span><Num value={sel.entry.fast} step={1} min={2} max={60} onChange={(v) => update({ entry: { ...(sel.entry as { kind: 'trend'; fast: number; slow: number }), fast: v } })} suffix="min" />
                  <span>long</span><Num value={sel.entry.slow} step={5} min={10} max={120} onChange={(v) => update({ entry: { ...(sel.entry as { kind: 'trend'; fast: number; slow: number }), slow: v } })} suffix="min" />
                </>}
              </Rule>
              <Rule n="3" title="How much">
                <span>Put</span><Num value={Math.round(sel.size * 100)} step={5} min={5} max={100} onChange={(v) => update({ size: v / 100 })} suffix="%" />
                <span>of my money in each trade, at most</span><Num value={sel.maxPositions} step={1} min={1} max={8} onChange={(v) => update({ maxPositions: v })} suffix="coins" />
                <span>at once. Check every</span><Num value={sel.checkEveryMinutes} step={1} min={1} max={30} onChange={(v) => update({ checkEveryMinutes: v })} suffix="min" />
              </Rule>
              <Rule n="4" title="When to sell">
                <Opt label="Stop-loss" on={sel.stopPct !== null} toggle={(on) => update({ stopPct: on ? 2.5 : null })}>
                  <span>sell if it falls</span><Num value={sel.stopPct ?? 2.5} step={0.5} min={0.5} max={30} onChange={(v) => update({ stopPct: v })} suffix="%" />
                </Opt>
                <Opt label="Take profit" on={sel.takeProfitPct !== null} toggle={(on) => update({ takeProfitPct: on ? 4 : null })}>
                  <span>sell if it rises</span><Num value={sel.takeProfitPct ?? 4} step={0.5} min={0.5} max={50} onChange={(v) => update({ takeProfitPct: v })} suffix="%" />
                </Opt>
                <Opt label="Time limit" on={sel.maxHoldMinutes !== null} toggle={(on) => update({ maxHoldMinutes: on ? 30 : null })}>
                  <span>sell after</span><Num value={sel.maxHoldMinutes ?? 30} step={5} min={5} max={120} onChange={(v) => update({ maxHoldMinutes: v })} suffix="min" />
                </Opt>
              </Rule>
              <div className="ws-plain">
                <div className="caps faint">In plain words</div>
                {describeStrategy(sel).map((l) => <p key={l}>{l}</p>)}
              </div>
            </div>
          </section>

        <section className="panel ws-test rise" style={{ ['--i' as string]: 2 }}>
          <div className="panel-h"><h3>Backtest</h3><span className="faint">Simulated sessions · $10,000 each</span></div>
          <div className="pad ws-test-body">
            <div className="ws-run">
              <select value={sessions} onChange={(e) => setSessions(Number(e.target.value))} aria-label="Sessions">
                <option value={3}>3 sessions</option><option value={5}>5 sessions</option><option value={8}>8 sessions</option>
              </select>
              <button className="btn primary" onClick={run} disabled={!sel || running} data-testid="ws-run">{running ? 'Testing…' : 'Run backtest'}</button>
            </div>
            {!res && <p className="faint">Each session replays 2 hours of simulated market, the same kind of session a match uses. The same strategy on the same sessions always gives the same result, so you can compare changes fairly.</p>}
            {res && (
              <div className="ws-res" data-testid="ws-result">
                <div className="ws-verdict">
                  <div><span className="caps faint">Average result</span><b className={`mono ${res.avgReturn > 0 ? 'up' : res.avgReturn < 0 ? 'down' : ''}`}>{upDown(res.avgReturn)}</b></div>
                  <div><span className="caps faint">Just holding {res.runs[0]?.buyHoldSymbol}</span><b className="mono">{upDown(res.avgBuyHold)}</b></div>
                </div>
                <p className={`ws-verdict-line ${res.avgReturn > res.avgBuyHold ? 'up' : 'down'}`}>{res.avgReturn > res.avgBuyHold ? 'Beat simply holding over these sessions.' : 'Did worse than simply holding over these sessions.'}</p>
                <div className="ws-stats">
                  <span><span className="faint">Trades</span> <b className="mono">{res.totalTrades}</b></span>
                  <span><span className="faint">Won</span> <b className="mono">{res.winRate === null ? '—' : pct(res.winRate, 0)}</b></span>
                  <span><span className="faint">Worst dip</span> <b className="mono">{pct(res.worstDrawdown)}</b></span>
                </div>
                <Spark series={res.runs.map((r, i) => ({ values: r.equityCurve, cls: `c${i % 5}` }))} baseline={10_000} height={150} className="ws-spark" />
                <div className="ws-runs">
                  {res.runs.map((r, i) => <span key={r.seed} className={`ws-run-chip c${i % 5}`}>Session {i + 1} <b className={`mono ${r.metrics.netReturn > 0 ? 'up' : r.metrics.netReturn < 0 ? 'down' : ''}`}>{upDown(r.metrics.netReturn, 1)}</b></span>)}
                </div>
                <details className="ws-trades">
                  <summary>Show trades from session 1</summary>
                  <table className="grid"><thead><tr><th>Coin</th><th>Bought</th><th>Sold</th><th>Sold at</th><th>Result</th></tr></thead>
                    <tbody>{res.runs[0].trades.slice(0, 40).map((t) => <tr key={t.id}><td><b>{t.symbol}</b></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td><td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)}</td></tr>)}
                      {res.runs[0].trades.length === 0 && <tr><td colSpan={5} className="faint">No trades: the buy rule never fired. Try a lower threshold.</td></tr>}</tbody></table>
                </details>
                <p className="faint small-note">Past results on simulated sessions don't promise anything about future matches.</p>
              </div>
            )}
          </div>
        </section>
      </div>}
    </div>
  );
}

/** The shape each template looks for. Drawn by hand, not market data. */
const TEMPLATE_ART = [
  ['M0 74 40 66 70 70 110 48 140 54 180 30 210 36 250 14 300 4', 'var(--null-green)'],
  ['M0 18 40 14 80 20 110 16 140 64 160 72 185 50 215 54 250 32 300 24', 'var(--historical)'],
  ['M0 62 40 48 75 58 115 44 150 54 185 42 205 20 235 24 265 10 300 6', 'var(--amethyst)'],
  ['M0 66 60 60 100 64 150 44 200 40 250 22 300 14', 'var(--gold)'],
] as const;
function TemplateArt({ i }: { i: number }) {
  const [d, color] = TEMPLATE_ART[i % TEMPLATE_ART.length];
  return <svg className="shop-art" viewBox="-2 0 304 80" preserveAspectRatio="none" aria-hidden>{i === 2 && <path d="M0 40H300" stroke={color} strokeOpacity="0.45" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}<path d={d} fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>;
}

function defaultEntry(kind: EntryRule['kind']): EntryRule {
  if (kind === 'momentum') return { kind, minutes: 10, pct: 1.2 };
  if (kind === 'dip') return { kind, minutes: 15, pct: 2 };
  if (kind === 'breakout') return { kind, minutes: 30 };
  return { kind: 'trend', fast: 10, slow: 40 };
}

function Rule({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return <div className="ws-rule"><div className="ws-rule-n mono">{n}</div><div><div className="ws-rule-t">{title}</div><div className="ws-rule-body">{children}</div></div></div>;
}
function Num({ value, onChange, step, min, max, suffix }: { value: number; onChange: (v: number) => void; step: number; min: number; max: number; suffix?: string }) {
  return <span className="ws-num"><input type="number" className="mono" value={value} step={step} min={min} max={max} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v))); }} />{suffix && <span className="faint">{suffix}</span>}</span>;
}
function Opt({ label, on, toggle, children }: { label: string; on: boolean; toggle: (on: boolean) => void; children: React.ReactNode }) {
  return <div className={`ws-opt ${on ? 'on' : ''}`}><label className="switch"><input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} /><i /></label><b>{label}</b>{on && children}</div>;
}

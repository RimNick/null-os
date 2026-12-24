import { useEffect, useRef, useState } from 'react';
import { matchConfigFor } from '../../core/config';
import { buildUniverse } from '../../core/market/assets';
import {
  ALL_IN_ROCKET, backtestOnce, defaultEntry, describeStrategy, GREED_NAMES, greedOf, rulesForGreed, STRATEGY_TEMPLATES, summarise, TEST_MARKETS, testSession, withStyle,
  type BacktestResult, type BacktestRun, type EntryRule, type Greed, type StrategySpec, type TestMarketId,
} from '../../core/workshop/strategy';
import { BotFigure, BOT_LOOK } from '../art/BotFigure';
import { Spark } from '../components/Spark';
import { pct, price as fmtPrice, signedUsd, simTime, upDown } from '../format';
import './workshop.css';

const newId = () => `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
const COINS = buildUniverse().filter((a) => !a.assetClass);
const SMALL_COUNT = COINS.filter((a) => a.tier >= 3).length;
const GREEDS: Greed[] = [1, 2, 3, 4, 5];

/**
 * Workshop: make a trading bot and test it. Simple asks three things (what to buy, which coins, how greedy); Advanced
 * holds every rule behind them. Both edit the same StrategySpec. Bots never trade in ranked matches.
 */
export function WorkshopScreen({ strategies, setStrategies }: { strategies: StrategySpec[]; setStrategies: (s: StrategySpec[]) => void }) {
  const [selId, setSelId] = useState<string | null>(strategies[0]?.id ?? null);
  const sel = strategies.find((s) => s.id === selId) ?? null;
  const [view, setView] = useState<'simple' | 'advanced'>('simple');

  const create = (spec: Omit<StrategySpec, 'id'>) => {
    let name = spec.name;
    for (let n = 2; strategies.some((x) => x.name === name); n++) name = `${spec.name} ${n}`;
    const s = { ...spec, id: newId(), name };
    setStrategies([s, ...strategies]);
    setSelId(s.id);
    setView('simple');
  };
  const update = (patch: Partial<StrategySpec>) => { if (sel) setStrategies(strategies.map((s) => (s.id === sel.id ? { ...s, ...patch } : s))); };
  const del = () => { if (!sel) return; const rest = strategies.filter((s) => s.id !== sel.id); setStrategies(rest); setSelId(rest[0]?.id ?? null); };

  return (
    <div className="page workshop" data-testid="workshop">
      <header className="section-head"><div><h1>Workshop</h1><p>Make a bot that trades for you. Use it from Autopilot in Casual, bot matches and Personal Trading, never in Ranked.</p></div>
        {sel && <div className="section-end"><button className="btn" onClick={() => setSelId(null)} data-testid="ws-new">New bot</button></div>}</header>
      {!sel && (
        <div className="bot-start">
          <h2>What should your bot buy?</h2>
          <p className="dim">Pick one to start. You can change everything afterwards.</p>
          <div className="bot-kinds big">
            {STRATEGY_TEMPLATES.map((t) => (
              <button key={t.label} onClick={() => create(t.spec)} data-testid="ws-template"><span className="bot-stand"><BotFigure kind={t.spec.entry.kind} greed={greedOf(t.spec as StrategySpec) ?? 3} /></span><b>{t.label}</b><span>{t.blurb}</span></button>
            ))}
          </div>
          <button className="bot-allin" onClick={() => create(ALL_IN_ROCKET)} data-testid="ws-allin">
            <BotFigure kind="rocket" greed={5} />
            <span><b>All-in rocket</b><span>Puts all its money on one small coin that is taking off, and holds on for +300%. It can win big or lose a lot.</span></span>
            <em>Make this bot</em>
          </button>
          {strategies.length > 0 && <>
            <h2>Your bots</h2>
            <div className="shop-mine">{strategies.map((s) => <button key={s.id} onClick={() => setSelId(s.id)}><BotFigure kind={s.entry.kind} greed={greedOf(s) ?? 3} /><span><b>{s.name}</b><span>{summaryOf(s)}</span></span></button>)}</div>
          </>}
        </div>
      )}
      {sel && <div className="ws-grid">
        <aside className="ws-side rise" style={{ ['--i' as string]: 0 }}>
          <div className="bench" style={{ color: BOT_LOOK[sel.entry.kind].color }}>
            <BotFigure key={sel.entry.kind} kind={sel.entry.kind} greed={greedOf(sel) ?? 3} />
            <div className="bench-top" /><b>{sel.name || 'My bot'}</b><span>{summaryOf(sel)}</span>
          </div>
          <div className="ws-list"><div className="panel-h"><h3>My bots</h3><span className="faint">{strategies.length}</span></div>
          <div className="ws-items">
            {strategies.map((s) => (
              <button key={s.id} className={`ws-item ${s.id === selId ? 'on' : ''}`} onClick={() => setSelId(s.id)}>
                <BotFigure kind={s.entry.kind} greed={greedOf(s) ?? 3} /><span><b>{s.name}</b><span className="faint">{summaryOf(s)}</span></span>
              </button>
            ))}
          </div></div>
        </aside>

        <section className="panel ws-edit rise" style={{ ['--i' as string]: 1 }} key={sel.id}>
          <div className="panel-h">
            <input className="ws-name" value={sel.name} maxLength={40} onChange={(e) => update({ name: e.target.value })} onBlur={() => { if (!sel.name.trim()) update({ name: 'My bot' }); }} aria-label="Bot name" />
            <button className="btn small danger" onClick={del}>Delete</button>
          </div>
          <div className="bot-tabs" role="tablist">
            {(['simple', 'advanced'] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)} data-testid={`ws-${v}`}>{v === 'simple' ? 'Simple' : 'Advanced'}</button>)}
          </div>
          <div className="pad ws-rules">
            {view === 'simple' ? <Simple bot={sel} update={update} /> : <Advanced bot={sel} update={update} />}
            <div className="ws-plain">
              <div className="caps faint">What your bot does</div>
              {describeStrategy(sel).map((l) => <p key={l}>{l}</p>)}
            </div>
          </div>
        </section>

        <TestPanel key={`t-${sel.id}`} bot={sel} />
      </div>}
    </div>
  );
}

const styleOf = (s: StrategySpec) => STRATEGY_TEMPLATES.find((t) => t.spec.entry.kind === s.entry.kind)?.label ?? '';
const greedName = (s: StrategySpec) => { const g = greedOf(s); return g ? GREED_NAMES[g] : 'Your own rules'; };
const summaryOf = (s: StrategySpec) => `${styleOf(s)} · ${greedName(s)}`;

type Edit = { bot: StrategySpec; update: (patch: Partial<StrategySpec>) => void };

/** Three questions. Each answer writes the ordinary rules that Advanced shows. */
function Simple({ bot, update }: Edit) {
  const greed = greedOf(bot);
  const pickStyle = (kind: EntryRule['kind']) => {
    if (kind === bot.entry.kind) return;
    // Rockets happen in small coins; the other styles need coins that are cheap to trade. A hand-picked list is kept.
    const universe: StrategySpec['universe'] = bot.universe.kind === 'list' ? bot.universe : kind === 'rocket' ? { kind: 'small' } : bot.universe.kind === 'small' ? { kind: 'top', count: 15 } : bot.universe;
    update({ ...withStyle(bot, kind), universe });
  };
  return <>
    <section className="bot-q">
      <h3>What should it buy?</h3>
      <div className="bot-kinds">
        {STRATEGY_TEMPLATES.map((t, i) => {
          const on = bot.entry.kind === t.spec.entry.kind;
          return <button key={t.label} className={on ? 'on' : ''} aria-pressed={on} title={t.blurb} onClick={() => pickStyle(t.spec.entry.kind)} data-testid={`ws-style-${t.spec.entry.kind}`}><TemplateArt i={i} /><b>{t.label}</b><span>{t.blurb}</span></button>;
        })}
      </div>
    </section>
    <section className="bot-q">
      <h3>Which coins?</h3>
      <CoinChoice bot={bot} update={update} />
    </section>
    <section className="bot-q">
      <h3>How greedy is it?</h3>
      <div className={`bot-greed g${greed ?? 0}`} role="group" aria-label="Greed">
        {GREEDS.map((g) => <button key={g} className={greed === g ? 'on' : greed && g < greed ? 'under' : ''} aria-pressed={greed === g} onClick={() => update(rulesForGreed(bot.entry.kind, g))} data-testid={`ws-greed-${g}`}><i />{GREED_NAMES[g]}</button>)}
      </div>
      {!greed && <p className="dim">You set these rules yourself in Advanced. Picking a level replaces them.</p>}
      <dl className="bot-facts">
        <div><dt>Bets on each coin</dt><dd>{Math.round(bot.size * 100)}% of its money</dd></div>
        <div><dt>Coins at once</dt><dd>{bot.maxPositions}</dd></div>
        <div><dt>Takes profit at</dt><dd>{bot.takeProfitPct === null ? 'No target' : `+${bot.takeProfitPct}%`}</dd></div>
        <div><dt>Cuts a loss at</dt><dd>{bot.stopPct === null ? 'Never' : `−${bot.stopPct}%`}</dd></div>
      </dl>
      {bot.size >= 0.9 && <p className="bot-warn"><b>Everything rides on one coin.</b> {bot.stopPct === null ? 'With no stop-loss, one bad coin can take most of its money.' : `One bad trade costs about ${bot.stopPct}% of its money, sometimes more, and it can happen several times in a match.`}{(bot.takeProfitPct ?? 0) >= 300 ? ` Most coins never reach +${bot.takeProfitPct}%.` : ''}</p>}
    </section>
  </>;
}

function CoinChoice({ bot, update }: Edit) {
  const u = bot.universe;
  const choices: Array<{ label: string; note: string; on: boolean; set: StrategySpec['universe'] }> = [
    { label: 'Biggest coins', note: 'The top 8. Steadier.', on: u.kind === 'top' && u.count === 8, set: { kind: 'top', count: 8 } },
    { label: 'More coins', note: 'The top 15. More chances.', on: u.kind === 'top' && u.count === 15, set: { kind: 'top', count: 15 } },
    { label: 'Small coins', note: `${SMALL_COUNT} coins with the wildest moves.`, on: u.kind === 'small', set: { kind: 'small' } },
    { label: 'I choose', note: u.kind === 'list' ? `${u.symbols.length} picked.` : 'Pick them yourself.', on: u.kind === 'list', set: u.kind === 'list' ? u : { kind: 'list', symbols: ['BTC', 'ETH'] } },
  ];
  return <>
    <div className="bot-coins">{choices.map((c) => <button key={c.label} className={c.on ? 'on' : ''} aria-pressed={c.on} onClick={() => update({ universe: c.set })}><b>{c.label}</b><span>{c.note}</span></button>)}</div>
    {u.kind === 'top' && u.count !== 8 && u.count !== 15 && <p className="dim">Set in Advanced: the {u.count} biggest coins.</p>}
    {u.kind === 'list' && <CoinPicker symbols={u.symbols} set={(symbols) => update({ universe: { kind: 'list', symbols } })} />}
  </>;
}

/** The match server accepts at most this many hand-picked coins (sanitizeSpec). */
const MAX_PICKED = 30;
function CoinPicker({ symbols, set }: { symbols: string[]; set: (s: string[]) => void }) {
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  const shown = COINS.filter((a) => !find || a.symbol.toLowerCase().includes(find) || a.name.toLowerCase().includes(find));
  return (
    <div className="bot-pick">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a coin" aria-label="Find a coin" />
      <div>
        {shown.map((a) => {
          const on = symbols.includes(a.symbol);
          return <button key={a.symbol} className={on ? 'on' : ''} aria-pressed={on} title={a.name} disabled={on ? symbols.length === 1 : symbols.length >= MAX_PICKED} onClick={() => set(on ? symbols.filter((s) => s !== a.symbol) : [...symbols, a.symbol])}>{a.symbol}</button>;
        })}
        {!shown.length && <span className="dim">No coin matches that.</span>}
      </div>
    </div>
  );
}

/** Every rule, with its exact number. */
function Advanced({ bot, update }: Edit) {
  const e = bot.entry, u = bot.universe;
  return <>
    <Rule n="1" title="Which coins">
      <span>Trade</span>
      <select value={u.kind === 'top' ? String(u.count) : u.kind} aria-label="Coins" onChange={(ev) => { const v = ev.target.value; update({ universe: v === 'small' ? { kind: 'small' } : v === 'list' ? { kind: 'list', symbols: ['BTC', 'ETH'] } : { kind: 'top', count: Number(v) } }); }}>
        {[...new Set([3, 6, 8, 12, 15, 25, ...(u.kind === 'top' ? [u.count] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>the {n} biggest coins</option>)}
        <option value="small">small coins</option><option value="list">coins I choose</option>
      </select>
      {u.kind === 'list' && <CoinPicker symbols={u.symbols} set={(symbols) => update({ universe: { kind: 'list', symbols } })} />}
    </Rule>
    <Rule n="2" title="When to buy">
      <span>Buy when a coin</span>
      <select value={e.kind} aria-label="Buy rule" onChange={(ev) => update({ entry: defaultEntry(ev.target.value as EntryRule['kind']) })}>
        <option value="momentum">has risen at least</option><option value="dip">has fallen at least</option>
        <option value="breakout">makes a new high over</option><option value="trend">short average crosses above long average</option>
        <option value="rocket">is taking off, up at least</option>
      </select>
      {(e.kind === 'momentum' || e.kind === 'dip') && <>
        <Num value={e.pct} step={0.1} min={0.1} max={20} onChange={(v) => update({ entry: { ...e, pct: v } })} suffix="%" />
        <span>in the last</span>
        <Num value={e.minutes} step={1} min={1} max={120} onChange={(v) => update({ entry: { ...e, minutes: v } })} suffix="min" />
      </>}
      {e.kind === 'rocket' && <>
        <Num value={e.pct} step={1} min={1} max={100} onChange={(v) => update({ entry: { ...e, pct: v } })} suffix="%" />
        <span>in the last</span>
        <Num value={e.minutes} step={1} min={1} max={30} onChange={(v) => update({ entry: { ...e, minutes: v } })} suffix="min" />
        <span>on at least</span>
        <Num value={e.volume} step={1} min={1} max={50} onChange={(v) => update({ entry: { ...e, volume: v } })} suffix="times its normal volume" />
      </>}
      {e.kind === 'breakout' && <Num value={e.minutes} step={5} min={5} max={120} onChange={(v) => update({ entry: { kind: 'breakout', minutes: v } })} suffix="min" />}
      {e.kind === 'trend' && <>
        <span>short</span><Num value={e.fast} step={1} min={2} max={60} onChange={(v) => update({ entry: { ...e, fast: v, slow: Math.max(e.slow, v + 1) } })} suffix="min" />
        <span>long</span><Num value={e.slow} step={5} min={e.fast + 1} max={120} onChange={(v) => update({ entry: { ...e, slow: v } })} suffix="min" />
      </>}
    </Rule>
    <Rule n="3" title="How much">
      <span>Put</span><Num value={Math.round(bot.size * 100)} step={5} min={5} max={100} onChange={(v) => update({ size: v / 100 })} suffix="%" />
      <span>of its money in each trade, at most</span><Num value={bot.maxPositions} step={1} min={1} max={8} onChange={(v) => update({ maxPositions: Math.round(v) })} suffix="coins" />
      <span>at once. Look every</span><Num value={bot.checkEveryMinutes} step={0.5} min={0.5} max={30} onChange={(v) => update({ checkEveryMinutes: v })} suffix="min" />
    </Rule>
    <Rule n="4" title="When to sell">
      <Opt label="Stop-loss" on={bot.stopPct !== null} toggle={(on) => update({ stopPct: on ? 2.5 : null })}>
        <span>sell if it falls</span><Num value={bot.stopPct ?? 2.5} step={0.5} min={0.5} max={50} onChange={(v) => update({ stopPct: v })} suffix="%" />
      </Opt>
      <Opt label="Take profit" on={bot.takeProfitPct !== null} toggle={(on) => update({ takeProfitPct: on ? 4 : null })}>
        <span>sell if it rises</span><Num value={bot.takeProfitPct ?? 4} step={0.5} min={0.5} max={1000} onChange={(v) => update({ takeProfitPct: v })} suffix="%" />
      </Opt>
      <Opt label="Trailing stop" on={!!bot.trailPct} toggle={(on) => update({ trailPct: on ? 5 : null })}>
        <span>sell if it drops</span><Num value={bot.trailPct ?? 5} step={0.5} min={0.5} max={60} onChange={(v) => update({ trailPct: v })} suffix="% from its best price" />
      </Opt>
      <Opt label="Time limit" on={bot.maxHoldMinutes !== null} toggle={(on) => update({ maxHoldMinutes: on ? 30 : null })}>
        <span>sell after</span><Num value={bot.maxHoldMinutes ?? 30} step={5} min={1} max={120} onChange={(v) => update({ maxHoldMinutes: v })} suffix="min" />
      </Opt>
    </Rule>
  </>;
}

/** Runs the bot on practice matches, one per step so the window stays responsive, and keeps the last score to compare with. */
function TestPanel({ bot }: { bot: StrategySpec }) {
  const [sessions, setSessions] = useState(5);
  const [on, setOn] = useState<TestMarketId>('normal');
  const [done, setDone] = useState<number | null>(null);
  const [result, setResult] = useState<{ key: string; test: string; r: BacktestResult } | null>(null);
  const [before, setBefore] = useState<number | null>(null);
  const { name: _name, ...rules } = bot;
  const test = `${on}:${sessions}`, key = `${test}:${JSON.stringify(rules)}`;
  const latest = useRef(key);
  latest.current = key;
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = () => {
    const cfg = matchConfigFor('standard'), runs: BacktestRun[] = [];
    const step = () => {
      if (latest.current !== key) { setDone(null); return; } // the bot or the test changed meanwhile
      if (runs.length === sessions) {
        setBefore(result && result.test === test && result.key !== key ? result.r.avgReturn : null);
        setResult({ key, test, r: summarise(runs) });
        setDone(null);
        return;
      }
      const seed = `workshop-${runs.length + 1}`, t = testSession(on, seed, cfg);
      runs.push(backtestOnce(bot, seed, t.cfg, t.market));
      setDone(runs.length);
      timer.current = window.setTimeout(step, 20);
    };
    setDone(0);
    timer.current = window.setTimeout(step, 30);
  };
  const stale = !!result && result.key !== key;
  const res = result?.r;
  const returns = res ? res.runs.map((r) => r.metrics.netReturn) : [];

  return (
    <section className="panel ws-test rise" style={{ ['--i' as string]: 2 }}>
      <div className="panel-h"><h3>Test your bot</h3><span className="faint">Practice market</span></div>
      <div className="pad ws-test-body">
        <div className="bot-testset">
          <label>Market<select value={on} onChange={(e) => setOn(e.target.value as TestMarketId)}>{TEST_MARKETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label>Matches<select value={sessions} onChange={(e) => setSessions(Number(e.target.value))}>{[3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        </div>
        <button className="btn primary bot-run" onClick={run} disabled={done !== null} data-testid="ws-run">{done !== null ? `Testing match ${Math.min(done + 1, sessions)} of ${sessions}` : stale ? 'Test the changes' : 'Test my bot'}</button>
        {!res && <p className="dim">Your bot plays {sessions} full practice matches with $10,000 each, in a few seconds. The matches are the same every time, so a better score comes from a better bot.</p>}
        {res && (
          <div className={`ws-res ${stale ? 'stale' : ''}`} data-testid="ws-result">
            {stale && <p className="dim">You changed the bot or the test since this result.</p>}
            <div className="ws-verdict">
              <div><span className="caps faint">Average match</span><b className={`mono ${res.avgReturn > 0 ? 'up' : res.avgReturn < 0 ? 'down' : ''}`}>{upDown(res.avgReturn)}</b></div>
              <div><span className="caps faint">Just holding {res.runs[0]?.buyHoldSymbol}</span><b className="mono">{upDown(res.avgBuyHold)}</b></div>
            </div>
            {before !== null && !stale && <p className={`ws-verdict-line ${res.avgReturn > before ? 'up' : res.avgReturn < before ? 'down' : ''}`}>{res.avgReturn > before ? 'Better than' : res.avgReturn < before ? 'Worse than' : 'The same as'} your last version ({upDown(before)}).</p>}
            {res.totalTrades === 0 && <p>It never traded. Try more coins, or an easier buy rule in Advanced.</p>}
            <div className="ws-stats">
              <span><span className="faint">Best match</span> <b className="mono">{upDown(Math.max(...returns), 0)}</b></span>
              <span><span className="faint">Worst match</span> <b className="mono">{upDown(Math.min(...returns), 0)}</b></span>
              <span><span className="faint">Trades won</span> <b className="mono">{res.winRate === null ? 'None' : pct(res.winRate, 0)}</b></span>
            </div>
            <Spark series={res.runs.map((r, i) => ({ values: r.equityCurve, cls: `c${i % 5}` }))} baseline={10_000} height={150} className="ws-spark" />
            <div className="ws-runs">
              {res.runs.map((r, i) => <span key={r.seed} className={`ws-run-chip c${i % 5}`}>Match {i + 1} <b className={`mono ${r.metrics.netReturn > 0 ? 'up' : r.metrics.netReturn < 0 ? 'down' : ''}`}>{upDown(r.metrics.netReturn, 1)}</b></span>)}
            </div>
            <details className="ws-trades">
              <summary>Show trades from match 1</summary>
              <table className="grid"><thead><tr><th>Coin</th><th>Bought</th><th>Sold</th><th>Sold at</th><th>Result</th></tr></thead>
                <tbody>{res.runs[0].trades.slice(0, 40).map((t) => <tr key={t.id}><td><b>{t.symbol}</b></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td><td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)}</td></tr>)}
                  {res.runs[0].trades.length === 0 && <tr><td colSpan={5} className="faint">No trades in this match.</td></tr>}</tbody></table>
            </details>
            <p className="faint small-note">These are simulated matches. A real one can go very differently.</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** The shape each template looks for. Drawn by hand, not market data. */
const TEMPLATE_ART = [
  ['M0 74 40 66 70 70 110 48 140 54 180 30 210 36 250 14 300 4', 'var(--null-green)'],
  ['M0 18 40 14 80 20 110 16 140 64 160 72 185 50 215 54 250 32 300 24', 'var(--historical)'],
  ['M0 62 40 48 75 58 115 44 150 54 185 42 205 20 235 24 265 10 300 6', 'var(--amethyst)'],
  ['M0 66 60 60 100 64 150 44 200 40 250 22 300 14', BOT_LOOK.trend.color],
  ['M0 74 60 71 110 73 150 66 180 68 215 44 235 50 270 14 300 2', BOT_LOOK.rocket.color],
] as const;
function TemplateArt({ i }: { i: number }) {
  const [d, color] = TEMPLATE_ART[i % TEMPLATE_ART.length];
  return <svg className="shop-art" viewBox="-2 0 304 80" preserveAspectRatio="none" aria-hidden>{i === 2 && <path d="M0 40H300" stroke={color} strokeOpacity="0.45" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}<path d={d} fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>;
}

function Rule({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return <div className="ws-rule"><div className="ws-rule-n mono">{n}</div><div><div className="ws-rule-t">{title}</div><div className="ws-rule-body">{children}</div></div></div>;
}
/** A number box you can type in freely: the value is checked when you leave the box or press Enter. */
function Num({ value, onChange, step, min, max, suffix }: { value: number; onChange: (v: number) => void; step: number; min: number; max: number; suffix?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const inRange = (v: number) => v >= min && v <= max;
  const commit = () => { const v = Number(draft); if (draft !== null && draft.trim() !== '' && Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v))); setDraft(null); };
  return <span className="ws-num"><input type="number" className="mono" value={draft ?? value} step={step} min={min} max={max} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
    onChange={(e) => { setDraft(e.target.value); const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v) && inRange(v)) onChange(v); }} />{suffix && <span className="faint">{suffix}</span>}</span>;
}
function Opt({ label, on, toggle, children }: { label: string; on: boolean; toggle: (on: boolean) => void; children: React.ReactNode }) {
  return <div className={`ws-opt ${on ? 'on' : ''}`}><label className="switch"><input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} /><i /></label><b>{label}</b>{on && children}</div>;
}

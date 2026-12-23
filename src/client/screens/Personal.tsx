import { useState } from 'react';
import { LENGTH_CHOICES, type LengthChoice, MATCH_LENGTH_PRESETS, presetMarketSeconds, type MatchLengthPreset } from '../../core/config';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { signedUsd, upDown, usd, pct } from '../format';
import type { JournalEntry } from '../state/local';
import './personal.css';

/** One practice focus per session, rotating with the journal length (tied to Academy lessons). */
const FOCUS = [
  { title: 'Only buy with two signals', text: 'Before every entry, name two reasons (trend up, bounce off support, RSI turning up, volume rising). No second reason, no trade.', lesson: 'When to buy: stacking signals' },
  { title: 'Set the stop first', text: 'Decide where you are wrong before you click Buy. Size the position so that stop costs no more than 1% of your capital.', lesson: 'Stops and position size' },
  { title: 'Take half at 2R', text: 'When a trade reaches twice what you risked, sell half and move the stop to your entry price. Let the rest run.', lesson: 'Taking profit' },
  { title: 'Three trades, no more', text: 'Pick your three best setups of the session and skip everything else. Fewer, better trades usually beat many.', lesson: 'Trading psychology' },
  { title: 'Trade the reaction, not the headline', text: 'When news hits, wait for the next two candles to show which way the market actually goes before acting.', lesson: 'News and volatility' },
];

const START = 10_000;
const tone = (v: number | null) => (v && v > 0 ? 'up' : v && v < 0 ? 'down' : '');
const day = (at: string) => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** What each market is, as a picture: rolled dice for made-up prices, an hourglass for a real day out of the past. */
function MarketArt({ kind }: { kind: 'practice' | 'historical' }) {
  return (
    <svg className="dk-art" viewBox="0 0 200 150" aria-hidden>
      {[18, 38, 58, 142, 162, 182].map((x, i) => <g key={x} fill="currentColor" fillOpacity={0.14 + (i % 3) * 0.05}><rect x={x - 6} y={96 - ((i * 23) % 50)} width="12" height="60" /><rect x={x - 1} y={82 - ((i * 23) % 50)} width="2" height="90" /></g>)}
      {kind === 'practice' ? <>
        <g transform="rotate(-9 86 88)"><path d="M56 62l30-14 30 14v40l-30 14-30-14z" fill="#0c1510" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" /><path d="M56 62l30 14 30-14M86 76v40" stroke="currentColor" strokeWidth="3" fill="none" /><path d="M86 48l30 14-30 14-30-14z" fill="currentColor" fillOpacity="0.4" /><g fill="currentColor"><ellipse cx="86" cy="62" rx="5" ry="3" /><circle cx="66" cy="78" r="3.4" /><circle cx="76" cy="100" r="3.4" /><circle cx="101" cy="90" r="4" /></g></g>
        <g transform="rotate(12 124 60) translate(20 -26) scale(.8)"><path d="M100 72l26-12 26 12v36l-26 12-26-12z" fill="#0c1510" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" /><path d="M100 72l26 12 26-12M126 84v36" stroke="currentColor" strokeWidth="3.4" fill="none" /><path d="M126 60l26 12-26 12-26-12z" fill="currentColor" fillOpacity="0.4" /><g fill="currentColor"><circle cx="108" cy="88" r="3" /><circle cx="118" cy="104" r="3" /><circle cx="134" cy="106" r="3" /><circle cx="145" cy="86" r="3" /><circle cx="139" cy="96" r="3" /></g></g>
      </> : <>
        <path d="M66 24h68M66 126h68" stroke="currentColor" strokeWidth="8" strokeLinecap="round" /><path d="M74 28h52v14q0 16-20 33 20 17 20 33v14H74v-14q0-16 20-33-20-17-20-33z" fill="#0c1510" stroke="currentColor" strokeWidth="3.6" /><path d="M82 48h36q-4 11-18 23-14-12-18-23zM80 118q4-18 20-24 16 6 20 24z" fill="currentColor" fillOpacity="0.75" /><path d="M100 70v26" stroke="currentColor" strokeWidth="2.4" strokeDasharray="4 4" />
      </>}
    </svg>
  );
}

/** Your finished sessions as columns up or down from the middle line, oldest first. Real results only. */
function Sessions({ entries, height }: { entries: JournalEntry[]; height: number }) {
  const list = entries.slice(0, 14).reverse(), top = Math.max(0.01, ...list.map((e) => Math.abs(e.netReturn)));
  const w = 560, slot = w / Math.max(8, list.length), mid = height / 2;
  return (
    <svg className="dk-chart" viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`Your last ${list.length} sessions`}>
      {[0.12, 0.5, 0.88].map((k) => <path key={k} d={`M0 ${height * k}H${w}`} stroke="currentColor" strokeOpacity={k === 0.5 ? 0.4 : 0.12} strokeWidth="1.5" />)}
      {list.map((e, i) => { const h = Math.max(4, (Math.abs(e.netReturn) / top) * (mid - 14)); return <rect key={e.id} x={i * slot + slot * 0.2} width={slot * 0.6} y={e.netReturn >= 0 ? mid - h : mid} height={h} rx="2" fill={e.netReturn >= 0 ? 'var(--up)' : 'var(--down)'}><title>{`${day(e.at)}: ${upDown(e.netReturn)}`}</title></rect>; })}
    </svg>
  );
}

/** The things on the desk. PROVISIONAL ORIGINAL VECTOR ART. */
function DeskTop() {
  return (
    <div className="dk-desk" aria-hidden>
      <svg viewBox="0 0 1500 120" preserveAspectRatio="xMidYMin meet">
        <path d="M520 44h460l34 46H486z" fill="#0d1511" /><path d="M486 90h528v8H486z" fill="#070c09" />{Array.from({ length: 4 }, (_, r) => <g key={r}>{Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${532 - r * 7 + i * (27.2 + r * 0.9)} ${49 + r * 10}h${23 + r * 0.8}v7h${-23 - r * 0.8}z`} fill={r === 3 && i > 4 && i < 11 ? '#3a5340' : '#22332a'} />)}</g>)}
        <path d="M1070 60q26-14 52 0l8 26q-34 16-68 0z" fill="#1a2820" /><path d="M1096 54v18" stroke="#baff86" strokeWidth="3" />
        <g transform="translate(1290 -6)"><path d="M0 14h62v52q0 14-14 14H14Q0 80 0 66z" fill="#dfe6da" /><path d="M62 26q28 0 24 20-4 16-24 16" fill="none" stroke="#dfe6da" strokeWidth="8" /><ellipse cx="31" cy="14" rx="31" ry="6" fill="#4a2f1a" /><path d="M20 62L32 32h8L28 62zM34 62l12-30h8L42 62z" fill="#1c3a22" /><g className="dk-steam" stroke="#fff" strokeOpacity=".3" strokeWidth="4" fill="none" strokeLinecap="round"><path d="M20-4q-8-14 2-26t0-26M42-4q-8-14 2-26" /></g></g>
        <g transform="translate(150 20)"><path d="M0 34l150-16 22 40L14 78z" fill="#d9d2b8" /><path d="M0 34l14 44 4 0-13-45z" fill="#7a5a34" /><path d="M24 42l110-11M28 52l110-11M32 62l80-8" stroke="#8c8468" strokeWidth="2.5" /><path d="M150 4l-44 48 4 6 46-48z" fill="#edca77" /></g>
      </svg>
    </div>
  );
}

/**
 * Personal Trading. You alone on the market: no opponents, no LP, no effect on rank or the Seasonal Bank, and you can
 * pause. 0.3.50: your own desk. Sessions so far on the left screen, the next one in the middle, today's focus on the note.
 */
export function PersonalScreen(props: {
  journal: JournalEntry[];
  setJournal: (j: JournalEntry[]) => void;
  historicalReady: boolean;
  onStart: (preset: MatchLengthPreset, historical: boolean) => void;
}) {
  const [preset, setPreset] = useState<LengthChoice>('standard');
  // 0.3.19: real history is the default whenever a pack is ready (it may become ready after this screen opens).
  const [pick, setHist] = useState<boolean | null>(null);
  const hist = props.historicalReady && (pick ?? true);
  const j = props.journal;
  const total = j.reduce((a, e) => a + e.profit, 0);
  const best = j.length ? Math.max(...j.map((e) => e.netReturn)) : null;
  const avg = j.length ? j.reduce((a, e) => a + e.netReturn, 0) / j.length : null;
  const setNote = (id: string, note: string) => props.setJournal(j.map((e) => (e.id === id ? { ...e, note } : e)));
  const LEN: Record<LengthChoice, string> = { standard: '15 min', blitz: 'Blitz, 5 min', short: '5 min', quick: '2 min' };
  const hours = (k: MatchLengthPreset) => `${presetMarketSeconds(k) / 3600} hours`;
  const [tab, setTab] = useState<'new' | 'journal'>('new');
  const focus = FOCUS[j.length % FOCUS.length];
  const len = MATCH_LENGTH_PRESETS[preset];
  return (
    <>
      <SubNav label="Personal Trading" active={tab} onPick={setTab} tabs={[{ id: 'new', label: 'Your desk' }, { id: 'journal', label: j.length ? `Journal (${j.length})` : 'Journal' }]} />
      <div className={`page personal ${tab === 'new' ? 'dk' : 'dk-journal'}`} data-testid="personal" key={tab}>
        {tab === 'new' && <>
          <div className="dk-row">
            <section className="dk-screen dk-side">
              <div className="dk-glass">
                <header><h2>Your sessions</h2><span>{j.length || 'None yet'}</span></header>
                {j.length === 0 ? <div className="dk-none"><Icon name="chart" size={48} /><p>Your first result lights up this screen.</p></div> : <>
                  <b className={`dk-total mono ${tone(total)}`}>{signedUsd(total)}</b><span className="dk-dim">practice profit so far</span>
                  <Sessions entries={j} height={190} />
                  <ul>{j.slice(0, 3).map((e) => <li key={e.id}><span>{day(e.at)}</span><b className={`mono ${tone(e.netReturn)}`}>{signedUsd(e.profit)}</b></li>)}</ul>
                  <button className="btn" onClick={() => setTab('journal')}>Open the journal</button>
                </>}
              </div>
            </section>
            <section className="dk-screen dk-main">
              <div className="dk-glass">
                <header><h1>Next session</h1><span>{usd(START, 0)} of virtual money, just you and the market</span></header>
                <div className="dk-markets" role="radiogroup" aria-label="Market">
                  <button role="radio" aria-checked={!hist} className={`practice ${!hist ? 'on' : ''}`} onClick={() => setHist(false)}><MarketArt kind="practice" /><b>Practice market</b><span>Simulated prices and fictional news</span></button>
                  <button role="radio" aria-checked={hist} className={`real ${hist ? 'on' : ''}`} onClick={() => props.historicalReady && setHist(true)} disabled={!props.historicalReady}
                    title={props.historicalReady ? 'Genuine Binance prices and volumes from a random past window. Fills are estimated.' : 'NULL fetches real-history packs in the background on the desktop app (Settings, Market data)'}
                    data-testid="personal-market-historical"><MarketArt kind="historical" /><b>Historical market</b><span>{props.historicalReady ? 'Real Binance prices, date hidden until the end' : 'Needs a real-history pack from the desktop app'}</span></button>
                </div>
                <div className="dk-times" role="radiogroup" aria-label="Session length">
                  {LENGTH_CHOICES.map((k) => <button key={k} role="radio" aria-checked={preset === k} className={preset === k ? 'on' : ''} onClick={() => setPreset(k)}>{LEN[k]}</button>)}
                </div>
                <p className="dk-dim">{hours(preset)} of market at {len.acceleration}× speed{preset === 'blitz' ? ', with livelier prices' : ''}. Pause whenever you like.</p>
                <button className="btn primary dk-go" onClick={() => props.onStart(preset, hist && props.historicalReady)} data-testid="personal-start">Start session</button>
              </div>
            </section>
            <aside className="dk-note">
              <span>Today's focus</span>
              <h2>{focus.title}</h2>
              <p>{focus.text}</p>
              <p className="dk-lesson">From the Academy lesson “{focus.lesson}”</p>
              <ul><li><kbd>Space</kbd> stops the clock while you think</li><li>Stop-loss and limit orders are under Advanced options</li><li>Autopilot trades for you and says why</li></ul>
            </aside>
          </div>
          <DeskTop />
          <p className="dk-foot">Practice only. Nothing here touches your rank or your Seasonal Bank.</p>
        </>}
        {tab === 'journal' && (j.length === 0 ? <div className="me-empty tall"><Icon name="edit" size={52} /><p>No sessions yet. When one ends it's saved here with its result, and you can note what worked and what didn't.</p><button className="btn primary big" onClick={() => setTab('new')}>Set up a session</button></div> : <>
          <aside className="dk-sum">
            <h1>Journal</h1><p>Every session you finish, with your own notes. Kept on this device.</p>
            <b className={`dk-total mono ${tone(total)}`}>{signedUsd(total)}</b><span className="dk-dim">practice profit in {j.length} {j.length === 1 ? 'session' : 'sessions'}</span>
            <Sessions entries={j} height={230} />
            <dl><div><dt>Average</dt><dd className={`mono ${tone(avg)}`}>{upDown(avg!)}</dd></div><div><dt>Best</dt><dd className={`mono ${tone(best)}`}>{upDown(best!)}</dd></div><div><dt>In profit</dt><dd className="mono">{j.filter((e) => e.netReturn > 0).length} of {j.length}</dd></div></dl>
            <button className="btn primary big" onClick={() => setTab('new')}>New session</button>
          </aside>
          <div className="solo-entries">
            {j.map((e) => (
              <article key={e.id} className={e.netReturn > 0 ? 'won' : e.netReturn < 0 ? 'lost' : ''}>
                <div><b className={`mono ${tone(e.netReturn)}`}>{signedUsd(e.profit)}</b><span className="mono">{upDown(e.netReturn)}</span></div>
                <div><b>{day(e.at)}</b><span>{e.market === 'historical' ? 'Historical market' : 'Practice market'}, {e.preset}</span><span>{e.trades} {e.trades === 1 ? 'trade' : 'trades'}, {e.winRate === null ? 'none finished' : `${pct(e.winRate, 0)} won`}, biggest dip {pct(e.maxDrawdown)}</span></div>
                <textarea className="pt-note" aria-label="Session note" placeholder="What worked, what didn't?" defaultValue={e.note} onBlur={(ev) => setNote(e.id, ev.target.value)} rows={3} />
              </article>
            ))}
          </div>
        </>)}
      </div>
    </>
  );
}

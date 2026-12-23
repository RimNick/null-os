import { useState } from 'react';

/** One practice focus per session, rotating with the journal length (tied to Academy lessons). */
const FOCUS = [
  { title: 'Only buy with two signals', text: 'Before every entry, name two reasons (trend up, bounce off support, RSI turning up, volume rising). No second reason, no trade.', lesson: 'When to buy: stacking signals' },
  { title: 'Set the stop first', text: 'Decide where you are wrong before you click Buy. Size the position so that stop costs no more than 1% of your capital.', lesson: 'Stops and position size' },
  { title: 'Take half at 2R', text: 'When a trade reaches twice what you risked, sell half and move the stop to your entry price. Let the rest run.', lesson: 'Taking profit' },
  { title: 'Three trades, no more', text: 'Pick your three best setups of the session and skip everything else. Fewer, better trades usually beat many.', lesson: 'Trading psychology' },
  { title: 'Trade the reaction, not the headline', text: 'When news hits, wait for the next two candles to show which way the market actually goes before acting.', lesson: 'News and volatility' },
];
import { MATCH_LENGTH_PRESETS, presetMarketSeconds, type MatchLengthPreset } from '../../core/config';
import { BossLine } from '../components/art';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { signedUsd, upDown, usd, pct } from '../format';
import type { JournalEntry } from '../state/local';

/**
 * Personal Trading (first version). You alone on the market: no opponents, no LP, no effect on rank or the
 * Seasonal Bank, and you can pause. Each session is saved to a journal with your own notes.
 */
export function PersonalScreen(props: {
  journal: JournalEntry[];
  setJournal: (j: JournalEntry[]) => void;
  historicalReady: boolean;
  onStart: (preset: MatchLengthPreset, historical: boolean) => void;
}) {
  const [preset, setPreset] = useState<MatchLengthPreset>('standard');
  // 0.3.19: real history is the default whenever a pack is ready (it may become ready after this screen opens).
  const [pick, setHist] = useState<boolean | null>(null);
  const hist = props.historicalReady && (pick ?? true);
  const j = props.journal;
  const total = j.reduce((a, e) => a + e.profit, 0);
  const best = j.length ? Math.max(...j.map((e) => e.netReturn)) : null;
  const avg = j.length ? j.reduce((a, e) => a + e.netReturn, 0) / j.length : null;
  const setNote = (id: string, note: string) => props.setJournal(j.map((e) => (e.id === id ? { ...e, note } : e)));
  const LEN: Record<MatchLengthPreset, string> = { standard: '15 minutes', blitz: 'Blitz, 5 minutes', short: '5 minutes', quick: '2 minutes' };
  const hours = (k: MatchLengthPreset) => `${presetMarketSeconds(k) / 3600} hours`;
  const [tab, setTab] = useState<'new' | 'journal'>('new');
  const focus = FOCUS[j.length % FOCUS.length];
  const tone = (v: number | null) => (v && v > 0 ? 'up' : v && v < 0 ? 'down' : '');
  return (
    <>
      <SubNav label="Personal Trading" active={tab} onPick={setTab} tabs={[{ id: 'new', label: 'New session' }, { id: 'journal', label: j.length ? `Journal (${j.length})` : 'Journal' }]} />
      <div className="page personal" data-testid="personal" key={tab}>
        {tab === 'new' && <>
          <header className="section-head"><div><h1>Personal Trading</h1><p>Practise alone with $10,000 of virtual capital and pause whenever you like. Nothing here touches your rank or Seasonal Bank.</p></div></header>
          <div className="solo-grid">
            <div className="solo-setup">
              <h2>Which market?</h2>
              <div className="solo-markets" role="radiogroup" aria-label="Market">
                <button role="radio" aria-checked={!hist} className={`practice ${!hist ? 'on' : ''}`} onClick={() => setHist(false)}><BossLine id="mirage" color="var(--gold)" /><b>Practice market</b><span>Simulated prices and fictional news</span></button>
                <button role="radio" aria-checked={hist} className={`real ${hist ? 'on' : ''}`} onClick={() => props.historicalReady && setHist(true)} disabled={!props.historicalReady}
                  title={props.historicalReady ? 'Genuine Binance prices and volumes from a random past window. Fills are estimated.' : 'NULL fetches real-history packs in the background on the desktop app (Settings, Market data)'}
                  data-testid="personal-market-historical"><BossLine id="kevin" color="var(--historical)" /><b>Historical market</b><span>{props.historicalReady ? 'Real Binance prices, date hidden until the end' : 'Needs a real-history pack from the desktop app'}</span></button>
              </div>
              <h2>How long?</h2>
              <div className="solo-times" role="radiogroup" aria-label="Session length">
                {(Object.keys(MATCH_LENGTH_PRESETS) as MatchLengthPreset[]).map((k) => (
                  <button key={k} role="radio" aria-checked={preset === k} className={preset === k ? 'on' : ''} onClick={() => setPreset(k)}><b>{LEN[k]}</b><span>{hours(k)} of market at {MATCH_LENGTH_PRESETS[k].acceleration}×{k === 'blitz' ? ', livelier prices' : ''}</span></button>
                ))}
              </div>
              <button className="btn primary big solo-go" onClick={() => props.onStart(preset, hist && props.historicalReady)} data-testid="personal-start">Start session</button>
            </div>
            <aside className="solo-focus">
              <span>Focus for this session</span>
              <h2>{focus.title}</h2>
              <p>{focus.text}</p>
              <p className="solo-lesson">From the Academy lesson “{focus.lesson}”.</p>
              <ul>
                <li><kbd>Space</kbd><span>stops the clock while you think.</span></li>
                <li><b>Advanced options</b><span>in the trade panel hold limit, stop-loss and take-profit orders.</span></li>
                <li><b>Autopilot</b><span>lets a model trade for you and explain its thinking.</span></li>
              </ul>
            </aside>
          </div>
        </>}
        {tab === 'journal' && <>
          <header className="section-head"><div><h1>Journal</h1><p>Every session you finish, with your own notes. Stored on this device.</p></div></header>
          {j.length === 0 ? <div className="me-empty tall"><Icon name="edit" size={52} /><p>No sessions yet. When one ends it's saved here with its result, and you can note what worked and what didn't.</p><button className="btn primary big" onClick={() => setTab('new')}>Set up a session</button></div> : <>
            <dl className="me-sum"><div><dt>Sessions</dt><dd>{j.length}</dd></div><div><dt>Average</dt><dd className={`mono ${tone(avg)}`}>{upDown(avg!)}</dd></div><div><dt>Best session</dt><dd className="mono">{upDown(best!)}</dd></div><div><dt>Practice total</dt><dd className={`mono ${tone(total)}`}>{signedUsd(total)}</dd></div></dl>
            <div className="solo-entries">
              {j.map((e) => (
                <article key={e.id} className={e.netReturn > 0 ? 'won' : e.netReturn < 0 ? 'lost' : ''}>
                  <div><b className={`mono ${tone(e.netReturn)}`}>{signedUsd(e.profit)}</b><span className="mono">{upDown(e.netReturn)}</span></div>
                  <div><b>{new Date(e.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b><span>{e.market === 'historical' ? 'Historical market' : 'Practice market'}, {e.preset}</span><span>{e.trades} {e.trades === 1 ? 'trade' : 'trades'}, {e.winRate === null ? 'none finished' : `${pct(e.winRate, 0)} won`}, biggest dip {pct(e.maxDrawdown)}, ended with {usd(10_000 + e.profit)}</span></div>
                  <textarea className="pt-note" aria-label="Session note" placeholder="What worked, what didn't?" defaultValue={e.note} onBlur={(ev) => setNote(e.id, ev.target.value)} rows={3} />
                </article>
              ))}
            </div>
          </>}
        </>}
      </div>
    </>
  );
}

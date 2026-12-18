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
import { PageHead } from '../components/Spark';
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
  const LEN: Record<MatchLengthPreset, string> = { standard: '15 minutes', blitz: 'Blitz · 5 minutes', short: '5 minutes', quick: '2 minutes' };
  const hours = (k: MatchLengthPreset) => `${presetMarketSeconds(k) / 3600} hours`;
  return (
    <div className="page personal" data-testid="personal">
      <PageHead eyebrow="Personal Trading · just you and the market" title="Personal Trading"
        sub="Practise at your own pace. No opponents and no LP. It never touches your rank or Seasonal Bank, and you can pause whenever you like." />
      <div className="pt-grid">
        <section className="panel pt-start rise" style={{ ['--i' as string]: 0 }}>
          <div className="panel-h"><h3>New session</h3><span className="faint">$10,000 virtual capital · paper trading</span></div>
          <div className="pad pt-form">
            <div className="pt-label">How long?</div>
            <div className="pt-choices">
              {(Object.keys(MATCH_LENGTH_PRESETS) as MatchLengthPreset[]).map((k) => (
                <button key={k} className={`pt-choice ${preset === k ? 'on' : ''}`} onClick={() => setPreset(k)}>
                  <b>{LEN[k]}</b><span className="faint">{hours(k)} of market at {MATCH_LENGTH_PRESETS[k].acceleration}× speed{k === 'blitz' ? ', livelier prices' : ''}</span>
                </button>
              ))}
            </div>
            <div className="pt-label">Which market?</div>
            <div className="pt-choices two">
              <button className={`pt-choice ${!hist ? 'on' : ''}`} onClick={() => setHist(false)}><b>Practice market</b><span className="faint">Simulated prices and fictional news</span></button>
              <button className={`pt-choice ${hist ? 'on' : ''}`} onClick={() => props.historicalReady && setHist(true)} disabled={!props.historicalReady}
                title={props.historicalReady ? 'Genuine Binance prices and volumes from a random past window. Fills are estimated.' : 'NULL fetches real-history packs in the background on the desktop app (Settings → Market data)'}
                data-testid="personal-market-historical">
                <b>Historical market</b><span className="faint">{props.historicalReady ? 'Real Binance prices, date hidden until the end' : 'Needs a real-history pack (desktop app)'}</span>
              </button>
            </div>
            <button className="btn primary pt-go" onClick={() => props.onStart(preset, hist && props.historicalReady)} data-testid="personal-start">Start session</button>
          </div>
        </section>
        <section className="panel pt-stats rise" style={{ ['--i' as string]: 1 }}>
          <div className="panel-h"><h3>Your practice</h3><span className="faint">This device only</span></div>
          <div className="pt-nums">
            <div><span className="caps faint">Sessions</span><b className="mono">{j.length}</b></div>
            <div><span className="caps faint">Average</span><b className={`mono ${avg && avg > 0 ? 'up' : avg && avg < 0 ? 'down' : ''}`}>{avg === null ? '—' : upDown(avg)}</b></div>
            <div><span className="caps faint">Best session</span><b className="mono">{best === null ? '—' : upDown(best)}</b></div>
            <div><span className="caps faint">Practice total</span><b className={`mono ${total > 0 ? 'up' : total < 0 ? 'down' : ''}`}>{j.length ? signedUsd(total) : '—'}</b></div>
          </div>
          <div className="v36-focus">
            <div className="caps faint">Focus for your next session</div>
            <b>{FOCUS[j.length % FOCUS.length].title}</b>
            <p className="dim">{FOCUS[j.length % FOCUS.length].text}</p>
            <span className="faint">Academy: {FOCUS[j.length % FOCUS.length].lesson}</span>
          </div>
          <ul className="pt-tips faint">
            <li>Press <kbd>Space</kbd> or the Pause button to stop the clock and think.</li>
            <li>Open “Advanced options” in the trade panel to try limit, stop-loss and take-profit orders.</li>
            <li>Write a note after each session: what worked, what didn't.</li>
            <li>Open the <b>Autopilot</b> tab in a session to let a Conservative, Balanced, Aggressive or Speculative model trade for you and explain its thinking.</li>
          </ul>
        </section>
      </div>
      <section className="panel pt-journal rise" style={{ ['--i' as string]: 2 }}>
        <div className="panel-h"><h3>Journal</h3><span className="faint">{j.length ? 'Newest first' : 'Your sessions will appear here'}</span></div>
        {j.length === 0 && <div className="pad faint">No sessions yet. Start one above; when it ends it's saved here with its result, and you can add a note.</div>}
        <div className="pt-entries">
          {j.map((e) => (
            <div key={e.id} className="pt-entry">
              <div className="pt-e-top">
                <span className="mono faint">{new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="tag">{e.market === 'historical' ? 'Historical' : 'Practice market'}</span>
                <span className="faint">{e.preset}</span>
                <b className={`mono pt-e-ret ${e.netReturn > 0 ? 'up' : e.netReturn < 0 ? 'down' : ''}`}>{signedUsd(e.profit)} · {upDown(e.netReturn)}</b>
              </div>
              <div className="pt-e-facts faint">{e.trades} {e.trades === 1 ? 'trade' : 'trades'} · {e.winRate === null ? 'no finished trades' : `${pct(e.winRate, 0)} won`} · biggest dip {pct(e.maxDrawdown)} · ended with {usd(10_000 + e.profit)}</div>
              <textarea className="pt-note" placeholder="Add a note: what worked, what didn't…" defaultValue={e.note} onBlur={(ev) => setNote(e.id, ev.target.value)} rows={2} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

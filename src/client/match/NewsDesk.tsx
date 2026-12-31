import { Emblem } from '../components/Reward';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Candle, Headline } from '../../core/market/types';
import { WireThumb } from '../components/art';
import { Coin } from '../components/Coin';
import { price as fmtPrice } from '../format';
import { fmtMove } from './MarketWire';
import { coinOf, isBig, plainTitle } from './news';

/** The news panel needs this much window height to sit under the trade panel; below it, news stays a tab. */
const ROOM = '(min-height: 820px)';
export function useNewsDesk(): boolean {
  const [fits, setFits] = useState(() => typeof matchMedia === 'function' && matchMedia(ROOM).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia(ROOM), on = () => setFits(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return fits;
}

const whole = (h: Headline) => h.symbols.length !== 1;
const about = (h: Headline) => (h.symbols.length === 0 ? 'Market' : whole(h) ? 'Whole market' : h.symbols[0]);

/**
 * News, always on screen beside the trade panel. The biggest story still running leads, with the price since it broke;
 * the rest follow, newest first. The same look for good and bad news (Market Wire rule): gold only means "big".
 */
export function NewsDesk({ headlines, running, now, acceleration, viewing, held, historical, moveSince, candles, onSymbol }: {
  headlines: Headline[]; running: Headline[]; now: number; acceleration: number; viewing: string; held: (s: string) => boolean; historical: boolean;
  moveSince: (h: Headline, symbol: string) => number | null; candles: (symbol: string) => Candle[]; onSymbol: (s: string) => void;
}) {
  const [bigOnly, setBigOnly] = useState(false);
  const lead = running[0] ?? null;
  const rest = headlines.filter((h) => h !== lead && (!bigOnly || isBig(h))).reverse().slice(0, 40);
  // Stories that were here when the panel opened do not announce themselves.
  const first = useRef(new Set(headlines.map((h) => h.id)));
  const ago = (h: Headline) => { const s = Math.max(0, Math.round((now - h.time) / 1000 / acceleration)); return s < 5 ? 'Just now' : s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`; };
  const chip = (h: Headline) => { const c = coinOf(h); return c && held(c) && !whole(h) ? <em className="nd-own">You own {c}</em> : null; };

  return (
    <section className={`panel news-desk ${lead ? 'has-lead' : ''}`} aria-label="News" data-testid="news-desk">
      <div className="panel-h">
        <h3><Emblem id="paper" />News</h3>
        {headlines.some(isBig) && <div className="seg nd-filter" aria-label="Which stories to show"><button className={bigOnly ? '' : 'on'} onClick={() => setBigOnly(false)}>All</button><button className={bigOnly ? 'on' : ''} onClick={() => setBigOnly(true)}>Big</button></div>}
        {!historical && <span className="faint nd-tag" title="Practice market: these stories are made up">Made up</span>}
      </div>
      {historical && <p className="faint nd-none">Real market history has no news feed, so there are no stories in this match.</p>}
      {!historical && !headlines.length && <p className="faint nd-none">Nothing yet. Stories land here the moment they break.</p>}
      {lead && <Lead key={lead.id} h={lead} fresh={!first.current.has(lead.id)} ago={ago(lead)} own={chip(lead)} move={coinOf(lead) ? moveSince(lead, coinOf(lead)!) : null} candles={candles} viewing={viewing} onSymbol={onSymbol} />}
      <div className="nd-list">
        {rest.map((h) => {
          const c = coinOf(h);
          return (
            <button key={h.id} className={`nd-row ${isBig(h) ? `big ${h.major}` : ''} ${first.current.has(h.id) ? '' : 'fresh'} ${c && held(c) && !whole(h) ? 'mine' : ''}`} onClick={() => c && onSymbol(c)} title={c ? `Open the ${c} chart` : undefined}>
              {whole(h) ? <WireThumb kind={h.kind} /> : <Coin symbol={h.symbols[0]} size={34} />}
              <span className="nd-text">
                <span className="nd-meta"><b>{h.major === 'recap' ? 'What it was' : about(h)}</b><span>{ago(h)}</span>{chip(h)}</span>
                <span className="nd-title">{plainTitle(h)}</span>
              </span>
              {c && fmtMove(moveSince(h, c))}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Lead({ h, fresh, ago, own, move, candles, viewing, onSymbol }: { h: Headline; fresh: boolean; ago: string; own: React.ReactNode; move: number | null; candles: (s: string) => Candle[]; viewing: string; onSymbol: (s: string) => void }) {
  const c = coinOf(h);
  const list = c ? candles(c) : [];
  const shape = useMemo(() => spark(list, h.time), [list, h.time]);
  return (
    <article className={`nd-lead ${fresh ? 'fresh' : ''}`} onClick={() => c && onSymbol(c)}>
      <header><span className="nd-live"><i aria-hidden />Happening now</span><span className="nd-ago">{ago}</span></header>
      <div className="nd-head">
        {whole(h) ? <WireThumb kind={h.kind} /> : <Coin symbol={h.symbols[0]} size={46} />}
        <h4>{plainTitle(h)}</h4>
      </div>
      <p>{h.body}</p>
      {shape && c && (
        <div className="nd-since">
          <svg viewBox="0 0 300 84" preserveAspectRatio="none" aria-hidden>
            <path d={`${shape.d}V84H0Z`} className="nd-area" /><path d={shape.d} className="nd-line" vectorEffect="non-scaling-stroke" />
            <path d={`M${shape.at} 0V84`} className="nd-mark" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="nd-broke" style={{ left: `${Math.min(68, (shape.at / 300) * 100)}%` }}>Story broke</span>
          <span className="nd-move mono">{move === null ? '' : `${move >= 0 ? '+' : '−'}${Math.abs(move * 100).toFixed(1)}%`}<small>{c} since then</small></span>
        </div>
      )}
      <footer>{own}{c && (c === viewing ? <span className="faint">{c} is on your chart</span> : <span className="btn small primary">Open {c}</span>)}{c && list.length > 0 && <span className="mono nd-px">{fmtPrice(list[list.length - 1].close)}</span>}</footer>
    </article>
  );
}

/** Price line from a little before the story to now, on a 300 x 84 box. Uses candles the player can already see. */
function spark(list: Candle[], since: number) {
  const start = list.findIndex((d) => d.time + 60_000 > since);
  if (start < 0) return null;
  const part = list.slice(Math.max(0, start - 12));
  if (part.length < 3) return null;
  const px = part.map((d) => d.close), hi = Math.max(...px), lo = Math.min(...px), span = hi - lo || 1;
  const x = (i: number) => +((i / (px.length - 1)) * 300).toFixed(1);
  return { d: px.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${(76 - ((p - lo) / span) * 64).toFixed(1)}`).join(''), at: x(Math.min(12, start)) };
}

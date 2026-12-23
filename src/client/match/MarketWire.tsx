import { useLayoutEffect, useRef, useState } from 'react';
import type { Headline } from '../../core/market/types';
import { coinOf, isBig, plainTitle } from './news';
import { WireThumb } from '../components/art';
import { simTime } from '../format';

/**
 * Permanent Market Wire: the history of every story. Newest first. Visually neutral: no bullish/bearish colours.
 * 0.3.39: big stories are large cards, small ones a single quiet line, and a click opens the coin's chart.
 * If the reader has scrolled, their reading position is preserved when new stories arrive.
 */
export function MarketWire({ headlines, compact, onSymbol, historical = false, moveSince }: { headlines: Headline[]; compact: boolean; onSymbol: (s: string) => void; historical?: boolean; /** 0.3.6: price change since the story broke (neutral colours). */ moveSince?: (h: Headline, symbol: string) => number | null }) {
  const list = useRef<HTMLDivElement>(null);
  const prevHeight = useRef(0);
  const prevCount = useRef(headlines.length);
  const [bigOnly, setBigOnly] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const items = headlines.filter((h) => !bigOnly || isBig(h)).reverse();
  const anyBig = headlines.some(isBig);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const added = headlines.length - prevCount.current;
    if (added > 0 && el.scrollTop > 4) {
      el.scrollTop += el.scrollHeight - prevHeight.current;
      setUnseen((u) => u + added);
    }
    prevHeight.current = el.scrollHeight;
    prevCount.current = headlines.length;
  }, [headlines.length]);

  return (
    <section className={`panel wire ${compact ? 'compact' : ''}`} aria-label="Market Wire">
      <div className="panel-h">
        <h3>Market Wire</h3>
        {anyBig && <div className="seg wire-filter" aria-label="Which stories to show"><button className={bigOnly ? '' : 'on'} onClick={() => setBigOnly(false)}>All</button><button className={bigOnly ? 'on' : ''} onClick={() => setBigOnly(true)}>Big news</button></div>}
        {historical
          ? <span className="tag" title="No licensed historical news feed is connected">No news feed</span>
          : <span className="tag sim" title="Synthetic practice session: headlines are fictional">Fictional</span>}
      </div>
      {unseen > 0 && (
        <button className="wire-unseen" onClick={() => { list.current?.scrollTo({ top: 0, behavior: 'smooth' }); setUnseen(0); }}>
          {unseen} new {unseen === 1 ? 'story' : 'stories'}
        </button>
      )}
      <div className="wire-list" ref={list} onScroll={(e) => { if (e.currentTarget.scrollTop < 4) setUnseen(0); }}>
        {items.length === 0 && (historical
          ? <div className="faint wire-empty">Historical sessions have no news feed. No licensed historical news is connected, and NULL never attaches fictional headlines to genuine market moves.</div>
          : <div className="faint wire-empty">No announcements yet this session.</div>)}
        {items.map((h) => (
          <article key={h.id} className={`wire-item ${isBig(h) ? `big ${h.major}` : 'small'}`} onClick={() => { const c = coinOf(h); if (c) onSymbol(c); }} title={h.symbols.length ? `Open the ${coinOf(h)} chart` : undefined}>
            {!compact && isBig(h) && <WireThumb kind={h.kind} />}
            <div className="wire-text">
              <div className="wire-meta mono"><span>{simTime(h.time)}</span><span>{h.major === 'live' ? 'BIG NEWS' : h.major === 'recap' ? 'WHAT IT WAS' : h.kind.toUpperCase()}</span></div>
              <div className="wire-title">{plainTitle(h)}</div>
              {isBig(h) && <div className="wire-body">{h.body}</div>}
              <div className="wire-assets">
                {h.symbols.map((s) => (
                  <button key={s} className="wire-asset" onClick={(e) => { e.stopPropagation(); onSymbol(s); }} title="Price change since this story broke">{s}{moveSince && fmtMove(moveSince(h, s))}</button>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** Neutral move label: no up/down colours (Market Wire rule). */
export function fmtMove(x: number | null) {
  if (x === null || !Number.isFinite(x)) return null;
  return <span className="wire-move mono"> {x >= 0 ? '+' : '−'}{Math.abs(x * 100).toFixed(1)}% since</span>;
}

/**
 * 0.3.39: big news lands on the chart, where the player is already looking. The same look for every story, good or bad
 * (Market Wire rule); only the price move, which everyone can see on the chart anyway, says how it is going.
 * Click anywhere on it to open the coin.
 */
export function BigNews({ headline, move, viewing, held, onSymbol, onClose }: { headline: Headline; move: number | null; viewing: string; held: boolean; onSymbol: (s: string) => void; onClose: () => void }) {
  const coin = coinOf(headline);
  const open = () => { if (coin) onSymbol(coin); onClose(); };
  return (
    <div key={headline.id} className={`big-news ${headline.major ?? ''}`} role="status" aria-live="polite" data-testid="big-news" onClick={open}>
      <span className="bn-kicker">{headline.major === 'recap' ? 'What it was' : 'Big news'}{held && <em>You own {coin}</em>}</span>
      <b className="bn-title">{plainTitle(headline)}</b>
      <span className="bn-body">{headline.body}</span>
      <span className="bn-end">
        {headline.major === 'live' && fmtMove(move)}
        {coin && coin !== viewing && <button className="btn small primary" onClick={(e) => { e.stopPropagation(); open(); }}>Open {coin}</button>}
      </span>
      <button className="nf-x" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Dismiss">×</button>
    </div>
  );
}

/** Row above the chart with every big story still running, so nothing is missed after its banner goes. Always the same height. */
export function LiveStories({ stories, viewing, moveSince, onSymbol }: { stories: Headline[]; viewing: string; moveSince: (h: Headline, symbol: string) => number | null; onSymbol: (s: string) => void }) {
  return (
    <div className="live-stories" data-testid="live-stories">
      <span className="ls-label">{stories.length ? 'Happening now' : 'No big news right now'}</span>
      {stories.map((h) => { const c = coinOf(h); return c && (
        <button key={h.id} className={`ls-chip ${c === viewing ? 'on' : ''}`} onClick={() => onSymbol(c)} title={plainTitle(h)}>
          <b>{h.symbols.length === 1 ? c : 'Whole market'}</b>{fmtMove(moveSince(h, c))}
        </button>); })}
    </div>
  );
}

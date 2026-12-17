import { useLayoutEffect, useRef, useState } from 'react';
import type { Headline } from '../../core/market/types';
import { WireThumb } from '../components/art';
import { simTime } from '../format';

/**
 * Permanent Market Wire. Newest first. Visually neutral: no bullish/bearish colours.
 * If the reader has scrolled, their reading position is preserved when new stories arrive.
 */
export function MarketWire({ headlines, compact, onSymbol, historical = false }: { headlines: Headline[]; compact: boolean; onSymbol: (s: string) => void; historical?: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const prevHeight = useRef(0);
  const prevCount = useRef(headlines.length);
  const [open, setOpen] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const items = [...headlines].reverse();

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
          <article key={h.id} className={`wire-item ${open === h.id ? 'open' : ''}`} onClick={() => setOpen(open === h.id ? null : h.id)}>
            {!compact && <WireThumb kind={h.kind} />}
            <div className="wire-text">
              <div className="wire-meta mono"><span>{simTime(h.time)}</span><span className="faint">{h.kind.toUpperCase()}</span></div>
              <div className="wire-title">{h.title}</div>
              <div className="wire-assets">
                {h.symbols.map((s) => (
                  <button key={s} className="wire-asset" onClick={(e) => { e.stopPropagation(); onSymbol(s); }}>{s}</button>
                ))}
              </div>
              {open === h.id && (
                <div className="wire-body">
                  <p>{h.body}</p>
                  <div className="faint">Source: {h.source}</div>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

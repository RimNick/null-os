import { useEffect, useLayoutEffect, useState } from 'react';

/** First-match walkthrough steps. Each one points at an element marked with data-tour="<target>". */
export const TOUR_STEPS: Array<{ target: string; title: string; body: string }> = [
  { target: 'timer', title: 'The match clock', body: 'Every match starts with a short preparation phase so you can look around. Trading opens when it reaches zero, or press Ready to start now.' },
  { target: 'markets', title: 'Pick a coin', body: 'Click any coin to look at it. Star ★ the ones you like so they stay at the top, and type in the box to search every coin.' },
  { target: 'chart', title: 'Read the price', body: 'The chart shows the price of the coin you picked. Green candles went up, red ones went down. Your buys and sells appear on it as B and S badges.' },
  { target: 'trade', title: 'Buy and sell here', body: 'Choose Buy or Sell, pick how much with the slider or the 25%, 50% and Max buttons, read the sentence that explains the trade, then press the big button.' },
  { target: 'positions', title: 'Your coins', body: 'Each coin you own gets a card that shows what you paid, what it is worth now and how much you are up or down. Close sells all of that coin.' },
  { target: 'leaderboard', title: 'Beat the others', body: 'Everyone starts with the same money and the same tools. The best return when the clock runs out wins. Losing money never earns League Points.' },
  { target: 'money', title: 'Your score', body: 'Your money, your profit and your place are always up here. Any word with a dotted underline explains itself when you hover over it.' },
];

type Box = { top: number; left: number; width: number; height: number };

/**
 * Spotlight tour. Steps whose target is not on screen (for example the leaderboard in Focus mode) are skipped.
 * The match screen pauses the preparation clock while the tour is open; a live match keeps running.
 */
export function Walkthrough({ onDone, live }: { onDone: () => void; live: boolean }) {
  // Measured after the match screen has mounted, so every target is in the DOM.
  const [steps, setSteps] = useState<typeof TOUR_STEPS | null>(null);
  useLayoutEffect(() => { setSteps(TOUR_STEPS.filter((s) => document.querySelector(`[data-tour="${s.target}"]`))); }, []);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const step = steps?.[i];
  const next = () => (!steps || i + 1 >= steps.length ? onDone() : setI(i + 1));

  useLayoutEffect(() => {
    if (!step) return;
    const measure = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      const r = el?.getBoundingClientRect();
      setBox(r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onDone(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); setI((x) => Math.max(0, x - 1)); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!steps) return null;
  if (!step) { queueMicrotask(onDone); return null; }
  const last = i + 1 >= steps.length;

  // Place the card beside the spotlight, preferring the side with the most room.
  const W = window.innerWidth, H = window.innerHeight, cw = 360, ch = 210, pad = 18;
  let cardStyle: React.CSSProperties = { left: W / 2 - cw / 2, top: H / 2 - ch / 2 };
  if (box) {
    const right = W - (box.left + box.width), left = box.left, below = H - (box.top + box.height), above = box.top;
    const clampX = (x: number) => Math.max(pad, Math.min(W - cw - pad, x));
    const clampY = (y: number) => Math.max(pad, Math.min(H - ch - pad, y));
    if (right >= cw + 2 * pad) cardStyle = { left: box.left + box.width + pad, top: clampY(box.top + 20) };
    else if (left >= cw + 2 * pad) cardStyle = { left: box.left - cw - pad, top: clampY(box.top + 20) };
    else if (below >= ch + 2 * pad) cardStyle = { left: clampX(box.left + box.width / 2 - cw / 2), top: box.top + box.height + pad };
    else if (above >= ch + 2 * pad) cardStyle = { left: clampX(box.left + box.width / 2 - cw / 2), top: box.top - ch - pad };
    else cardStyle = { left: clampX(box.left + box.width / 2 - cw / 2), top: clampY(box.top + box.height / 2 - ch / 2) };
  }

  return (
    <div className="tour" data-testid="walkthrough" role="dialog" aria-label="How to play">
      {box
        ? <div className="tour-spot" style={{ top: box.top - 6, left: box.left - 6, width: box.width + 12, height: box.height + 12 }} />
        : <div className="tour-dim" />}
      <div className="tour-card panel" style={{ ...cardStyle, width: cw }}>
        <div className="tour-count caps">Step {i + 1} of {steps.length}</div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        {i === 0 && <p className="faint tour-note">{live ? 'The match keeps running while this is open.' : 'The preparation clock is paused while this is open.'}</p>}
        <div className="tour-actions">
          <button className="link-btn" onClick={onDone} data-testid="tour-skip">Skip tour</button>
          <span className="tour-dots">{steps.map((s, k) => <i key={s.target} className={k === i ? 'on' : ''} />)}</span>
          {i > 0 && <button className="btn small ghost" onClick={() => setI(i - 1)}>Back</button>}
          <button className="btn small primary" onClick={next} data-testid="tour-next">{last ? 'Start playing' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { emitAudio } from '../audio/hooks';
import { NullMark } from '../components/Logo';
import { cutOut, gap, glide, grow, placeCard, still as rest, within, type Box, type Glide, type Side } from './glide';
import type { TourStep } from './steps';
import './tour.css';

/** How far behind the highlight each echo of light follows, in milliseconds. */
const ECHOES = [45, 90, 140, 200];
/** The card waits this long after the highlight leaves the tab, and a page that never shows its target is given up on after this long. */
const CARD_AFTER = 260, GIVE_UP = 1200;

const NOWHERE: Box = { l: 0, t: 0, r: 0, b: 0 };

/**
 * The guided tour: a highlight glides to a tab, the tab opens, and the highlight opens out over the part worth knowing
 * with a card that explains it. It changes tabs through `onGo`, so what you see is the real program. Nothing under it can be pressed.
 * `still` (calm effects or reduced motion) puts the highlight straight in place.
 */
export function GuidedTour<T extends string>({ steps, tab, tabAt, page, still, onGo, onDone, onPlay, from = 0 }: {
  steps: TourStep<T>[];
  /** The tab that is open now. */
  tab: T;
  /** Finds a tab's button in the menu. */
  tabAt: (t: T) => string;
  /** The whole page, lit when a step's own target is missing. */
  page: string;
  still: boolean;
  onGo: (t: T) => void;
  onDone: () => void;
  /** Start a bot match from the last card. Left out when bot matches are switched off. */
  onPlay?: () => void;
  /** The stop to begin at: someone who asked for the tour goes past the welcome. */
  from?: number;
}) {
  const [i, setI] = useState(from);
  const [shown, setShown] = useState(!from);
  /** The keyboard is being used, so show which button it is on. */
  const [keys, setKeys] = useState(false);
  const root = useRef<HTMLDivElement>(null), dim = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), pin = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null), main = useRef<HTMLButtonElement>(null), echoes = useRef<Array<HTMLElement | null>>([]);
  const step = steps[i], last = i === steps.length - 1;
  const live = useRef({ step, tab, tabAt, onGo, still });
  live.current = { step, tab, tabAt, onGo, still };
  /** `leg` is where the highlight is heading: the tab's button first, then the spot on its page. */
  const run = useRef({ leg: (step.tab && step.tab !== tab ? 'tab' : 'spot') as 'tab' | 'spot', since: from ? performance.now() : 0, light: null as Glide | null, past: [] as Array<{ t: number; at: Box }>, pinned: false, scrolled: false, shown: !from });

  const go = (n: number) => {
    if (n < 0 || n >= steps.length || n === i) return;
    const s = run.current;
    s.leg = steps[n].tab && steps[n].tab !== tab ? 'tab' : 'spot';
    s.since = performance.now(); s.scrolled = false; s.shown = false;
    setShown(false); setI(n);
  };

  useLayoutEffect(() => {
    let raf = 0, before = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const el = root.current, s = run.current, { step, tabAt, onGo, still } = live.current;
      if (!el || !dim.current || !ring.current || !pin.current) return;
      const dt = Math.min(0.05, (now - before) / 1000); before = now;
      // Small windows draw the program scaled down, so page positions are turned into the overlay's own units.
      const o = el.getBoundingClientRect(), W = el.offsetWidth, H = el.offsetHeight, k = W / (o.width || W);
      const boxOf = (sel: string): Box | null => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        return r && r.width > 1 && r.height > 1 ? { l: (r.left - o.left) * k, t: (r.top - o.top) * k, r: (r.right - o.left) * k, b: (r.bottom - o.top) * k } : null;
      };
      const button = step.tab ? boxOf(tabAt(step.tab)) : null;

      let to: Box | null = null;
      if (step.tab && s.leg === 'tab') {
        to = button && grow(button, -3);
        if (!to || still || (s.light && gap(s.light.at, to) < 16)) { s.leg = 'spot'; s.since = now; s.pinned = true; onGo(step.tab); }
      } else if (step.tab) {
        const sel = step.at.find((x) => boxOf(x)) ?? (now - s.since > GIVE_UP ? page : null), found = sel && boxOf(sel);
        if (sel && found) {
          if (!s.scrolled && found.b - found.t < H * 0.8 && (found.b > H || found.t < 0)) document.querySelector(sel)!.scrollIntoView({ block: 'center' });
          s.scrolled = true;
          to = within(grow(found, 8), { l: 6, t: 6, r: W - 6, b: H - 6 });
        } else to = button;
        if (found && !s.shown && now - s.since > (still ? 60 : CARD_AFTER)) { s.shown = true; setShown(true); }
      } else if (!s.shown) { s.shown = true; setShown(true); }

      if (!step.tab) { s.light = null; s.past = []; }
      else if (to) s.light = still ? rest(to) : glide(s.light ?? rest({ l: W / 2 - 60, t: H / 2 - 30, r: W / 2 + 60, b: H / 2 + 30 }), to, dt);
      const lit = s.light?.at;
      if (s.leg === 'tab') s.pinned = false;

      const put = (e: HTMLElement, b: Box | null | undefined, seen = 1) => {
        e.style.opacity = b ? String(seen) : '0';
        if (b) { e.style.transform = `translate(${b.l}px, ${b.t}px)`; e.style.width = `${Math.max(0, b.r - b.l)}px`; e.style.height = `${Math.max(0, b.b - b.t)}px`; }
      };
      const tabBox = s.leg === 'spot' && button ? grow(button, -3) : null;
      dim.current.style.clipPath = `path(evenodd, "${cutOut(W, H, [tabBox, lit].filter((b): b is Box => !!b))}")`;
      put(ring.current, lit); put(pin.current, tabBox);
      if (lit) s.past.push({ t: now, at: lit });
      while (s.past.length > 1 && now - s.past[0].t > 260) s.past.shift();
      ECHOES.forEach((ms, n) => {
        const e = echoes.current[n]; if (!e) return;
        const was = s.past.find((p) => now - p.t <= ms)?.at, far = was && lit ? gap(was, lit) : 0;
        put(e, still || far < 6 ? null : was, Math.min(1, far / 160) * (0.5 - n * 0.1));
      });

      const c = card.current;
      if (c && s.shown) {
        // The phone's tabs are down the left side, or along the bottom when it is held upright.
        const menu = boxOf('.topnav')?.b ?? 0, rail = boxOf('.m-rail'), low = !!rail && rail.r - rail.l > W / 2, edge = Math.min(24, H * 0.03);
        const room = { l: (rail && !low ? rail.r : 0) + edge, t: menu + edge, r: W - edge, b: (rail && low ? rail.t : H) - edge }, w = c.offsetWidth, h = c.offsetHeight;
        const p: { x: number; y: number; side: Side } = step.tab ? placeCard(room, to ?? NOWHERE, w, h) : { x: (W - w) / 2, y: (H - h) / 2, side: 'over' };
        c.style.left = `${Math.round(p.x)}px`; c.style.top = `${Math.round(p.y)}px`; c.dataset.side = p.side;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [page]);

  useEffect(() => { if (shown) { main.current?.focus({ preventScroll: true }); emitAudio('ui.panel.open'); } }, [shown, i]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      setKeys(true);
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === 'Escape') { stop(); onDone(); }
      else if (e.key === 'ArrowRight') { stop(); go(i + 1); }
      else if (e.key === 'ArrowLeft') { stop(); if (i > from) go(i - 1); }
      else if (e.key === 'Tab') {
        // Keep the keyboard on the card: the page under it is only being shown.
        const all = [...(card.current?.querySelectorAll<HTMLElement>('button') ?? [])]; if (!all.length) return;
        const at = all.indexOf(document.activeElement as HTMLElement); stop();
        all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const stops = steps.length - 1;
  return (
    <div ref={root} className={`gt ${still ? 'still' : ''} ${keys ? 'keys' : ''}`} style={{ '--c': step.tint } as CSSProperties} role="dialog" aria-modal="true" aria-label="Guided tour" data-testid="guided-tour" data-step={step.id}>
      <div ref={dim} className="gt-dim" />
      {ECHOES.map((ms, n) => <i key={ms} ref={(e) => { echoes.current[n] = e; }} className="gt-echo" />)}
      <div ref={pin} className="gt-pin" />
      <div ref={ring} className="gt-ring"><i /><i /><i /><i />{shown && step.tab && <b key={step.id} className="gt-ping" />}</div>
      {shown && (
        <div ref={card} key={step.id} className={`gt-card ${step.tab ? '' : 'hello'}`} data-testid="tour-card">
          {step.tab ? <div className="gt-top"><span>{step.label}</span><span>{i} of {stops}</span></div> : <NullMark size={76} />}
          <h2>{step.title}</h2>
          <p aria-live="polite">{step.body}</p>
          {step.tab && <div className="gt-line" aria-hidden>{steps.slice(1).map((s, n) => <i key={s.id} className={n + 1 < i ? 'been' : n + 1 === i ? 'on' : ''} />)}</div>}
          <div className="gt-go">
            {!step.tab ? <button className="gt-quiet" onClick={onDone} data-testid="guide-skip">Not now</button>
              : last ? <button className="gt-quiet" onClick={onDone} data-testid="guide-skip">Not yet</button>
                : <button className="gt-quiet" onClick={onDone} data-testid="guide-skip">End tour</button>}
            {step.tab && i > from && <button className="gt-back" onClick={() => go(i - 1)} data-testid="guide-back">Back</button>}
            {last ? <button ref={main} className="gt-next" onClick={onPlay ?? onDone} data-testid="guide-play">{onPlay ? 'Play a bot match' : 'Done'}</button>
              : <button ref={main} className="gt-next" onClick={() => go(i + 1)} data-testid="guide-next">{step.tab ? 'Next' : 'Show me around'}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

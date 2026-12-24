import { useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { price as fmtPrice, signedPct, signedUsd, usd } from '../format';
import { fitPrice, isAbove, type ExitKind } from './exits';
import { setText } from './setText';
import './hands.css';

/** What the chart needs to let you set exits by hand. Prices are closing prices. */
export type ChartExits = {
  /** Which trade this is: a drag never carries over to another one. */
  id: string;
  target: number | null; stop: number | null;
  /** What was paid, what the trade would close at now, and where it is wiped out. */
  paid: number; now: number; wipe: number | null; short: boolean;
  resultAt: (price: number) => { pnl: number; ret: number };
  onSet: (kind: ExitKind, price: number) => void;
  onClear: (kind: ExitKind) => void;
};
/** The chart's scale as last drawn. */
export type ChartScale = { lo: number; hi: number; top: number; h: number; plotW: number; bottom: number; tagY: number; tagH: number };

const KINDS: ExitKind[] = ['target', 'stop'];
const NAME = { target: 'Target', stop: 'Stop' } as const;
type Pull = { kind: ExitKind; y: number; from: number; moved: boolean; /** Set while moving it with the arrow keys. */ price?: number };

/**
 * Exits on the chart: pull "Target" or "Stop" off the live price and let go where the trade should close. The line can be
 * dragged again at any time. The chart draws at its own pace, so everything here is placed by `follow`, called on each of its frames.
 */
export function ExitGrips({ exits, scale, follow, wrap, still, onPull }: {
  exits: ChartExits; scale: MutableRefObject<ChartScale | null>; follow: MutableRefObject<(() => void) | null>;
  wrap: MutableRefObject<HTMLDivElement | null>; still: boolean; /** The exit being moved: the chart makes room for it. */ onPull: (kind: ExitKind | null) => void;
}) {
  const [pulling, setPulling] = useState<ExitKind | null>(null);
  const pull = useRef<Pull | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const el = (key: string) => (n: HTMLElement | null) => { if (n) els.current.set(key, n); else els.current.delete(key); };
  const latest = useRef(exits);
  latest.current = exits;

  const invert = (s: ChartScale, y: number) => s.lo + (1 - (y - s.top) / s.h) * (s.hi - s.lo);
  /** Where the exit being moved is now. */
  const pulledTo = (s: ChartScale, p: Pull) => { const x = latest.current; return fitPrice(p.kind, p.price ?? invert(s, p.y), x.now, x.short, x.wipe); };

  const place = () => {
    const s = scale.current, x = latest.current;
    if (!s) return;
    const y = (p: number) => s.top + (1 - (p - s.lo) / (s.hi - s.lo)) * s.h;
    for (const kind of KINDS) {
      const up = isAbove(kind, x.short), p = pull.current;
      const tab = els.current.get(`tab-${kind}`);
      if (tab) tab.style.transform = `translate(${s.plotW + 3}px, ${up ? s.tagY - s.tagH / 2 : s.tagY + s.tagH / 2}px)`;
      const row = els.current.get(kind);
      if (!row) continue;
      const price = p?.kind === kind && p.moved ? pulledTo(s, p) : x[kind];
      if (price === null) { row.style.visibility = 'hidden'; continue; }
      row.style.visibility = '';
      const real = y(price), at = Math.max(s.top + 10, Math.min(s.bottom - 16, real));
      const { pnl, ret } = x.resultAt(price), win = pnl >= 0;
      row.classList.toggle('win', win); row.classList.toggle('off', real < s.top - 1 || real > s.bottom + 1);
      row.style.transform = `translateY(${at}px)`;
      // The tag on the scale steps aside for the live price.
      const near = s.tagH / 2 + 15, push = Math.abs(at - s.tagY) < near ? (up ? s.tagY - near : s.tagY + near) - at : 0;
      const text = (k: string, t: string) => { const n = els.current.get(`${kind}-${k}`); if (n) setText(n, t); };
      const tag = els.current.get(`${kind}-tag`);
      if (tag) tag.style.transform = `translateY(${push}px)`;
      text('tag', fmtPrice(price));
      text('usd', signedUsd(pnl)); text('big', `${win ? '+' : ''}${usd(pnl, Math.abs(pnl) >= 1000 ? 0 : 2)}`);
      text('ret', signedPct(ret, 1));
      text('px', `${fmtPrice(price)}  ${signedPct(price / x.now - 1, 2)}`);
      const zone = els.current.get(`${kind}-zone`);
      if (zone) {
        const paid = Math.max(s.top - 8, Math.min(s.bottom, y(x.paid)));
        zone.style.transform = `translateY(${Math.min(paid, at) - at}px)`; zone.style.height = `${Math.abs(paid - at)}px`;
        zone.classList.toggle('above', at < paid);
      }
      row.classList.toggle('low', at < s.top + 66); // the big number goes under the line when there is no room above it
    }
  };
  useLayoutEffect(() => { follow.current = place; place(); return () => { follow.current = null; }; });

  const end = (set: boolean) => {
    const p = pull.current, s = scale.current;
    pull.current = null; setPulling(null); onPull(null);
    if (set && p?.moved && s) latest.current.onSet(p.kind, pulledTo(s, p));
  };
  const endRef = useRef(end);
  endRef.current = end;
  // Escape drops the exit back where it was (and does not open the menu); so does losing the trade or the window.
  useLayoutEffect(() => {
    if (!pulling) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); endRef.current(false); } };
    const gone = () => endRef.current(false);
    window.addEventListener('keydown', key, true); window.addEventListener('blur', gone);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('blur', gone); };
  }, [pulling]);
  useLayoutEffect(() => () => { if (pull.current) endRef.current(false); }, [exits.id]);

  const localY = (clientY: number) => clientY - (wrap.current?.getBoundingClientRect().top ?? 0);
  const begin = (p: Pull) => { pull.current = p; if (p.moved) { setPulling(p.kind); onPull(p.kind); } };
  const grip = (kind: ExitKind) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || pull.current || (e.target as Element).closest('.xg-x')) return;
      e.preventDefault(); e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      begin({ kind, y: localY(e.clientY), from: e.clientY, moved: false });
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = pull.current;
      if (!p || p.kind !== kind || p.price !== undefined) return;
      p.y = localY(e.clientY);
      if (!p.moved && Math.abs(e.clientY - p.from) > 4) { p.moved = true; setPulling(kind); onPull(kind); }
      if (p.moved) place();
    },
    onPointerUp: () => { if (pull.current?.kind === kind) end(true); },
    onPointerCancel: () => { if (pull.current?.kind === kind) end(false); },
    // The chart underneath pans on a mouse drag and shows its crosshair.
    onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => {
      const s = scale.current, step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if ((e.key === 'Delete' || e.key === 'Backspace') && latest.current[kind] !== null) { e.preventDefault(); latest.current.onClear(kind); return; }
      if (!step || !s) return;
      e.preventDefault(); e.stopPropagation();
      const x = latest.current, was = pull.current?.price ?? x[kind] ?? fitPrice(kind, x.now * (isAbove(kind, x.short) ? 1.01 : 0.99), x.now, x.short, x.wipe);
      const p: Pull = { kind, y: 0, from: 0, moved: true, price: fitPrice(kind, was + step * x.now * 0.001, x.now, x.short, x.wipe) };
      if (pull.current) pull.current = p; else begin(p);
      place();
    },
    onKeyUp: (e: React.KeyboardEvent) => { if (pull.current?.price !== undefined && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) end(true); },
    onBlur: () => { if (pull.current?.price !== undefined && pull.current.kind === kind) end(true); },
  });

  return (
    <div className={`xg ${pulling ? 'pulling' : ''} ${still ? 'still' : ''}`} data-testid="exit-grips">
      {KINDS.map((kind) => {
        const up = isAbove(kind, exits.short), set = exits[kind] !== null, on = pulling === kind;
        const why = kind === 'target' ? `Drag ${up ? 'up' : 'down'} to pick where this trade sells with a gain` : `Drag ${up ? 'up' : 'down'} to pick where this trade closes to protect you`;
        return (
          <div key={kind}>
            {/* The tab stays in place while it is being pulled: it holds the pointer. */}
            {(!set || on) && <button className={`xg-tab ${kind} ${up ? 'up' : 'dn'} ${on ? 'away' : ''}`} ref={el(`tab-${kind}`)} {...grip(kind)} title={why} aria-label={`${NAME[kind]}. ${why}`} data-testid={`exit-tab-${kind}`}>
              <i aria-hidden />{NAME[kind]}</button>}
            <div className={`xg-row ${kind} ${on ? 'on' : ''}`} ref={el(kind)}>
              <div className="xg-zone" ref={el(`${kind}-zone`)} aria-hidden />
              {(set || on) && <>
                <div className="xg-line" {...grip(kind)} data-testid={`exit-line-${kind}`}><i /></div>
                {set && !on && <span className="xg-set" key={exits[kind]} aria-hidden />}
                <div className="xg-pill" {...grip(kind)} tabIndex={0} role="slider" aria-label={`${NAME[kind]} price`} aria-valuenow={exits[kind] ?? exits.now} aria-valuetext={exits[kind] === null ? 'Not set' : `${usd(exits[kind]!)}`} data-testid={`exit-${kind}`}>
                  <b>{NAME[kind]}</b><span className="mono" ref={el(`${kind}-usd`)} />
                  {set && !on && <button className="xg-x" onPointerDown={(e) => e.stopPropagation()} onClick={() => exits.onClear(kind)} aria-label={`Remove the ${NAME[kind].toLowerCase()}`} data-testid={`exit-clear-${kind}`}>×</button>}
                </div>
                <div className="xg-tag mono" ref={el(`${kind}-tag`)} {...grip(kind)} />
              </>}
              {on && <div className="xg-read" data-testid="exit-read">
                <b className="mono" ref={el(`${kind}-big`)} />
                <span className="xg-ret mono" ref={el(`${kind}-ret`)} />
                <span className="xg-px mono" ref={el(`${kind}-px`)} />
              </div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

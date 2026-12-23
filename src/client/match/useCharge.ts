import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';

/** A tap is a tap up to here; longer starts the charge. */
const HOLD_MS = 240;
/** From the usual amount to the most you can put in. */
const FULL_MS = 1900;
/** How far off the button lets you change your mind. */
const SLIP = 28;

/** Share of the way from the usual amount to the most, for a button held this long. */
export const chargeAt = (heldMs: number) => Math.max(0, Math.min(1, (heldMs - HOLD_MS) / FULL_MS));
/** The amount at that share: whole dollars on the way (tens once it is big), and exactly the most at the end. */
export function chargeAmount(base: number, max: number, k: number): number {
  if (k >= 1 || max <= base) return max;
  const v = base + (max - base) * k, step = max >= 2000 ? 10 : 1;
  return Math.max(base, Math.min(max, Math.round(v / step) * step));
}

/**
 * Drops the click the browser sends when a hold ends. It must not trade again, and it can land on another button altogether:
 * on the phone a purchase moves "Half" to where "Buy" was.
 */
function swallowClick() {
  const eat = (e: Event) => { e.stopPropagation(); e.preventDefault(); done(); };
  const up = () => { window.setTimeout(done, 350); };
  const done = () => { window.removeEventListener('click', eat, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); };
  window.addEventListener('click', eat, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
}

export type Charge = { k: number; amount: number; full: boolean; /** The pointer is off the button: letting go buys nothing. */ away: boolean };

/**
 * Hold a buy button to put in more: the amount climbs while it is held and the order goes when it is let go. A tap works as
 * before. Sliding off the button, Escape, leaving the window or `on` turning false calls it off. `key` is what is being bought.
 */
export function useCharge({ on, base, max, key, onRelease }: { on: boolean; base: number; max: number; key: string; onRelease: (c: Charge) => void }) {
  const [charge, setCharge] = useState<Charge | null>(null);
  const now = useRef({ on, base, max, onRelease, charge });
  now.current = { on, base, max, onRelease, charge };
  const hold = useRef<{ t0: number; raf: number; away: boolean; quiet: boolean; base: number } | null>(null);

  const stop = (go: boolean) => {
    const h = hold.current;
    if (!h) return;
    cancelAnimationFrame(h.raf); hold.current = null;
    const c = now.current.charge;
    setCharge(null);
    if (!c) return;
    // What the button said is what is bought.
    if (go && !c.away && now.current.on) now.current.onRelease(c);
  };
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => { if (!on) stopRef.current(false); }, [on]);
  useEffect(() => () => stopRef.current(false), [key]);
  const active = !!charge;
  useEffect(() => {
    if (!active) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stopRef.current(false); } };
    const gone = () => stopRef.current(false);
    window.addEventListener('keydown', esc, true); window.addEventListener('blur', gone);
    return () => { window.removeEventListener('keydown', esc, true); window.removeEventListener('blur', gone); };
  }, [active]);

  const onPointerDown = (e: RPointerEvent) => {
    if (e.button !== 0 || !now.current.on || hold.current || !(now.current.max > now.current.base * 1.01)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const h = { t0: performance.now(), raf: 0, away: false, quiet: false, base: now.current.base };
    const step = () => {
      const k = chargeAt(performance.now() - h.t0);
      if (k > 0) {
        if (!h.quiet) { h.quiet = true; swallowClick(); }
        const amount = chargeAmount(h.base, now.current.max, k);
        setCharge((c) => (c && c.k === k && c.amount === amount && c.away === h.away ? c : { k, amount, full: k >= 1, away: h.away }));
      }
      h.raf = requestAnimationFrame(step);
    };
    hold.current = h;
    h.raf = requestAnimationFrame(step);
  };
  const onPointerMove = (e: RPointerEvent) => {
    if (!hold.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    hold.current.away = e.clientX < r.left - SLIP || e.clientX > r.right + SLIP || e.clientY < r.top - SLIP || e.clientY > r.bottom + SLIP;
  };
  return {
    charge,
    /** Put on the button, beside its own onClick for taps. */
    bind: { onPointerDown, onPointerMove, onPointerUp: () => stop(true), onPointerCancel: () => stop(false), onContextMenu: (e: { preventDefault: () => void }) => { if (hold.current) e.preventDefault(); } },
  };
}

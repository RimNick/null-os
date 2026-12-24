import { useRef, type PointerEvent as Press } from 'react';
import { clamp, inOut } from '../finish/engine';
import type { ChestPose } from '../loot/chest';

/**
 * Pulling a chest's lid up by hand: press, drag up, and at the top it bursts open. Let go early and it falls shut.
 * `at` is how far the lid has come, 0 to 1. What is inside is decided by the usual roll only once it opens.
 */
export type Pull = { at: number; held: boolean; y: number; moved: number; done: boolean };
export function usePull(onOpen: () => void, onGrab: () => void, onDrop: () => void, reach: () => number, enabled = true) {
  const pull = useRef<Pull>({ at: 0, held: false, y: 0, moved: 0, done: false });
  const hands = {
    onPointerDown: (e: Press) => { if (!enabled || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); Object.assign(pull.current, { held: true, y: e.clientY, moved: 0, done: false }); },
    onPointerMove: (e: Press) => {
      const p = pull.current; if (!p.held || !enabled) return;
      const d = p.y - e.clientY, was = p.moved; p.moved = Math.max(p.moved, Math.abs(d)); p.at = clamp(d / reach());
      if (was <= 6 && p.moved > 6) onGrab();
      if (p.at >= 1) { p.held = false; p.done = true; onOpen(); }
    },
    onPointerUp: () => { const p = pull.current; if (!p.held) return; p.held = false; if (p.at > 0.08) onDrop(); },
    onPointerCancel: () => { pull.current.held = false; },
  };
  return { pull, hands, /** A press that went nowhere, so it was a click. */ clicked: () => pull.current.moved <= 6 && !pull.current.done };
}
/** Run down after letting go. Call once a frame. */
export function fall(p: Pull, dt: number) { if (!p.held && !p.done) p.at = Math.max(0, p.at - dt * 5); }
/** How a chest looks with its lid pulled this far: it resists, shakes and lets light out. */
export const pulled = (at: number): Pick<ChestPose, 'open' | 'charge'> => ({ open: inOut(at) * 0.17, charge: at });

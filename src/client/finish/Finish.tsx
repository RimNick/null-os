import { useEffect, useRef, useState } from 'react';
import type { FinishKind } from '../../core/cosmetics/finish-items';
import { paint, sceneOf, type Framing } from './scenes';

/** Enough pixels to look sharp without making a 4K screen draw four times the work. */
const MAX_PIXELS = 2_400_000;

/** Plays a win or loss animation on a player's avatar. `at` freezes it at one moment; `loop` starts over after that many seconds. */
export function FinishCanvas({ kind, id, code, framing = 'screen', at, loop, className = '' }: { kind: FinishKind; id: string; code: string; framing?: Framing; at?: number; loop?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const t0 = performance.now();
    const size = () => {
      const w = cv.clientWidth, h = cv.clientHeight;
      const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; return true; }
      return false;
    };
    const frame = (now: number) => {
      size();
      const t = (now - t0) / 1000;
      paint(ctx, cv.width, cv.height, at ?? (loop ? t % loop : t), kind, id, code, framing);
      if (at === undefined) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // A still picture is drawn once, and again when its box changes size.
    const ro = at !== undefined && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (size()) paint(ctx, cv.width, cv.height, at, kind, id, code, framing); }) : null;
    ro?.observe(cv);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [kind, id, code, framing, at, loop]);
  return <canvas ref={ref} className={`finish-canvas ${className}`} aria-hidden />;
}

/** True once the scene's big moment has landed. */
export function useLanded(kind: FinishKind, id: string, skip = false) {
  const [on, setOn] = useState(skip);
  useEffect(() => {
    if (skip) { setOn(true); return; }
    setOn(false);
    const t = setTimeout(() => setOn(true), sceneOf(kind, id).hit * 1000);
    return () => clearTimeout(t);
  }, [kind, id, skip]);
  return on;
}

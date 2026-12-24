import { useEffect, useRef, type MutableRefObject } from 'react';
import { WALL_SHARE, type WallPath } from './bars';
import type { Rarity } from '../../core/scoring/rarity';
import { drawRarityTrail, TRAIL_LOOKS } from './trailLooks';

/** A finished trade to show on the chart. `time` is when it closed (market time). */
export type TrailAward = { id: string; rarity: Rarity; time: number };
/** Where the bars lie at this moment, over at most `bars` bars up to `until`; null while it is not on screen. */
export type TrailSource = (until: number, bars: number) => WallPath | null;

/**
 * Plays one rarity trail behind the bars, on a canvas of its own under the chart's: the chart is not redrawn for it, and only the strip
 * around the trail is wiped between frames. The canvas is there only while a trail plays.
 */
export function RarityTrail({ award, path, w, h, scale, calm, still, onDone }: {
  award: TrailAward; path: MutableRefObject<TrailSource | null>; w: number; h: number; scale: number; calm: boolean; still: boolean; onDone?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ h, scale, calm, still, onDone });
  now.current = { h, scale, calm, still, onDone };
  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext('2d')!, look = TRAIL_LOOKS[award.rarity];
    let raf = 0, start = 0, box: [number, number, number, number] | null = null;
    const frame = (t: number) => {
      start ||= t;
      const o = now.current, dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (box) ctx.clearRect(...box);
      if (t - start >= look.ms) { o.onDone?.(); return; }
      const p = path.current?.(award.time, look.bars);
      box = p ? drawRarityTrail(ctx, p, look, t - start, o.scale, o.calm, o.still, o.h * WALL_SHARE) : null;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [award, path]);
  const dpr = window.devicePixelRatio || 1;
  return <canvas ref={canvas} className="rarity-trail" data-testid="rarity-trail" data-rarity={award.rarity} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={{ width: w, height: h }} aria-hidden />;
}

import { useEffect, useRef, type MutableRefObject } from 'react';
import type { Rarity } from '../../core/scoring/rarity';
import { drawLight, moveLights, noteTick, paceNow, trackOf, type Light, type LightPath, type Ticks } from './light';
import { drawRarityTrail, SPARK_REACH, TRAIL_LOOKS } from './trailLooks';

/** A finished trade to show on the chart. `time` is when it closed (market time). */
export type TrailAward = { id: string; rarity: Rarity; time: number };
/** Where the bars lie at this moment: the last `bars` of them up to `until`, or back to your buy; null while they are not on screen. */
export type LightSource = (bars?: number, until?: number) => LightPath | null;

/**
 * The moving light, on a canvas of its own: the chart is not redrawn for it, and only the strip around the light is wiped between frames.
 * With an `award` it plays that rarity once; otherwise it keeps running to the live price: how fast `price` moves, up or down,
 * sets how fast the light is and how long its ribbon. Without a trade (`trading` false) it is dimmer and rests in between.
 */
export function LightTrail({ award, path, w, h, scale, price, trading, calm, still, onDone }: {
  award: TrailAward | null; path: MutableRefObject<LightSource | null>; w: number; h: number; scale: number; price: number; trading: boolean; calm: boolean; still: boolean; onDone?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ scale, price, trading, calm, still, onDone });
  now.current = { scale, price, trading, calm, still, onDone };
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!, look = award && TRAIL_LOOKS[award.rarity];
    const ticks: Ticks = [];
    let raf = 0, start = 0, last = 0, lights: Light[] = [], pace = 0, box: [number, number, number, number] | null = null;
    const frame = (t: number) => {
      start ||= t;
      const o = now.current, dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (box) ctx.clearRect(...box);
      box = null;
      if (look && t - start >= look.ms) { o.onDone?.(); return; }
      const p = look ? path.current?.(look.bars, award.time) : path.current?.();
      if (p) {
        const height = look ? look.height * o.scale : 44 * o.scale;
        if (look) drawRarityTrail(ctx, p, look, t - start, o.scale, o.calm, o.still);
        else {
          const track = trackOf(p), dt = Math.min(64, last ? t - last : 0);
          last = t;
          noteTick(ticks, t, o.price);
          pace += (paceNow(ticks, t) - pace) * (1 - Math.exp(-dt / 300)); // no jumps when the price does
          lights = moveLights(lights, dt, track.span, pace, o.scale, (o.trading ? 0 : 260) + (o.calm ? 400 : 0));
          drawLight(ctx, p, track, lights, { height, size: o.scale, light: o.trading ? 0.95 : 0.55, core: 0.85 });
        }
        const m = SPARK_REACH + 14, top = Math.min(...p.tops) - m, left = p.xs[0] - m;
        box = [left, top, p.xs[p.xs.length - 1] + m - left, Math.max(...p.tops) + height * 1.2 + m - top];
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [award, path]);
  const dpr = window.devicePixelRatio || 1;
  return <canvas ref={canvas} className="light-trail" data-testid={award ? 'rarity-trail' : 'light-trail'} data-rarity={award?.rarity} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={{ width: w, height: h }} aria-hidden />;
}

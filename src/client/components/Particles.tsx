import { useEffect, useRef } from 'react';
import { onBeat } from '../pace';

/** The specks themselves, for any canvas: `size` is how many of its pixels one CSS pixel takes. */
export function specks(color: string, count: number, rise: number) {
  let last = 0;
  const ps = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, v: Math.random() * 0.5 + 0.2, a: Math.random() * 0.4 + 0.08, p: Math.random() * 6 }));
  return (ctx: CanvasRenderingContext2D, now: number, w: number, h: number, size = 1) => {
    const k = Math.min(100, now - last) / (1000 / 60);
    last = now;
    for (const p of ps) {
      p.y -= ((p.v * rise) / 100) * k;
      p.p += 0.01 * k;
      if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      ctx.beginPath();
      ctx.fillStyle = `rgba(${color},${p.a * (0.6 + 0.4 * Math.sin(p.p))})`;
      ctx.arc((p.x + Math.sin(p.p) * 0.01) * w, p.y * h, p.r * size, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

/** Subtle atmospheric particles. Disabled entirely under reduced motion. */
export function Particles({ color = '186,255,134', count = 40, disabled = false, rise = 0.12 }: { color?: string; count?: number; disabled?: boolean; rise?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (disabled) return;
    const c = ref.current!;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const paint = specks(color, count, rise);
    const draw = (now: number) => {
      // Setting a canvas's size makes a new one, so only when it changes.
      const w = Math.round(c.clientWidth * devicePixelRatio), h = Math.round(c.clientHeight * devicePixelRatio);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      ctx.clearRect(0, 0, w, h);
      paint(ctx, now, w, h, devicePixelRatio);
    };
    return onBeat(draw);
  }, [color, count, disabled, rise]);
  if (disabled) return null;
  return <canvas ref={ref} className="particles" aria-hidden />;
}

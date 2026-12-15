import { useEffect, useRef } from 'react';

/** Subtle atmospheric particles. Disabled entirely under reduced motion. */
export function Particles({ color = '186,255,134', count = 40, disabled = false, rise = 0.12 }: { color?: string; count?: number; disabled?: boolean; rise?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (disabled) return;
    const c = ref.current!;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const ps = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, v: Math.random() * 0.5 + 0.2, a: Math.random() * 0.4 + 0.08, p: Math.random() * 6 }));
    const draw = () => {
      const w = (c.width = c.clientWidth * devicePixelRatio);
      const h = (c.height = c.clientHeight * devicePixelRatio);
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y -= (p.v * rise) / 100;
        p.p += 0.01;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        ctx.beginPath();
        ctx.fillStyle = `rgba(${color},${p.a * (0.6 + 0.4 * Math.sin(p.p))})`;
        ctx.arc((p.x + Math.sin(p.p) * 0.01) * w, p.y * h, p.r * devicePixelRatio, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [color, count, disabled, rise]);
  if (disabled) return null;
  return <canvas ref={ref} className="particles" aria-hidden />;
}

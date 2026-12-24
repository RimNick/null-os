import { memo, useEffect, useRef } from 'react';
import type { BossId } from '../../core/boss/bosses';
import { BOSS_FACE, bossPixels } from './bosses';
import { trophyPixels } from './trophies';

export function paint(c: HTMLCanvasElement, px: (string | null)[], size: number) {
  c.width = c.height = size; const g = c.getContext('2d'); if (!g) return;
  px.forEach((col, i) => { if (col) { g.fillStyle = col; g.fillRect(i % size, Math.floor(i / size), 1, 1); } });
}
/** The lit pixels with their glow drawn in once. As a CSS filter it was blurred again on every frame of the breathing. */
function paintGlow(c: HTMLCanvasElement, px: (string | null)[], size: number) {
  const lit = document.createElement('canvas'); paint(lit, px, size);
  const k = 4, css = getComputedStyle(c), u = (size * k) / (c.offsetWidth || 768), light = css.getPropertyValue('--light').trim() || '#fff', wide = css.getPropertyValue('--bc').trim() || '#fff';
  c.width = c.height = size * k; const g = c.getContext('2d'); if (!g) return;
  g.imageSmoothingEnabled = false; g.filter = `drop-shadow(0 0 ${5 * u}px ${light}) drop-shadow(0 0 ${16 * u}px ${wide})`;
  g.drawImage(lit, 0, 0, size * k, size * k);
}
/** A boss at full size, with the eyes glowing on their own layer. `dark` shows only the outline of one not met yet. */
export const BossFigure = memo(function BossFigure({ id, className = '' }: { id: BossId; className?: string }) {
  const body = useRef<HTMLCanvasElement>(null), glow = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const p = bossPixels(id); if (body.current) paint(body.current, p.body, p.size); if (glow.current) paintGlow(glow.current, p.glow, p.size); }, [id]);
  return <div className={`bf ${className}`} aria-hidden><canvas ref={body} /><canvas ref={glow} className="bf-glow" /></div>;
});
/** Just the face, for tiles and small places. */
export const BossFace = memo(function BossFace({ id }: { id: BossId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const p = bossPixels(id), [x, y, w] = BOSS_FACE[id], c = ref.current; if (!c) return;
    const full = document.createElement('canvas'); paint(full, p.body, p.size);
    c.width = c.height = w; c.getContext('2d')?.drawImage(full, -(x - w / 2), -(y - w / 2));
  }, [id]);
  return <canvas ref={ref} className="bf-face" aria-hidden />;
});
/** The boss's trophy: their bust in gold on a plinth, or in dark stone until you win it. */
export const BossTrophy = memo(function BossTrophy({ id, won }: { id: BossId; won: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const p = trophyPixels(id, won); if (ref.current) paint(ref.current, p.body, p.size); }, [id, won]);
  return <canvas ref={ref} className={`bf-trophy ${won ? 'won' : ''}`} aria-hidden />;
});

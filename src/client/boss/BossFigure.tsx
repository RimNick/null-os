import { memo, useEffect, useRef } from 'react';
import type { BossId } from '../../core/boss/bosses';
import { breathe } from '../pace';
import { BOSS_FACE, bossPixels } from './bosses';
import { trophyPixels } from './trophies';

export function paint(c: HTMLCanvasElement, px: (string | null)[], size: number) {
  c.width = c.height = size; const g = c.getContext('2d'); if (!g) return;
  px.forEach((col, i) => { if (col) { g.fillStyle = col; g.fillRect(i % size, Math.floor(i / size), 1, 1); } });
}
const drawn = (px: (string | null)[], size: number) => { const c = document.createElement('canvas'); paint(c, px, size); return c; };
/** One picture at a time, with room for the screen to move in between: eight bosses in one go held it still when the page opened. */
function soon(draw: () => void) { let gone = false; void breathe().then(() => { if (!gone) draw(); }); return () => { gone = true; }; }
/** Pictures already made, so a boss you have seen comes back without a pause. */
const made = new Map<string, string>();
const once = (key: string, make: () => HTMLCanvasElement) => { let url = made.get(key); if (!url) made.set(key, (url = make().toDataURL())); return url; };
/** The lit pixels with their glow drawn in once. As a CSS filter it was blurred again on every frame of the breathing (0.3.57). */
function litPixels(el: HTMLElement, px: (string | null)[], size: number) {
  const k = 4, css = getComputedStyle(el), u = (size * k) / (el.offsetWidth || 768), eye = css.getPropertyValue('--light').trim() || '#fff', halo = css.getPropertyValue('--bc').trim() || '#fff';
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = size * k; if (!g) return c;
  g.imageSmoothingEnabled = false; g.filter = `drop-shadow(0 0 ${5 * u}px ${eye}) drop-shadow(0 0 ${16 * u}px ${halo})`;
  g.drawImage(drawn(px, size), 0, 0, size * k, size * k);
  return c;
}
/** A boss at full size, with the eyes glowing on their own layer. Pictures, not canvases: they never change, only move. */
export const BossFigure = memo(function BossFigure({ id, className = '' }: { id: BossId; className?: string }) {
  const body = useRef<HTMLImageElement>(null), glow = useRef<HTMLImageElement>(null);
  useEffect(() => soon(() => { const p = bossPixels(id); if (body.current) body.current.src = once(id, () => drawn(p.body, p.size)); const lit = glow.current; if (lit) lit.src = once(`${id}:${lit.offsetWidth}`, () => litPixels(lit, p.glow, p.size)); }), [id]);
  return <div className={`bf ${className}`} aria-hidden><img ref={body} alt="" draggable={false} /><img ref={glow} className="bf-glow" alt="" draggable={false} /></div>;
});
/** Just the face, for tiles and small places. */
export const BossFace = memo(function BossFace({ id }: { id: BossId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => soon(() => {
    const p = bossPixels(id), [x, y, w] = BOSS_FACE[id], c = ref.current; if (!c) return;
    const full = document.createElement('canvas'); paint(full, p.body, p.size);
    c.width = c.height = w; c.getContext('2d')?.drawImage(full, -(x - w / 2), -(y - w / 2));
  }), [id]);
  return <canvas ref={ref} className="bf-face" aria-hidden />;
});
/** The boss's trophy: their bust in gold on a plinth, or in dark stone until you win it. */
export const BossTrophy = memo(function BossTrophy({ id, won }: { id: BossId; won: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => soon(() => { const p = trophyPixels(id, won); if (ref.current) paint(ref.current, p.body, p.size); }), [id, won]);
  return <canvas ref={ref} className={`bf-trophy ${won ? 'won' : ''}`} aria-hidden />;
});

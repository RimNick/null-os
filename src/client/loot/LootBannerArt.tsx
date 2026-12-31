import { memo, useEffect, useRef, useState } from 'react';
import type { LootBannerId } from '../../core/cosmetics/loot-items';
import type { SeasonBannerId } from '../../core/season/items';
import { Px } from '../art/px';
import { pictureOf, PixelScreen, Shelf, wantsStill } from '../art/screen';
import { onBeat } from '../pace';
import { SEASON_BANNER_ART } from '../season/banners';
import { BANNER_ART } from './banners';
import { BANNER_FPS, drawBanner, H, Layers, STILL_AT, W, type Art } from './sheet';

/** true = a picture that never moves; 'hover' = moves only while its button is pointed at or focused. */
export type Stillness = boolean | 'hover';
const ART: Record<string, Art> = { ...BANNER_ART, ...SEASON_BANNER_ART };
const shelf = new Shelf(160);
let turns = 0;

/** A banner drawn in pixels, filling its box. It moves only while it is on screen, twelve pictures a second. */
export const PixelBanner = memo(function PixelBanner({ name, art, still = false, plain = false }: { /** The same name must always mean the same art. */ name: string; art: Art; still?: Stillness; /** No shade under the text. */ plain?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), im = useRef<HTMLImageElement>(null);
  const latest = useRef(art); latest.current = art;
  const [over, setOver] = useState(false);
  const moves = (still === 'hover' ? over : !still) && !wantsStill();
  useEffect(() => {
    if (still !== 'hover') return;
    const b = (im.current ?? cv.current)?.closest('button'); if (!b) return;
    const on = () => setOver(true), off = () => setOver(false);
    b.addEventListener('pointerenter', on); b.addEventListener('pointerleave', off); b.addEventListener('focus', on); b.addEventListener('blur', off);
    return () => { b.removeEventListener('pointerenter', on); b.removeEventListener('pointerleave', off); b.removeEventListener('focus', on); b.removeEventListener('blur', off); };
  }, [still]);
  useEffect(() => {
    const el = moves ? cv.current : im.current; if (!el) return;
    // Up to three times its size a banner is enlarged here and shrunk smoothly by the page. Larger ones stay 100 by 210 pixels and the
    // graphics card enlarges them: in the match intro eight of them move at once, and this way each new picture is tiny.
    const scale = () => { const n = Math.max(el.clientWidth / W, el.clientHeight / H) * Math.min(window.devicePixelRatio || 1, 2), big = n > 3.2; el.style.imageRendering = big ? 'pixelated' : ''; return big ? 1 : Math.max(1, Math.ceil(n - 0.05)); };
    const p = new Px(W, H), layers = new Layers();
    if (!moves) {
      let k = 0;
      const show = () => { const n = scale(); if (n === k) return; k = n; const key = `${name}|${plain}|${k}`; let url = shelf.get(key); if (!url) { drawBanner(latest.current, p, layers, STILL_AT, !plain); url = shelf.put(key, pictureOf(p, k)); } (el as HTMLImageElement).src = url; };
      show(); const ro = new ResizeObserver(show); ro.observe(el); return () => ro.disconnect();
    }
    let k = scale(), screen = new PixelScreen(el as HTMLCanvasElement, p, k), tick = -1, stop: (() => void) | null = null;
    // Banners side by side take turns, so they never all draw in the same picture of the screen.
    const turn = (turns++ * 0.37) % 1;
    const paint = (now: number) => { const n = Math.floor((now / 1000) * BANNER_FPS + turn); if (n === tick) return; tick = n; drawBanner(latest.current, p, layers, n / BANNER_FPS, !plain); screen.show(); };
    paint(performance.now());
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !stop) stop = onBeat(paint); else if (!e.isIntersecting && stop) { stop(); stop = null; } });
    io.observe(el);
    const ro = new ResizeObserver(() => { const n = scale(); if (n !== k) { k = n; screen = new PixelScreen(el as HTMLCanvasElement, p, k); screen.show(); } });
    ro.observe(el);
    return () => { io.disconnect(); ro.disconnect(); stop?.(); };
  }, [name, moves, plain]);
  return moves ? <canvas ref={cv} className="banner-art px-banner" aria-hidden /> : <img ref={im} className="banner-art px-banner" alt="" aria-hidden draggable={false} />;
});

/** A chest or Seasonal Bank banner. */
export const LootBannerArt = ({ id, still, plain }: { id: LootBannerId | SeasonBannerId; still?: Stillness; plain?: boolean }) => <PixelBanner name={id} art={ART[id]} still={still} plain={plain} />;

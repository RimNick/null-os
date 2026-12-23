import { memo, useEffect, useRef } from 'react';
import { lootBanner, type LootBannerId } from '../../core/cosmetics/loot-items';
import { seasonBanner, type SeasonBannerId } from '../../core/season/items';
import { SEASON_BANNER_ART } from '../season/banners';
import { BANNER_ART, finishSheet, SHEET, STILL_AT } from './banners';

/** One clock for every animated banner on screen: 30 pictures a second is smooth for slow scenery and half the work. */
type Painter = (t: number) => void;
const painters = new Set<Painter>();
let raf = 0, last = 0;
function tick(now: number) {
  raf = painters.size ? requestAnimationFrame(tick) : 0;
  if (now - last < 1000 / 31) return;
  last = now;
  for (const p of painters) p(now / 1000);
}
const run = (p: Painter) => { painters.add(p); if (!raf) raf = requestAnimationFrame(tick); return () => { painters.delete(p); }; };

/** The player asked for less movement, in Windows or in Settings. */
const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!document.querySelector('.reduced-motion') || document.documentElement.dataset.motion === 'still';

const ART = { ...BANNER_ART, ...SEASON_BANNER_ART };
/** A chest or Seasonal Bank banner filling its box. Animated ones move only while they are on screen. */
export const LootBannerArt = memo(function LootBannerArt({ id, still = false, plain = false }: { id: LootBannerId | SeasonBannerId; still?: boolean; /** No shade under the text. */ plain?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext('2d');
    if (!c) return;
    const moves = !still && !!(lootBanner(id) ?? seasonBanner(id))?.animated && !wantsStill();
    let kept = new Map<string, HTMLCanvasElement>(), k = 1, dx = 0, dy = 0;
    const size = () => {
      const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.max(1, Math.round(w * d)), H = Math.max(1, Math.round(h * d));
      // Before the early return: a canvas used again for another banner already has its size, but this effect starts without a scale.
      k = Math.max(W / SHEET.w, H / SHEET.h); dx = (W - SHEET.w * k) / 2; dy = (H - SHEET.h * k) * 0.3;
      if (cv.width === W && cv.height === H) return;
      cv.width = W; cv.height = H; kept = new Map();
    };
    const paint = (t: number) => {
      size();
      const place = (x: CanvasRenderingContext2D) => x.setTransform(k, 0, 0, k, dx, dy);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineCap = 'butt';
      place(c);
      ART[id]({ c, t, keep: (name, draw) => {
        let layer = kept.get(name);
        if (!layer) { layer = document.createElement('canvas'); layer.width = cv.width; layer.height = cv.height; const l = layer.getContext('2d')!; place(l); draw(l); kept.set(name, layer); }
        c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(layer, 0, 0); place(c);
      } });
      if (!plain) finishSheet(c);
    };
    paint(moves ? performance.now() / 1000 : STILL_AT);
    let stop: (() => void) | null = null;
    const io = moves ? new IntersectionObserver(([e]) => { if (e.isIntersecting && !stop) stop = run(paint); else if (!e.isIntersecting && stop) { stop(); stop = null; } }) : null;
    io?.observe(cv);
    const ro = moves ? null : new ResizeObserver(() => paint(STILL_AT));
    ro?.observe(cv);
    return () => { io?.disconnect(); ro?.disconnect(); stop?.(); };
  }, [id, still, plain]);
  return <canvas ref={ref} className="banner-art loot-banner" aria-hidden />;
});

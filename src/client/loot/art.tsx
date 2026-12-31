import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { TitlePlate } from '../components/Reward';
import { DEFAULT_AVATAR, decodeAvatar, encodeAvatar, type Avatar as Look } from '../../core/avatar/avatar';
import type { FinishKind } from '../../core/cosmetics/finish-items';
import { lootDef, type LootBannerId } from '../../core/cosmetics/loot-items';
import { RARITY, type Rarity } from '../../core/loot/loot';
import { Avatar } from '../components/Avatar';
import { FinishCanvas } from '../finish/Finish';
import { sceneOf } from '../finish/scenes';
import { chestName, drawChest, type ChestPose } from './chest';
import { LootBannerArt } from './LootBannerArt';

/** Keep a canvas as sharp as its box, and paint it: once, or on every frame while `live` and on screen. */
export function useCanvas(paint: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void, live: boolean, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null), fn = useRef(paint);
  fn.current = paint;
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext('2d');
    if (!c) return;
    let raf = 0, seen = true;
    const t0 = performance.now();
    const draw = (now: number) => {
      const d = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight, W = Math.max(1, Math.round(w * d)), H = Math.max(1, Math.round(h * d));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
      fn.current(c, w, h, (now - t0) / 1000);
    };
    const frame = (now: number) => { draw(now); raf = seen ? requestAnimationFrame(frame) : 0; };
    draw(t0);
    if (!live) { const ro = new ResizeObserver(() => draw(t0)); ro.observe(cv); return () => ro.disconnect(); }
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !raf) raf = requestAnimationFrame(frame); });
    io.observe(cv);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [live, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

/** A chest. `live` lets it sway and its lights breathe. */
export const ChestArt = memo(function ChestArt({ tier, live = false, empty, pose, className = '' }: { tier: Rarity; live?: boolean; empty?: boolean; pose?: ChestPose; className?: string }) {
  const ref = useCanvas((c, w, h, t) => { const S = Math.min(w * 0.69, h * 0.79); drawChest(c, w / 2, h * 0.55, S, tier, { empty, ...(live ? { t, yaw: -0.36 + Math.sin(t * 0.7) * 0.2 } : {}), ...pose }); }, live, [tier, empty, pose?.open]);
  return <canvas ref={ref} className={`chest-art ${className}`} role="img" aria-label={chestName(tier)} />;
});

/** A picture of any chest item. `code` is the player's own avatar, so parts and animations show on them. */
export function ItemArt({ itemKey, code, still = true, big = false }: { itemKey: string; code: string; still?: boolean; big?: boolean }) {
  const i = itemKey.indexOf(':'), kind = itemKey.slice(0, i), id = itemKey.slice(i + 1), color = RARITY[lootDef(itemKey)?.rarity ?? 'common'].color;
  if (kind === 'banner') return <span className="loot-pic banner"><LootBannerArt id={id as LootBannerId} still={still} plain /></span>;
  if (kind === 'title') return <span className="loot-pic title" style={{ '--r': color } as CSSProperties}><TitlePlate name={lootDef(itemKey)?.name ?? ''} metal={color} big={big} /></span>;
  if (kind === 'win' || kind === 'loss') { const k = kind as FinishKind, s = sceneOf(k, id); return <span className="loot-pic scene"><FinishCanvas kind={k} id={id} code={code} framing="preview" {...(still ? { at: s.still } : { loop: s.hit + 4.2 })} /></span>; }
  const slot = kind.slice(7), me = decodeAvatar(code) ?? DEFAULT_AVATAR;
  // A mask or a hat is easier to see without the player's other face gear in the way.
  const bare = slot === 'hat' || slot === 'mask' || slot === 'glasses' ? { hat: 'none', mask: 'none', glasses: 'none' } : slot === 'frame' || slot === 'aura' || slot === 'bg' ? { frame: 'none', aura: 'none' } : {};
  return <span className="loot-pic face"><Avatar code={encodeAvatar({ ...me, ...bare, [slot]: id } as Look)} size={big ? 240 : 120} /></span>;
}

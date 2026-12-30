import { memo, useEffect, useRef, type ImgHTMLAttributes } from 'react';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, movesIn, renderAvatar } from '../../core/avatar/avatar';
import { LIVE_FPS, LOOP } from '../../core/avatar/live';
import { avatarOr } from '../../core/avatar/looks';
import { onBeat } from '../pace';

const GRID = 40, SCALE = 4;
const drawn = new Map<string, string>();
const DEFAULT_CODE = encodeAvatar(DEFAULT_AVATAR);

/**
 * An avatar code as a PNG data URL (160 px, hard pixel edges). Kept, because lists redraw several times a second.
 * `cut` leaves out the background and the frame, so the person can stand in a scene. `fade` lets the picture run out towards the
 * bottom, from that part of its height on. It is drawn in, because a CSS mask is worked out again on every frame when the person moves.
 */
export function avatarUrl(code: string, cut = false, fade = 0): string {
  const key = `${cut ? 'cut:' : ''}${fade ? `${fade}:` : ''}${code}`;
  const hit = drawn.get(key);
  if (hit) return hit;
  const url = picture(code, cut, fade, 0);
  if (drawn.size > 1500) drawn.delete(drawn.keys().next().value!);
  drawn.set(key, url);
  return url;
}
function picture(code: string, cut: boolean, fade: number, frame: number): string {
  const c = document.createElement('canvas');
  c.width = c.height = GRID * SCALE;
  const ctx = c.getContext('2d')!;
  const look = decodeAvatar(code) ?? DEFAULT_AVATAR;
  renderAvatar(cut ? { ...look, frame: 'none' } : look, { background: !cut, frame }).forEach((col, i) => { if (col) { ctx.fillStyle = col; ctx.fillRect((i % GRID) * SCALE, Math.floor(i / GRID) * SCALE, SCALE, SCALE); } });
  if (fade) {
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(fade, '#000'); g.addColorStop(0.99, 'transparent');
    ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  }
  return c.toDataURL('image/png');
}

// ---------- moving pictures ----------
/** One loop of a look. It plays once all of its pictures are drawn and decoded, so the first round does not stutter. */
type Loop = { code: string; cut: boolean; fade: number; frames: HTMLImageElement[]; ready: boolean };
const loops = new Map<string, Loop>();
const playing = new Map<HTMLImageElement, Loop>();
/** Milliseconds spent on new pictures between two pictures of the screen. */
const BUDGET = 4;
let stop: (() => void) | null = null, shown = -1;
function loopOf(code: string, cut: boolean, fade: number): Loop {
  const key = `${cut}:${fade}:${code}`; let l = loops.get(key);
  if (l) loops.delete(key); else l = { code, cut, fade, frames: [], ready: false };
  loops.set(key, l); // the newest last: the oldest one nobody is showing goes first
  if (loops.size > 40) for (const [k, x] of loops) if (![...playing.values()].includes(x)) { loops.delete(k); break; }
  return l;
}
function tick(now: number) {
  const from = performance.now(), f = Math.floor((now / 1000) * LIVE_FPS) % LOOP, fresh = f !== shown; shown = f;
  for (const [img, l] of playing) {
    while (l.frames.length < LOOP && performance.now() - from < BUDGET) { const im = new Image(); im.src = picture(l.code, l.cut, l.fade, l.frames.length); l.frames.push(im); }
    if (!l.ready) l.ready = l.frames.length === LOOP && l.frames.every((x) => x.complete);
    if (l.ready && fresh) img.src = l.frames[f].src;
  }
}
/** Calm effects and reduced motion keep every picture still. */
const mayMove = () => { const set = document.documentElement.dataset.avatars; return set ? set === 'move' : !matchMedia('(prefers-reduced-motion: reduce)').matches; };

/**
 * An avatar as a picture that plays its moving items (`core/avatar/live.ts`). It is a plain image, so it takes any style. `cut` and `fade` as in
 * `avatarUrl`. It rests while it is off the screen, and with `live` false.
 */
export function LivePicture({ code, cut = false, fade = 0, live = true, ...img }: { code: string; cut?: boolean; fade?: number; live?: boolean } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const ref = useRef<HTMLImageElement>(null), still = avatarUrl(code, cut, fade);
  useEffect(() => {
    const el = ref.current, look = decodeAvatar(code);
    if (!el || !live || !look || !movesIn(look, cut) || !mayMove()) return;
    const loop = loopOf(code, cut, fade);
    const off = () => { playing.delete(el); if (!playing.size) { stop?.(); stop = null; } };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { playing.set(el, loop); stop ??= onBeat(tick); } else off(); });
    io.observe(el);
    return () => { io.disconnect(); off(); el.src = still; };
  }, [code, cut, fade, live, still]);
  return <img ref={ref} alt="" draggable={false} {...img} src={still} />;
}

/** The code to show for a competitor: their own, a steady one for a simulated opponent, or the starting look. */
export const avatarOf = (c: { name: string; isBot?: boolean; avatar?: string | null }) => (c.isBot ? avatarOr(c.avatar, c.name) : c.avatar && decodeAvatar(c.avatar) ? c.avatar : DEFAULT_CODE);

/** Pixel portrait. Decorative next to a name, so it has no alt text unless `label` is given. From 72 px on its moving items play; `live` decides otherwise. */
export const Avatar = memo(function Avatar({ code, size = 28, label, className = '', live = size >= 72 }: { code: string; size?: number; label?: string; className?: string; live?: boolean }) {
  return <LivePicture className={`avatar ${size >= 80 ? 'big' : ''} ${className}`} code={code} live={live} width={size} height={size} alt={label ?? ''} />;
});

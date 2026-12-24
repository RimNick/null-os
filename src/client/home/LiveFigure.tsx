import { useEffect, useRef, useState } from 'react';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, renderAvatar } from '../../core/avatar/avatar';
import { emoteFace, type EmoteId } from '../../core/match/emotes';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { avatarUrl } from '../components/Avatar';
import { EmoteProps } from '../match/Emotes';
import { reactionTo, spotAt, type Reaction } from './pokes';
import { GRID, OUT, REST, spring, TOP, warp, type Bend } from './warp';
import './home.css';

const SCALE = 4, FRAME = 1000 / 30, SHOW = 1700;
const packed = new Map<string, Uint32Array>();
function pixelsOf(code: string): Uint32Array {
  const hit = packed.get(code); if (hit) return hit;
  const look = decodeAvatar(code) ?? DEFAULT_AVATAR, px = renderAvatar({ ...look, frame: 'none' }, { background: false }), out = new Uint32Array(GRID * GRID);
  const probe = document.createElement('canvas'); probe.width = probe.height = GRID;
  const c = probe.getContext('2d', { willReadFrequently: true })!;
  px.forEach((col, i) => { if (col) { c.fillStyle = col; c.fillRect(i % GRID, Math.floor(i / GRID), 1, 1); } });
  out.set(new Uint32Array(c.getImageData(0, 0, GRID, GRID).data.buffer));
  if (packed.size > 80) packed.clear();
  packed.set(code, out);
  return out;
}
const shut = (code: string) => { const a = decodeAvatar(code); return a ? encodeAvatar({ ...a, eyes: 'closed' }) : code; };

/** One listener for every figure on screen. */
const mouse = { x: 0, y: 0, at: -1e9 };
let watching = 0;
const onMove = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.at = performance.now(); };
const watch = () => { if (!watching++) window.addEventListener('pointermove', onMove, { passive: true }); return () => { if (!--watching) window.removeEventListener('pointermove', onMove); }; };

/**
 * The player's avatar, alive: it breathes, blinks, looks at the pointer and reacts when poked. It takes the place and the
 * size of the still picture (`className`). `still` (calm effects or reduced motion) keeps the picture still, and a poke then only changes the
 * expression and shows the words.
 */
export function LiveFigure({ code, className, name, still = false }: { code: string; className: string; /** Whose avatar, for screen readers. */ name: string; still?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLButtonElement>(null);
  const [say, setSay] = useState<(Reaction & { key: number }) | null>(null);
  const act = useRef({ n: 0, streak: 0, last: -1e9, face: null as EmoteId | null, kick: null as null | { dx: number; dy: number; body: boolean } });
  useEffect(() => { if (!say) return; const t = setTimeout(() => { act.current.face = null; setSay(null); }, SHOW); return () => clearTimeout(t); }, [say]);

  useEffect(() => {
    if (still) return;
    const c = cv.current, g = c?.getContext('2d'); if (!c || !g) return;
    c.width = OUT * SCALE; c.height = (GRID + TOP) * SCALE;
    const img = g.createImageData(c.width, c.height), out = new Uint32Array(img.data.buffer), unwatch = watch();
    const s = { x: { v: 0, x: 0 }, y: { v: 0, x: 0 }, tall: { v: 0, x: 1 }, tilt: { v: 0, x: 0 }, hop: { v: 0, x: 0 } };
    const phase = Math.random() * 6, born = performance.now();
    let raf = 0, last = 0, blink = born + 1200 + Math.random() * 3000, glance = born + 2500 + Math.random() * 4000, gx = 0, gy = 0, seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); io.observe(c);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!seen || now - last < FRAME - 2) return;
      const dt = Math.min(0.05, (now - last) / 1000), a = act.current, busy = a.face !== null; last = now;
      if (a.kick) {
        s.x.v += a.kick.dx * 46; s.y.v += a.kick.dy * 30; s.tilt.v += a.kick.dx * 4.2; s.tall.v -= 3.4; if (a.kick.body) s.hop.v += 46;
        a.kick = null;
      }
      // Look at the pointer while it is moving, otherwise glance about now and then.
      if (now > glance) { const away = gx === 0 && gy === 0; gx = away ? (Math.random() - 0.5) * 3 : 0; gy = away ? (Math.random() - 0.5) * 1.2 : 0; glance = now + (away ? 900 + Math.random() * 1200 : 3500 + Math.random() * 6000); }
      let tx = gx, ty = gy;
      if (now - mouse.at < 3500) {
        const r = c.getBoundingClientRect(), dx = mouse.x - (r.left + r.width / 2), dy = mouse.y - (r.top + r.height * 0.5), far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 260);
        tx = (dx / far) * k * 1.9; ty = (dy / far) * k * 1.3;
      }
      const t = now / 1000 + phase, dizzy = a.face === 'panic', laugh = a.face === 'laugh';
      spring(s.x, dizzy ? Math.sin(t * 9) * 2.2 : tx, dt, 70, 13); spring(s.y, dizzy ? Math.cos(t * 9) * 1.2 : ty, dt, 70, 13);
      spring(s.tilt, dizzy ? Math.sin(t * 9) * 0.13 : tx * 0.018 + Math.sin(t * 0.5) * 0.012, dt, 120, 9);
      spring(s.tall, 1 + (laugh ? Math.sin(t * 26) * 0.022 : 0), dt, 260, 11);
      s.hop.v -= 260 * dt; s.hop.x += s.hop.v * dt; if (s.hop.x < 0) { if (s.hop.v < -14) s.tall.v -= 1.3; s.hop.x = 0; s.hop.v = 0; }
      const bend: Bend = { ...REST, turnX: Math.max(-3, Math.min(3, s.x.x)), turnY: Math.max(-2, Math.min(2, s.y.x)), breath: 0.5 + 0.5 * Math.sin(t * 1.9), tall: Math.max(0.82, Math.min(1.14, s.tall.x)), tilt: Math.max(-0.28, Math.min(0.28, s.tilt.x)), hop: Math.min(TOP - 2, s.hop.x) };
      if (now > blink + 130) blink = now + (Math.random() < 0.2 ? 160 : 2200 + Math.random() * 4200);
      warp(pixelsOf(a.face ? emoteFace(code, a.face) : !busy && now > blink ? shut(code) : code), out, SCALE, bend);
      g.putImageData(img, 0, 0);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); unwatch(); };
  }, [code, still]);

  const poke = (clientX?: number, clientY?: number) => {
    const a = act.current, now = performance.now(), r = box.current!.getBoundingClientRect();
    const px = clientX ? (clientX - r.left) / r.width : 0.5, py = clientY ? (clientY - r.top) / r.height : 0.5, spot = spotAt(py * GRID);
    a.streak = now - a.last < 1100 ? a.streak + 1 : 1; a.last = now;
    const re = reactionTo(spot, a.streak, a.n++);
    a.face = re.face;
    a.kick = { dx: (0.5 - px) * 2 || 0.4, dy: spot === 'hair' ? 1 : (0.5 - py), body: spot === 'body' };
    emitAudio(`emote.${re.face}` as AudioEvent, { gain: 0.5 });
    setSay({ ...re, key: a.n });
  };
  const face = say?.face ?? null;
  return (
    <button ref={box} type="button" className={`${className} live-fig`} aria-label={`Poke ${name}`} data-no-cue data-testid="poke" onClick={(e) => (e.detail ? poke(e.clientX, e.clientY) : poke())}>
      {still ? <img src={avatarUrl(face ? emoteFace(code, face) : code, true)} alt="" draggable={false} /> : <><img className="live-shade" src={avatarUrl(code, true)} alt="" draggable={false} /><canvas ref={cv} aria-hidden /></>}
      {face && !still && <EmoteProps key={say!.key} emote={face} />}
      {say && <span key={`s${say.key}`} className={`live-say ${still ? 'still' : ''}`} role="status">{say.line}</span>}
    </button>
  );
}

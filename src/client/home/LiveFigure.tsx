import { useEffect, useRef, useState } from 'react';
import { avatarLayers, decodeAvatar, DEFAULT_AVATAR, encodeAvatar, isLive, PART_SLOTS } from '../../core/avatar/avatar';
import { LIVE_FPS, LOOP } from '../../core/avatar/live';
import { emoteFace, type EmoteId } from '../../core/match/emotes';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { avatarUrl } from '../components/Avatar';
import { onBeat } from '../pace';
import { EmoteProps } from '../match/Emotes';
import { dress, FINE, lookFrom, movedHere, type Look } from './cloth';
import { AuraFx } from './AuraFx';
import { reactionTo, spotAt, type Reaction } from './pokes';
import { GRID, OUT, REST, spring, TOP, warp, type Bend } from './warp';
import './home.css';

const SCALE = 4, SHOW = 1700;
const looks = new Map<string, Look>();
function lookOf(code: string, seconds: number): Look {
  const a = decodeAvatar(code) ?? DEFAULT_AVATAR, bare = { ...a, frame: 'none' };
  const at = PART_SLOTS.some((s) => s !== 'bg' && s !== 'frame' && isLive(s, a[s]) && !movedHere(s, a[s])) ? Math.floor(seconds * LIVE_FPS) % LOOP : 0;
  const key = `${at}:${code}`, hit = looks.get(key); if (hit) return hit;
  const look = lookFrom(avatarLayers(bare, { background: false, frame: (s, id) => (movedHere(s, id) ? 0 : at) }), a);
  if (looks.size > 160) looks.clear();
  looks.set(key, look);
  return look;
}
const shut = (code: string) => { const a = decodeAvatar(code); return a ? encodeAvatar({ ...a, eyes: 'closed' }) : code; };

/**
 * The player's avatar, alive: it breathes and blinks, its clothes and effects move (`cloth.ts`) and it reacts when poked.
 * The body stays put otherwise and never follows the pointer. It takes the place and the size of the still picture (`className`). `still` (calm effects or reduced motion) keeps the picture still, and a poke then only changes the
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
    const img = g.createImageData(c.width, c.height), out = new Uint32Array(img.data.buffer), sheet = new Uint32Array(GRID * FINE * GRID * FINE);
    const s = { x: { v: 0, x: 0 }, y: { v: 0, x: 0 }, tall: { v: 0, x: 1 }, tilt: { v: 0, x: 0 }, hop: { v: 0, x: 0 }, gust: { v: 0, x: 0 } };
    const phase = Math.random() * 6, born = performance.now();
    let last = 0, blink = born + 1200 + Math.random() * 3000, seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); io.observe(c);
    const frame = (now: number) => {
      if (!seen) return;
      const dt = Math.min(0.05, (now - last) / 1000), a = act.current, busy = a.face !== null; last = now;
      if (a.kick) {
        s.x.v += a.kick.dx * 46; s.y.v += a.kick.dy * 30; s.tilt.v += a.kick.dx * 4.2; s.tall.v -= 3.4; s.gust.v += a.kick.dx * 26; if (a.kick.body) s.hop.v += 46;
        a.kick = null;
      }
      const t = now / 1000 + phase, dizzy = a.face === 'panic', laugh = a.face === 'laugh';
      spring(s.x, dizzy ? Math.sin(t * 9) * 2.2 : 0, dt, 70, 13); spring(s.y, dizzy ? Math.cos(t * 9) * 1.2 : 0, dt, 70, 13);
      spring(s.tilt, dizzy ? Math.sin(t * 9) * 0.13 : 0, dt, 120, 9);
      spring(s.tall, 1 + (laugh ? Math.sin(t * 26) * 0.022 : 0), dt, 260, 11);
      spring(s.gust, 0, dt, 60, 4);
      s.hop.v -= 260 * dt; s.hop.x += s.hop.v * dt; if (s.hop.x < 0) { if (s.hop.v < -14) s.tall.v -= 1.3; s.hop.x = 0; s.hop.v = 0; }
      const bend: Bend = { ...REST, turnX: Math.max(-3, Math.min(3, s.x.x)), turnY: Math.max(-2, Math.min(2, s.y.x)), breath: 0.35 + 0.35 * Math.sin(t * 1.9), tall: Math.max(0.82, Math.min(1.14, s.tall.x)), tilt: Math.max(-0.28, Math.min(0.28, s.tilt.x)), hop: Math.min(TOP - 2, s.hop.x) };
      if (now > blink + 130) blink = now + (Math.random() < 0.2 ? 160 : 2200 + Math.random() * 4200);
      dress(lookOf(a.face ? emoteFace(code, a.face) : !busy && now > blink ? shut(code) : code, t), sheet, t, s.gust.x);
      warp(sheet, out, SCALE, bend, FINE);
      g.putImageData(img, 0, 0);
    };
    const stop = onBeat(frame);
    return () => { stop(); io.disconnect(); };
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
      {!still && <AuraFx code={code} />}
      {face && !still && <EmoteProps key={say!.key} emote={face} />}
      {say && <span key={`s${say.key}`} className={`live-say ${still ? 'still' : ''}`} role="status">{say.line}</span>}
    </button>
  );
}

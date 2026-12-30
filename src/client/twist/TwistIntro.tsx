import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MOODS, RARITIES, TWIST_INTRO, TWISTS, type TwistDef } from '../../core/match/twists';
import { createRng } from '../../core/rng';
import { avatarOf, Avatar } from '../components/Avatar';
import { emitAudio } from '../audio/hooks';
import { CUES, LANDING } from './sounds';
import { faceOf, seg } from '../finish/engine';
import type { MatchView } from '../net/view';
import { drawWaiting, lineUp, SCENES, type Crowd } from './scenes';
import './twist.css';

/** Names that roll past before the result. */
export const ROLL_STEPS = 24;
/** The last names all share the result's rarity: the colour locks in first, then only the glow and the name are open. */
const SAME_RARITY = 5;

/** The names in the roll, ending on the result. The same for everyone in a match (seeded by its id). */
export function rollOf(result: TwistDef, seed: string): TwistDef[] {
  const r = createRng(`roll:${seed}`), out: TwistDef[] = [result];
  // A mythic has no equals to roll past: its last names are legendary and epic, so it looks settled until it is not.
  const peers = TWISTS.filter((t) => (result.rarity === 'mythic' ? t.rarity === 'legendary' || t.rarity === 'epic' : t.rarity === result.rarity));
  while (out.length <= ROLL_STEPS) {
    const pool = (out.length < SAME_RARITY ? peers : TWISTS).filter((t) => t !== out[0] && (peers.length < 3 || t !== out[1]));
    out.unshift(r.pick(pool.length ? pool : TWISTS));
  }
  return [...out, r.pick(TWISTS.filter((t) => t !== result))]; // one more below the result, so the window never shows a gap
}
/** Which name is in the window `k` (0–1) of the way through: fast, then slower and slower, then a soft stop. */
export const rollAt = (k: number) => ROLL_STEPS * (1 - (1 - Math.max(0, Math.min(1, k))) ** 2.2);

const colors = (t: TwistDef) => ({ '--tw': RARITIES[t.rarity].color, '--tw-l': MOODS[t.mood].glow[0], '--tw-r': MOODS[t.mood].glow[1] }) as CSSProperties;

export function TwistMoodTag({ twist }: { twist: TwistDef }) {
  const m = MOODS[twist.mood];
  return <span className={`tw-mood ${twist.mood}`}><i aria-hidden>{[...m.icon].map((x, i) => <u key={i}>{x}</u>)}</i>{m.label}</span>;
}

/** The scenario in a few words, for the match header and the results. */
export function TwistBadge({ twist, className = '' }: { twist: TwistDef; className?: string }) {
  return <span className={`tw-badge ${twist.mood} ${className}`} style={colors(twist)} title={`${RARITIES[twist.rarity].label} scenario · ${MOODS[twist.mood].label}. ${twist.rule} ${twist.tip}`} data-testid="twist-badge"><i aria-hidden>{[...MOODS[twist.mood].icon].map((x, i) => <u key={i}>{x}</u>)}</i>{twist.name}</span>;
}

/**
 * The opening of a Casual match: everyone's avatars line up, the scenarios roll past and one lands, then it plays its own
 * intro with its name and description. It follows the match clock (online: the server's), so everyone sees the roll land
 * together, and preparation only starts afterwards. Any key or click skips it; that never changes the time others get.
 * Calm effects and reduced motion show the result on a still picture straight away.
 */
export function TwistIntro({ match, twist, calm, onDone }: { match: MatchView; twist: TwistDef; calm: boolean; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), reel = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(calm);
  const [step, setStep] = useState(0);
  const roll = useMemo(() => rollOf(twist, match.setup.seed), [twist, match]);
  const people = useMemo(() => [...match.competitors].sort((a, b) => a.teamId - b.teamId).map((c) => ({ id: c.id, name: c.name, me: c.isPlayer, team: c.teamId, code: avatarOf(c) })), [match]);
  const total = TWIST_INTRO.rollMs + TWIST_INTRO.sceneMs[twist.rarity];
  const finish = useRef(onDone); finish.current = onDone;

  useEffect(() => {
    const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); if ('skipIntro' in match) (match as { skipIntro: () => void }).skipIntro(); finish.current(); };
    window.addEventListener('keydown', skip, true);
    const el = canvas.current?.parentElement;
    el?.addEventListener('click', skip);
    return () => { window.removeEventListener('keydown', skip, true); el?.removeEventListener('click', skip); };
  }, [match]);

  useEffect(() => {
    const cv = canvas.current, c = cv?.getContext('2d') ?? null;
    const faces = people.map((p) => ({ face: faceOf(p.code), name: p.name, me: p.me, team: p.team }));
    let raf = 0, was = -1, hit = false, cue = 0;
    const cues = CUES[twist.id];
    const frame = () => {
      const left = match.introRemainingMs, ms = total - left;
      if (left <= 0) { finish.current(); return; }
      raf = requestAnimationFrame(frame);
      if (calm) return;
      const pos = rollAt(ms / TWIST_INTRO.rollMs), now = Math.round(pos), t = (ms - TWIST_INTRO.rollMs) / 1000;
      if (reel.current) reel.current.style.setProperty('--pos', pos.toFixed(3));
      if (now !== was) { if (was >= 0 && now < ROLL_STEPS) emitAudio('ui.tab'); was = now; setStep(now); }
      if (t >= 0 && !hit) { hit = true; setLanded(true); emitAudio(LANDING[twist.rarity]); }
      // A cue missed by more than a moment (the window was in the background) stays silent.
      for (; cue < cues.length && t >= cues[cue][0]; cue++) if (t - cues[cue][0] < 0.3) emitAudio(cues[cue][1]);
      if (!cv || !c) return;
      paintIntro(cv, c, faces, twist, ms / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [match, twist, calm, people, total]);

  const shown = landed ? twist : roll[step];
  return (
    <div className={`tw ${landed ? 'landed' : 'rolling'} ${calm ? 'calm' : ''} r-${shown.rarity} ${!landed && step >= ROLL_STEPS - SAME_RARITY + 1 ? 'locked' : ''}`} style={{ ...colors(shown), '--tw-len': `${TWIST_INTRO.sceneMs[twist.rarity]}ms` } as CSSProperties} role="dialog" aria-label="Scenario" data-testid="twist-intro" data-twist={landed ? twist.id : undefined}>
      {calm ? <div className="tw-crowd">{people.map((p) => <figure key={p.id} className={p.me ? 'me' : ''}><Avatar code={p.code} size={72} /><figcaption>{p.name}</figcaption></figure>)}</div> : <canvas ref={canvas} aria-hidden />}
      {!landed && <div className="tw-window" aria-hidden><div className="tw-reel" ref={reel}>{roll.map((x, i) => <div key={i} className={i === step ? 'on' : ''} style={{ ...colors(x), '--i': i } as CSSProperties}><b>{x.name}</b></div>)}</div></div>}
      {!landed && <div className="tw-under" aria-hidden><span>{RARITIES[shown.rarity].label}</span><TwistMoodTag twist={shown} /></div>}
      {landed && (
        <div className="tw-title" aria-live="polite">
          <div className="tw-kind"><span>{RARITIES[twist.rarity].label} scenario</span><TwistMoodTag twist={twist} /></div>
          <h1>{twist.name}</h1>
          <p data-testid="twist-rule">{twist.rule}</p>
          <p className="tip">{twist.tip}</p>
        </div>
      )}
      <div className="tw-skip"><span className="tw-key">Click or press any key</span><span className="tw-tap">Tap</span> to {calm ? 'continue' : 'skip'}</div>
    </div>
  );
}

const MAX_PIXELS = 2_400_000;
type Person = { face: ReturnType<typeof faceOf>; name: string; me: boolean; team: number };
/** One frame at `sec` seconds after the opening began. */
export function paintIntro(cv: HTMLCanvasElement, c: CanvasRenderingContext2D, faces: Person[], twist: TwistDef, sec: number) {
  const cw = cv.clientWidth || cv.width, ch = cv.clientHeight || cv.height;
  const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / Math.max(1, cw * ch)));
  const w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  const line = lineUp(w, h, faces), rollS = TWIST_INTRO.rollMs / 1000, t = sec - rollS;
  const s: Crowd = { c, w, h, t, x: w / 2, y: line.y, S: line.S, seats: line.seats, ground: line.ground, main: RARITIES[twist.rarity].color, tone: MOODS[twist.mood].glow };
  c.save();
  if (t >= 0) SCENES[twist.id](s);
  else drawWaiting(s, sec);
  c.restore();
  // Names, for as long as everyone stands still enough to read them.
  const a = t < 0 ? seg(sec, 0.2, 0.6) : 1 - seg(t, 0, 0.25);
  if (a > 0) for (const p of s.seats) { c.globalAlpha = a; c.font = `600 ${Math.round(s.S * 0.17)}px 'NULL Display', 'Chakra Petch', 'Segoe UI', sans-serif`; c.textAlign = 'center'; c.fillStyle = p.me ? '#baff86' : '#cfd8d1'; c.fillText(p.me ? 'You' : p.name, p.x, p.y + s.S * 0.76, s.S * 1.15); }
  c.globalAlpha = 1;
}

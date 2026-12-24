import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { EMOTE_RULES, emoteById, emoteFace, EMOTES, type EmoteId } from '../../core/match/emotes';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import type { MatchView } from '../net/view';
import { hasLeft } from './leave';
import './emotes.css';

/**
 * Emotes on screen: the avatar with its expression and pixel props, the card on the leaderboard, and the panel to pick
 * one from. Everything stays in the left column (PC) or the lower side panel (phone), clear of the chart and the trade
 * buttons. The expression and the words say it all, so calm effects and reduced motion only lose the movement.
 */
const INK: Record<string, string> = { k: '#0b120d', w: '#f4f8f2', g: '#edca77', G: '#a97f2c', n: '#baff86', N: '#5f9a4a', b: '#7fd0ff', B: '#3d8fd1', r: '#ff7f86', R: '#b23c48', s: '#f0c39a', S: '#c08a62', p: '#c79bff' };
/** Pixel art from rows of letters, on the same grid size as the avatar. */
function Px({ art }: { art: string }) {
  const rows = art.split('/'), w = Math.max(...rows.map((r) => r.length));
  return <svg viewBox={`0 0 ${w} ${rows.length}`} shapeRendering="crispEdges" aria-hidden>{rows.flatMap((r, y) => [...r].map((c, x) => (INK[c] ? <rect key={`${x}.${y}`} x={x} y={y} width="1.02" height="1.02" fill={INK[c]} /> : null)))}</svg>;
}
const DROP = '__b__/_bbb_/bwbbB/bbbbB/_bBB_', COIN = '_kkkk_/kgwggk/kggGgk/kggGgk/kgGGgk/_kkkk_', BANG = 'kkkk/krrk/krrk/krrk/krrk/kkkk/krrk/kkkk', SPARK = '__w__/__g__/wgwgw/__g__/__w__';
const SHADES = 'kkkkkkkkkkkkkkkk/kwkkkkk__kwkkkkk/kkwkkkk__kkwkkkk/_kkkkk____kkkkk_';
const THUMB = '___kk___/__kssk__/__kssk__/_kksskkk/kskssssk/ksksssSk/kskssssk/kskssSSk/_kkkkkk_';
const TEARS = 'bw/bb/bB/bb/bw/bb/bB/bb/bw/bb';
/** x, y and width in avatar pixels (40 across). `move` names the animation; `d` its delay in ms. */
type Prop = { art: string; x: number; y: number; w: number; move: string; d?: number; dx?: number; dy?: number };
const PROPS: Record<EmoteId, Prop[]> = {
  laugh: [{ art: DROP, x: 4, y: 15, w: 5, move: 'fling', dx: -9, dy: -7 }, { art: DROP, x: 31, y: 15, w: 5, move: 'fling', dx: 9, dy: -7, d: 220 }],
  easy: [{ art: SHADES, x: 12, y: 17, w: 16, move: 'drop' }],
  cheer: [['n', 3, 4, -7, -8], ['g', 33, 3, 7, -8], ['r', 1, 16, -9, 2], ['b', 36, 15, 9, 2], ['p', 9, 0, -3, -10], ['g', 26, 0, 4, -11]].map(([c, x, y, dx, dy], i) => ({ art: `${c}${c}/${c}${c}`, x: x as number, y: y as number, w: 3.2, move: 'burst', dx: dx as number, dy: dy as number, d: i * 45 })),
  cash: [{ art: COIN, x: 1, y: 1, w: 7, move: 'rain' }, { art: COIN, x: 31, y: 4, w: 7, move: 'rain', d: 260 }, { art: COIN, x: 5, y: 22, w: 6, move: 'rain', d: 480 }, { art: COIN, x: 30, y: 26, w: 6, move: 'rain', d: 140 }],
  shock: [{ art: BANG, x: 0, y: 2, w: 5.5, move: 'pop' }, { art: BANG, x: 34, y: 2, w: 5.5, move: 'pop', d: 110 }],
  panic: [{ art: DROP, x: 3, y: 9, w: 5, move: 'fling', dx: -7, dy: 5 }, { art: DROP, x: 32, y: 8, w: 5, move: 'fling', dx: 7, dy: 5, d: 160 }, { art: DROP, x: 29, y: 1, w: 4, move: 'fling', dx: 6, dy: -6, d: 320 }],
  cry: [{ art: TEARS, x: 14.5, y: 22, w: 2.6, move: 'stream' }, { art: TEARS, x: 23, y: 22, w: 2.6, move: 'stream', d: 120 }],
  respect: [{ art: THUMB, x: 27, y: 22, w: 13, move: 'thumb' }, { art: SPARK, x: 2, y: 4, w: 6, move: 'pop', d: 260 }],
};

const propsOf = (emote: EmoteId) => PROPS[emote].map((p, i) => <i key={i} className={`emo-prop ${p.move}`} style={{ left: `${p.x * 2.5}%`, top: `${p.y * 2.5}%`, width: `${p.w * 2.5}%`, animationDelay: `${p.d ?? 0}ms`, '--dx': p.dx ?? 0, '--dy': p.dy ?? 0 } as CSSProperties}><Px art={p.art} /></i>);
/** Only the pixel props of an emote, over an avatar that is drawn elsewhere. Takes the size of its box. */
export function EmoteProps({ emote }: { emote: EmoteId }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) el.style.setProperty('--px', `${el.clientWidth / 40}px`); }, []);
  return <span ref={ref} className={`emo-face emo-moves emo-over ${emote}`} aria-hidden>{propsOf(emote)}</span>;
}
/** The player's avatar doing an emote. `play` moves it; otherwise it is a still picture. */
export const EmoteFace = memo(function EmoteFace({ code, emote, size, play }: { code: string; emote: EmoteId; size: number; play?: boolean }) {
  const face = useMemo(() => emoteFace(code, emote), [code, emote]);
  return (
    <span className={`emo-face ${emote} ${play ? 'emo-moves' : ''}`} style={{ width: size, height: size, '--px': `${size / 40}px` } as CSSProperties}>
      <span className="emo-pic"><Avatar code={face} size={size} /></span>
      {propsOf(emote)}
    </span>
  );
});

export type ShownEmote = { key: number; id: string; emote: EmoteId };
export type Emotes = {
  on: boolean; /** Newest last, one per player. */ shown: ShownEmote[];
  send: (e: EmoteId) => void; waitMs: () => number;
  muted: ReadonlySet<string>; mute: (id: string, on: boolean) => void; allMuted: boolean; muteAll: (on: boolean) => void;
};

/** Listens to the match's emotes. `allMuted` is the player's saved setting; muting one player lasts for the match. */
export function useEmotes(match: MatchView, allMuted: boolean, muteAll: (on: boolean) => void): Emotes {
  const [shown, setShown] = useState<ShownEmote[]>([]);
  const [muted, setMuted] = useState<ReadonlySet<string>>(new Set());
  const quiet = useRef({ muted, allMuted });
  quiet.current = { muted, allMuted };
  const seq = useRef(0);
  useEffect(() => {
    const timers = new Set<number>();
    match.onEmote = (id, emote) => {
      const me = id === match.player.id;
      if (!me && (quiet.current.allMuted || quiet.current.muted.has(id))) return;
      const one: ShownEmote = { key: ++seq.current, id, emote };
      setShown((l) => [...l.filter((x) => x.id !== id), one]);
      emitAudio(`emote.${emote}` as AudioEvent, me ? undefined : { gain: 0.55 });
      const t = window.setTimeout(() => { timers.delete(t); setShown((l) => l.filter((x) => x !== one)); }, EMOTE_RULES.showMs);
      timers.add(t);
    };
    return () => { match.onEmote = undefined; timers.forEach(clearTimeout); };
  }, [match]);
  const mute = useCallback((id: string, on: boolean) => {
    setMuted((m) => { const n = new Set(m); if (on) n.add(id); else n.delete(id); return n; });
    if (on) setShown((l) => l.filter((x) => x.id !== id));
  }, []);
  const all = (on: boolean) => { muteAll(on); if (on) setShown((l) => l.filter((x) => x.id === match.player.id)); };
  const watching = 'spectating' in match && !!match.spectating;
  return { on: match.emotesOn && !watching, shown, send: (e) => { if (!match.emote(e)) emitAudio('ui.error'); }, waitMs: () => match.emoteWaitMs, muted, mute, allMuted, muteAll: all };
}

/** One emote as a card: the face, the name and what it says. */
export function EmoteCard({ match, shown, size = 52, play }: { match: MatchView; shown: ShownEmote; size?: number; play: boolean }) {
  const c = match.competitors.find((x) => x.id === shown.id), def = emoteById(shown.emote);
  if (!c || !def) return null;
  const me = c.id === match.player.id;
  return (
    <div className={`emo-card tone-${def.tone} ${me ? 'me' : ''} ${play ? 'emo-moves' : ''}`} style={{ '--show': `${EMOTE_RULES.showMs}ms` } as CSSProperties} data-testid="emote" data-emote={def.id}>
      <EmoteFace code={avatarOf(c)} emote={def.id} size={size} play={play} />
      <span className="emo-say"><small>{me ? 'You' : c.name}</small><b>{def.line}</b></span>
    </div>
  );
}

/** The panel: eight emotes with your own face, and who to mute. Keys 1 to 8 pick one, Escape closes it. */
export function EmoteTray({ match, emotes, onClose, keys, play }: { match: MatchView; emotes: Emotes; onClose: () => void; /** Show and use the number keys. */ keys: boolean; play: boolean }) {
  const [page, setPage] = useState<'pick' | 'mute'>('pick');
  const [wait, setWait] = useState(() => emotes.waitMs());
  const box = useRef<HTMLDivElement>(null);
  const mine = avatarOf(match.player);
  useEffect(() => { const t = setInterval(() => setWait(emotes.waitMs()), 100); return () => clearInterval(t); }); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (e: EmoteId) => { if (emotes.waitMs() > 0) return; emotes.send(e); onClose(); };
  const act = useRef({ pick, onClose, page });
  act.current = { pick, onClose, page };
  useEffect(() => {
    emitAudio('ui.panel.open');
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'checkbox' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = keys && act.current.page === 'pick' ? Number(e.key) : 0;
      if (e.key === 'Escape' || (keys && e.key.toLowerCase() === 't')) act.current.onClose();
      else if (n >= 1 && n <= EMOTES.length) act.current.pick(EMOTES[n - 1].id);
      else return;
      e.preventDefault(); e.stopImmediatePropagation(); // 1 to 3 and Escape mean something else on the match screen
    };
    const onDown = (e: PointerEvent) => { const el = e.target as Element; if (!box.current?.contains(el) && !el.closest?.('[data-emote-button]')) act.current.onClose(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [keys]);
  const others = match.competitors.filter((c) => c !== match.player && !hasLeft(c));
  return (
    <div className="emo-tray" ref={box} role="dialog" aria-label="Emotes" data-testid="emote-tray" data-no-cue>
      <header>
        <b>{page === 'pick' ? 'Emotes' : 'Mute emotes'}</b>
        {page === 'pick'
          ? <button onClick={() => setPage('mute')} data-testid="emote-mute-open">Mute{emotes.allMuted ? ': everyone' : emotes.muted.size ? `: ${emotes.muted.size}` : ''}</button>
          : <button onClick={() => setPage('pick')} data-testid="emote-back">Back</button>}
      </header>
      {page === 'pick' ? (
        <>
          <div className="emo-grid">
            {EMOTES.map((e, i) => (
              <button key={e.id} className={`tone-${e.tone}`} disabled={wait > 0} onClick={() => pick(e.id)} data-testid={`emote-${e.id}`} title={`Says "${e.line}"`}>
                <EmoteFace code={mine} emote={e.id} size={46} play={play} />
                <span>{e.name}</span>{keys && <kbd>{i + 1}</kbd>}
              </button>
            ))}
          </div>
          <p className="emo-note">{wait > 0 ? `Ready again in ${Math.ceil(wait / 1000)}s` : 'Everyone in the match sees it'}</p>
        </>
      ) : (
        <div className="emo-mutes">
          <label className="all"><span>Everyone</span><input type="checkbox" checked={emotes.allMuted} onChange={(e) => emotes.muteAll(e.target.checked)} data-testid="emote-mute-all" /></label>
          {others.map((c) => <label key={c.id} className={emotes.allMuted ? 'off' : ''}><Avatar code={avatarOf(c)} size={24} /><span>{c.name}</span><input type="checkbox" checked={emotes.allMuted || emotes.muted.has(c.id)} disabled={emotes.allMuted} onChange={(e) => emotes.mute(c.id, e.target.checked)} data-testid={`emote-mute-${c.id}`} /></label>)}
        </div>
      )}
    </div>
  );
}

/** Opens the panel. Shows how long until the next one while the limit holds. */
export function EmoteButton({ emotes, open, setOpen, hint }: { emotes: Emotes; open: boolean; setOpen: (o: boolean) => void; hint?: string }) {
  const wait = emotes.waitMs(); // the match screen draws several times a second
  return (
    <button className={`emo-btn ${open ? 'on' : ''} ${wait > 0 ? 'rest' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title={hint ? `Emote (${hint})` : 'Emote'} data-emote-button data-testid="emote-open">
      <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" fill="currentColor" aria-hidden><path d="M3 0h6v1H3zM3 11h6v1H3zM0 3h1v6H0zM11 3h1v6h-1zM1 1h2v1H2v1H1zM9 1h2v2h-1V2H9zM1 9h1v1h1v1H1zM10 9h1v2H9v-1h1zM3 4h2v2H3zM7 4h2v2H7zM3 7h1v1H3zM8 7h1v1H8zM4 8h4v1H4z" /></svg>
      <span>{wait > 0 ? `${Math.ceil(wait / 1000)}s` : 'Emote'}</span>
    </button>
  );
}

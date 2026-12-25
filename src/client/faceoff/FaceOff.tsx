import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { BannerArt, MetalGradient, RankFrame, RankMark } from '../components/art';
import { avatarUrl } from '../components/Avatar';
import { onBeat } from '../pace';
import { CityScene } from '../components/lobbyArt';
import { signedPct, signedUsd } from '../format';
import type { MatchView } from '../net/view';
import type { Profile } from '../state/profile';
import { FULL, planFor, SHORT, STILL, type FacePlayer, type FaceTeam } from './plan';
import { paintSparks } from './sparks';
import './faceoff.css';

/** One light per strip, so a line-up of eight reads as eight people. */
const LIGHTS = ['#e0707c', '#f0a04f', '#b987ff', '#5fb7e8', '#e8cf6a', '#58cfa6', '#e07fc0', '#8f9dff', '#d98a5c'];
const cut = (code: string, fade: number) => avatarUrl(code, true, fade);

/**
 * The opening of a match: you, then a slash of light, then everyone you are up against, then the two sides part and the
 * market is behind them. It only covers the start of the match and never changes a clock. Any key or click skips it.
 * `onOpen` is the moment the sides begin to part (the match has to be on screen behind them), `onDone` when they are gone.
 */
export function FaceOff({ match, profile, clanTag, short, still, onOpen, onDone }: { match: MatchView; profile: Profile; clanTag?: string; short: boolean; still: boolean; onOpen: () => void; onDone: () => void }) {
  const plan = useMemo(() => planFor(match, profile, clanTag), [match]); // eslint-disable-line react-hooks/exhaustive-deps
  const beats = still ? STILL : short ? SHORT : FULL;
  const [open, setOpen] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const did = useRef({ onOpen, onDone }); did.current = { onOpen, onDone };
  const count = plan.rivals.reduce((n, t) => n + t.players.length, 0);
  const landing = (i: number) => (plan.pack ? beats.from + (count < 2 ? 0 : (i / (count - 1)) * (beats.to - beats.from)) : beats.to - 0.25);

  useEffect(() => {
    if (open) { const t = setTimeout(() => did.current.onDone(), beats.out * 1000); return () => clearTimeout(t); }
    const at = (s: number, fn: () => void) => setTimeout(fn, s * 1000);
    const go = () => { if (!still) emitAudio('intro.gates'); did.current.onOpen(); setOpen(true); };
    const cues: Array<[number, AudioEvent]> = still ? [] : [[beats.card - 0.12, 'intro.card'], [beats.slash - 0.3, 'intro.slash'], ...(short || !plan.pack ? [[landing(0), 'intro.rival'] as [number, AudioEvent]] : Array.from({ length: count }, (_, i): [number, AudioEvent] => [landing(i), 'intro.rival'])), [beats.versus, 'intro.versus']];
    const timers = [...cues.map(([s, e]) => at(Math.max(0, s), () => emitAudio(e))), at(beats.open, go)];
    const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); go(); };
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skip, true);
    return () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', skip, true); window.removeEventListener('pointerdown', skip, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const cv = canvas.current, c = cv?.getContext('2d');
    if (!cv || !c) return;
    let t0 = 0;
    const lands = plan.pack ? Array.from({ length: count }, (_, i) => landing(i)) : [];
    return onBeat((now) => { t0 ||= now; paintSparks(cv, c, (now - t0) / 1000, beats, plan.pack, lands, plan.pack && plan.rivals.length > 1 ? 0.17 : plan.pack ? 0.25 : 0.5); }, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const teams = plan.pack && plan.rivals.length > 1;
  let k = 0;
  const vars = Object.fromEntries(Object.entries(beats).map(([n, s]) => [`--t-${n}`, `${s}s`]));
  return (
    <div className={`fo ${plan.pack ? 'pack' : 'duel'} ${teams ? 'teams' : ''} ${still ? 'still' : ''} ${short ? 'short' : ''} ${open ? 'open' : ''}`} style={vars as CSSProperties} role="dialog" aria-label={`${plan.title}. ${plan.note}`} data-testid="faceoff">
      <div className="fo-stage">
        <div className="fo-side mine"><div className="fo-place"><CityScene uid="fo-a" /></div><Squad team={plan.mine} uid="a" /></div>
        <div className="fo-side theirs">
          {plan.pack
            ? <div className={`fo-pack ${teams ? 'teams' : ''}`}>{plan.rivals.map((t, r) => (
              <div className="fo-row" key={r}>
                {t.players.map((p) => { const i = k++; return <Strip key={p.id} p={p} i={i} at={landing(i)} />; })}
                {t.name && <span className="fo-team">{t.name}</span>}
              </div>))}</div>
            : <><div className="fo-place"><CityScene uid="fo-b" /></div><Squad team={plan.rivals[0]} uid="b" /></>}
        </div>
        <div className="fo-seam" aria-hidden><i /></div>
        {!still && <canvas className="fo-sparks" ref={canvas} aria-hidden />}
        <Versus />
      </div>
      <header className="fo-head"><h2>{plan.title}</h2></header>
      <footer className="fo-foot"><p>{plan.note}</p><span><span className="fo-key">Click or press any key</span><span className="fo-tap">Tap</span> to skip</span></footer>
    </div>
  );
}

/** One side: the first player's card in full, with any teammates at their shoulders. */
function Squad({ team, uid }: { team: FaceTeam; uid: string }) {
  const [lead, ...mates] = team.players;
  return (
    <div className="fo-squad"><div className={`fo-lead mates-${mates.length}`}>
      {team.name && <span className="fo-team">{team.name}</span>}
      {mates.map((m, i) => <figure key={m.id} className="fo-mate" style={{ '--side': i % 2 ? 1 : -1, '--deep': Math.floor(i / 2), '--i': i } as CSSProperties}><img src={cut(m.avatar, 0.8)} alt="" draggable={false} /><figcaption>{m.name}</figcaption></figure>)}
      <div className="fo-card">
        <div className="fo-art"><BannerArt id={lead.banner} uid={`fo-${uid}`} /></div>
        <svg className="fo-frame" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
          <defs><MetalGradient id={`fo-m-${uid}`} tier={lead.tier ?? 'Iron'} /></defs>
          <path d="M2 2H198V384L100 418L2 384Z" fill="none" stroke={`url(#fo-m-${uid})`} strokeWidth="5" vectorEffect="non-scaling-stroke" />
          <path d="M9 9H191V379L100 410.5L9 379Z" fill="none" stroke={`url(#fo-m-${uid})`} strokeOpacity="0.45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {lead.tier && <RankFrame tier={lead.tier} />}
      </div>
      <div className="fo-face"><img src={cut(lead.avatar, 0.86)} alt="" draggable={false} /></div>
      <div className="fo-who">
        <b className="fo-name" style={{ '--len': Math.max(9, lead.name.length) } as CSSProperties}>{lead.name}</b>
        <span className="fo-rank" style={lead.tier ? { color: `var(--rank-${lead.tier.toLowerCase()})` } : undefined}>{lead.tier && <RankMark tier={lead.tier} size={64} />}{lead.line}</span>
        <Facts p={lead} />
      </div>
    </div></div>
  );
}

function Facts({ p }: { p: FacePlayer }) {
  if (!p.best && !p.bank) return null;
  return (
    <dl className="fo-facts">
      {p.best && <div><dt>Best trade</dt><dd className="up">{signedUsd(Math.round(p.best.pnl)).replace(/\.00$/, '')}</dd><dd className="fo-on">{p.best.symbol} {signedPct(p.best.ret, 0)}</dd></div>}
      {!!p.bank && <div><dt>Season bank</dt><dd className={p.bank > 0 ? 'up' : 'down'}>{signedUsd(Math.round(p.bank)).replace(/\.00$/, '')}</dd></div>}
    </dl>
  );
}

function Strip({ p, i, at }: { p: FacePlayer; i: number; at: number }) {
  return (
    <div className="fo-strip" style={{ '--at': `${at}s`, '--from': i % 2 ? 1 : -1, '--lamp': LIGHTS[i % LIGHTS.length], '--i': i } as CSSProperties} data-testid="faceoff-rival">
      <div className="fo-art"><BannerArt id={p.banner} uid={`fo-${p.id}`} /></div>
      <div className="fo-lamp" />
      <div className="fo-face"><img src={cut(p.avatar, 0.82)} alt="" draggable={false} /></div>
      <div className="fo-tag"><div>
        <b style={{ '--word': Math.max(...p.name.split(' ').map((w) => w.length)) } as CSSProperties}>{p.name}</b>
        <span style={p.tier ? { color: `var(--rank-${p.tier.toLowerCase()})` } : undefined}>{p.line}</span>
        {p.best && <span className="up">Best {signedUsd(Math.round(p.best.pnl)).replace(/\.00$/, '')}</span>}
      </div></div>
    </div>
  );
}

/** Original lettering, cut at the angle of the seam. */
function Versus() {
  const V = 'M0 0H40L58 78L84 0H124L76 132H30Z', S = 'M134 0H236L228 34H166L163 49H224L205 132H98L106 98H170L174 82H114Z';
  return (
    <div className="fo-vs" aria-label="versus">
      <svg viewBox="-24 -20 284 172" aria-hidden>
        <defs><linearGradient id="fo-gold" x1="0" y1="0" x2="0.15" y2="1"><stop offset="0" stopColor="#fffbe8" /><stop offset="0.42" stopColor="#f3d488" /><stop offset="0.52" stopColor="#a87a2c" /><stop offset="0.6" stopColor="#e9c06a" /><stop offset="1" stopColor="#fff0be" /></linearGradient></defs>
        <path d={`${V}${S}`} transform="translate(7 9)" fill="#050706" stroke="#050706" strokeWidth="24" strokeLinejoin="miter" />
        <path d={`${V}${S}`} fill="#1a1206" stroke="#1a1206" strokeWidth="13" />
        <path d={`${V}${S}`} fill="url(#fo-gold)" stroke="#fff6d6" strokeWidth="1.6" />
      </svg>
    </div>
  );
}
